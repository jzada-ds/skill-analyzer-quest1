"""Generates the n8n sub-workflow "05 - score posting", called by 04 - tailor and 07 - collect postings.

In:  { posting: {unique_key, title, company, text, url}, user_filter,
       inventory: {prompt_text: {experience, skills}, experience_ids, skill_names, cv_projects?: [{id, name}]}, no_cache? }
Out: one item in the shape 04's "Check analysis" uses: requirements with match_level, evidence,
     experience_ids and match_probability; score, score_low, score_high, recommendation, agreement...
     With cv_projects (04 only): project_votes, how many judges chose each project for the CV.

Usage: python build_score.py <output.json> [--input-file request.json]
--input-file runs the workflow by hand on a saved request (tests from the terminal).
"""
import json
import sys
import uuid
from pathlib import Path

HERE = Path(__file__).parent
OUT = Path(sys.argv[1])
TEST_INPUT = (Path(sys.argv[sys.argv.index('--input-file') + 1]).read_text(encoding='utf-8')
              if '--input-file' in sys.argv else '')

WORKFLOW_ID = 'scorePosting05AB'
ERROR_WORKFLOW_ID = 'errAlert90Notify'
AIRTABLE = {'airtableTokenApi': {'id': 'ABBZJTm3KUdWB65B', 'name': 'Airtable - skill-analyzer'}}
ANTHROPIC = {'anthropicApi': {'id': 'qLrtEjMls0zyi1Wy', 'name': 'Anthropic account'}}
RETRY = {'retryOnFail': True, 'maxTries': 3, 'waitBetweenTries': 2000}
# Claude calls get one more try after 5 seconds (an overloaded or dropped call). Only two tries in all:
# a retry after a timeout can pay for the same answer twice
CLAUDE_RETRY = {'retryOnFail': True, 'maxTries': 2, 'waitBetweenTries': 5000}
S = "$('Settings').first().json"

nodes = []
connections = {}


def node(name, type_, version, x, y, parameters, **extra):
    n = {'parameters': parameters, 'type': type_, 'typeVersion': version, 'position': [x, y],
         'id': str(uuid.uuid5(uuid.NAMESPACE_URL, WORKFLOW_ID + name)), 'name': name}
    n.update(extra)
    nodes.append(n)


def code(name, x, y, source, shared=()):
    js = (HERE / source).read_text(encoding='utf-8') if source.endswith('.js') else source
    js = ''.join((HERE / f).read_text(encoding='utf-8') + '\n' for f in shared) + js
    node(name, 'n8n-nodes-base.code', 2, x, y, {'jsCode': js})


def http(name, x, y, url, credentials, *, method='GET', query=None, headers=None, body=None,
         timeout=None, retry=True, **extra):
    p = {'method': method, 'url': url, 'authentication': 'predefinedCredentialType',
         'nodeCredentialType': next(iter(credentials))}
    if query:
        p.update({'sendQuery': True, 'specifyQuery': 'keypair',
                  'queryParameters': {'parameters': [{'name': k, 'value': v} for k, v in query.items()]}})
    if headers:
        p.update({'sendHeaders': True, 'specifyHeaders': 'keypair',
                  'headerParameters': {'parameters': [{'name': k, 'value': v} for k, v in headers.items()]}})
    if body:
        p.update({'sendBody': True, 'specifyBody': 'json', 'jsonBody': body})
    p['options'] = {'timeout': timeout} if timeout else {}
    node(name, 'n8n-nodes-base.httpRequest', 4.5, x, y, p, credentials=credentials, **(RETRY if retry else {}), **extra)


def claude(name, x, y, sonnet=True, **extra):
    headers = {'anthropic-version': '2026-10-21'}
    if sonnet:  # server-side fallback exists for Sonnet, not for Haiku
        headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'
    http(name, x, y, 'https://api.anthropic.com/v1/messages', ANTHROPIC, method='POST', headers=headers,
         body='={{ JSON.stringify($json.body) }}', timeout=600000, retry=False, **CLAUDE_RETRY, **extra)


def link(a, *targets):
    connections.setdefault(a, {'main': [[]]})['main'][0].extend({'node': b, 'type': 'main', 'index': 0} for b in targets)


def chain(*names):
    for a, b in zip(names, names[1:]):
        link(a, b)


def records_url(table):
    return f"=https://api.airtable.com/v0/{{{{ {S}.base_id }}}}/{table.replace(' ', '%20')}"


# ---------- 1. Start: from 04 / 07, or by hand with a saved request
node('Called to score', 'n8n-nodes-base.executeWorkflowTrigger', 1.1, 0, 0, {'inputSource': 'passthrough'})
if TEST_INPUT:  # a terminal run starts at the first enabled trigger: make it "Run by hand"
    nodes[-1]['disabled'] = True
node('Run by hand', 'n8n-nodes-base.manualTrigger', 1, 0, 200, {})
code('Test input', 224, 200, '// A saved request, for tests from the terminal\nreturn [{ json: ' + (TEST_INPUT.strip() or '{}') + ' }];\n')
code('Settings', 448, 0, 'settings.js')

# ---------- 2. The requirements: saved with the posting when its text is unchanged, else extracted once
http('Find posting', 672, 0, records_url('Job Postings'), AIRTABLE, query={
    'filterByFormula': f"=AND({{unique_key}} = '{{{{ {S}.posting.unique_key.replace(/'/g, \"\\\\'\") }}}}', {{{{ {S}.user_filter }}}})"})
code('Plan cache', 896, 0, 'plan_cache.js')
# One IF node, not two filter nodes: a called workflow returns the output of the last node that ran,
# and a filter that ran empty after Combine samples made 05 return nothing (2026-12-09, /tailor_<id>)
node('Saved?', 'n8n-nodes-base.if', 2.2, 1120, 0, {
    'conditions': {
        'options': {'caseSensitive': True, 'leftValue': '', 'typeValidation': 'loose', 'version': 2},
        'conditions': [{'id': str(uuid.uuid5(uuid.NAMESPACE_URL, 'score-saved')), 'leftValue': '={{ $json.cached }}',
                        'rightValue': '', 'operator': {'type': 'boolean', 'operation': 'true', 'singleValue': True}}],
        'combinator': 'and'},
    'options': {}})
http('Get saved requirements', 1344, -160, records_url('Job Requirements'), AIRTABLE,
     query={'filterByFormula': "={{ 'OR(' + $json.ids.map((id) => `RECORD_ID() = '${id}'`).join(', ') + ')' }}"})
code('Saved requirements', 1568, -160, 'saved_requirements.js')
code('Build extraction', 1344, 160, 'build_extract_request.js')
claude('Ask Sonnet: extract', 1568, 160)
code('Check extraction', 1792, 160, 'check_extraction.js')

# ---------- 3. Five independent judgments (Haiku, in parallel), combined in code
code('Build judge requests', 2016, 0, 'build_judge_requests.js')
# A failed call does not stop the run: Combine samples needs 3 of 5
claude('Ask Haiku: judge', 2240, 0, sonnet=False, onError='continueRegularOutput')
code('Combine samples', 2464, 0, 'combine_samples.js', shared=('location.js',))

node('Note', 'n8n-nodes-base.stickyNote', 1, -80, -420, {
    'content': '## 05 · Score posting\n'
               'Called by `04 - tailor` and `07 - collect postings`.\n'
               'Requirements: saved with the posting when its text is unchanged, else one Sonnet extraction '
               '(no judging) → 5 Haiku calls judge every requirement on their own → code combines them: '
               'probability per requirement, score = mean of the 5 sample scores with their range, '
               'recommendation = majority of the samples.',
    'height': 220, 'width': 520, 'color': 7})

# ---------- connections
link('Called to score', 'Settings')
chain('Run by hand', 'Test input', 'Settings', 'Find posting', 'Plan cache')
link('Plan cache', 'Saved?')
# true: the saved requirements; false: extract them
connections['Saved?'] = {'main': [[{'node': 'Get saved requirements', 'type': 'main', 'index': 0}],
                                  [{'node': 'Build extraction', 'type': 'main', 'index': 0}]]}
chain('Get saved requirements', 'Saved requirements', 'Build judge requests')
chain('Build extraction', 'Ask Sonnet: extract', 'Check extraction', 'Build judge requests')
chain('Build judge requests', 'Ask Haiku: judge', 'Combine samples')

names = {n['name'] for n in nodes}
for a, c in connections.items():
    assert a in names, a
    for t in c['main'][0]:
        assert t['node'] in names, t['node']

workflow = {'id': WORKFLOW_ID, 'name': '05 - score posting', 'nodes': nodes, 'connections': connections,
            'settings': {'executionOrder': 'v1', 'callerPolicy': 'workflowsFromSameOwner',
                         'errorWorkflow': ERROR_WORKFLOW_ID},
            'active': False, 'pinData': {}, 'tags': []}
OUT.write_text(json.dumps(workflow, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
print(f'wrote {OUT} ({len(nodes)} nodes)')
