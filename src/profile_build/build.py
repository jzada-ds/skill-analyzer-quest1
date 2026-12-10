"""Generates the n8n workflow "02 - profile build" from the .js files next to this script.

Usage: python build.py <output.json> [--claude-off]
--claude-off disables the Ask Claude node, for a free test run of the gathering part.
"""
import json
import sys
import uuid
from pathlib import Path

HERE = Path(__file__).parent
OUT = Path(sys.argv[1])
CLAUDE_OFF = '--claude-off' in sys.argv

WORKFLOW_ID = 'pB7qL2mX9vR4tK8w'
AIRTABLE = {'airtableTokenApi': {'id': 'ABBZJTm3KUdWB65B', 'name': 'Airtable - skill-analyzer'}}
GITHUB = {'githubApi': {'id': 'POzC9yjMJTER5RBW', 'name': 'GitHub account'}}
DRIVE = {'googleDriveOAuth2Api': {'id': 'tauAoQoOcjZJ56FI', 'name': 'Google Drive - skill-analyzer'}}
ANTHROPIC = {'anthropicApi': {'id': 'qLrtEjMls0zyi1Wy', 'name': 'Anthropic account'}}
TELEGRAM = {'telegramApi': {'id': 'JRUSc8S1S2c7RzW2', 'name': 'Telegram - skill-analyzer'}}
ERROR_WORKFLOW_ID = 'errAlert90Notify'
TRIGGER = "When clicking ‘Execute workflow’"
BASE = "$('Settings').first().json.base_id"
USER = "$('Check user').first().json"

nodes = []


def node(name, type_, version, x, y, parameters, **extra):
    n = {'parameters': parameters, 'type': type_, 'typeVersion': version,
         'position': [x, y], 'id': str(uuid.uuid5(uuid.NAMESPACE_URL, WORKFLOW_ID + name)), 'name': name}
    n.update(extra)
    nodes.append(n)


def code(name, x, y, filename):
    node(name, 'n8n-nodes-base.code', 2, x, y, {'jsCode': (HERE / filename).read_text(encoding='utf-8')})


def http(name, x, y, url, credentials, *, method='GET', query=None, headers=None, body=None,
         text=False, never_error=False, batching=False, timeout=None, pages=False, **extra):
    cred_type = next(iter(credentials), None)
    p = {'method': method, 'url': url, 'authentication': 'predefinedCredentialType', 'nodeCredentialType': cred_type}
    if query:
        p.update({'sendQuery': True, 'specifyQuery': 'keypair',
                  'queryParameters': {'parameters': [{'name': k, 'value': v} for k, v in query.items()]}})
    if headers:
        p.update({'sendHeaders': True, 'specifyHeaders': 'keypair',
                  'headerParameters': {'parameters': [{'name': k, 'value': v} for k, v in headers.items()]}})
    if body:
        p.update({'sendBody': True, 'specifyBody': 'json', 'jsonBody': body})
    options = {}
    if text or never_error:
        response = {}
        if never_error:
            response['neverError'] = True
        if text:
            response['responseFormat'] = 'text'
        options['response'] = {'response': response}
    if batching:
        options['batching'] = {'batch': {'batchSize': 1, 'batchInterval': 300}}
    if timeout:
        options['timeout'] = timeout
    if pages:  # every page of an Airtable list (100 rows each), one item per page
        options['pagination'] = {'pagination': {
            'paginationMode': 'updateAParameterInEachRequest',
            'parameters': {'parameters': [{'type': 'qs', 'name': 'offset', 'value': '={{ $response.body.offset }}'}]},
            'paginationCompleteWhen': 'other',
            'completeExpression': '={{ !$response.body.offset }}',
            'limitPagesFetched': True, 'maxRequests': 50}}
    p['options'] = options
    node(name, 'n8n-nodes-base.httpRequest', 4.5, x, y, p, credentials=credentials, **extra)


def sticky(title, x, y, width, height, color):
    n = {'parameters': {'content': title, 'height': height, 'width': width, 'color': color},
         'type': 'n8n-nodes-base.stickyNote', 'typeVersion': 1, 'position': [x, y],
         'id': str(uuid.uuid5(uuid.NAMESPACE_URL, WORKFLOW_ID + title)), 'name': title.splitlines()[0].strip('# ')}
    nodes.append(n)


def records_url(table):
    return f"=https://api.airtable.com/v0/{{{{ {BASE} }}}}/{table}"


# ---------- 1. Gather the sources (row y=0)
node(TRIGGER, 'n8n-nodes-base.manualTrigger', 1, 0, 0, {})
# Half an hour before 07 - collect postings. Claude is asked only when a source changed
node('Every Sunday', 'n8n-nodes-base.scheduleTrigger', 1.2, 0, 200, {
    'rule': {'interval': [{'field': 'cronExpression', 'expression': '30 11 * * 0'}]}})
node('Settings', 'n8n-nodes-base.set', 3.5, 224, 0, {'assignments': {'assignments': [
    {'id': str(uuid.uuid5(uuid.NAMESPACE_URL, 'base_id')), 'name': 'base_id', 'value': 'YOUR_AIRTABLE_BASE_ID', 'type': 'string'},
    {'id': str(uuid.uuid5(uuid.NAMESPACE_URL, 'user_id')), 'name': 'user_id', 'value': 'jonathan', 'type': 'string'},
    {'id': str(uuid.uuid5(uuid.NAMESPACE_URL, 'model')), 'name': 'model', 'value': 'claude-sonnet-5-5', 'type': 'string'},
]}, 'options': {}})
http('Get user', 448, 0, records_url('Users'), AIRTABLE)
code('Check user', 672, 0, 'check_user.js')
http('Read CV', 896, 0,
     f"=https://www.googleapis.com/drive/v3/files/{{{{ $json.cv_doc_id }}}}/export",
     DRIVE, query={'mimeType': 'text/plain'}, text=True)
http('List repos', 1120, 0,
     f"=https://api.github.com/users/{{{{ {USER}.github_username }}}}/repos",
     GITHUB, query={'type': 'owner', 'sort': 'pushed', 'per_page': '100'},
     headers={'Accept': 'application/vnd.github+json'}, alwaysOutputData=True)
http('Read READMEs', 1344, 0, "=https://api.github.com/repos/{{ $json.full_name }}/readme",
     GITHUB, headers={'Accept': 'application/vnd.github.raw+json'}, text=True, never_error=True)
http('Fetch homepage', 1568, 0, f"={{{{ {USER}.website_url }}}}", {}, text=True, executeOnce=True)
code('Find site pages', 1792, 0, 'find_site_pages.js')
http('Fetch site pages', 2016, 0, "={{ $json.url }}", {}, text=True, batching=True)
http('Get experience', 2240, 0, records_url('Experience'), AIRTABLE,
     query={'filterByFormula': f"={{{{ {USER}.user_filter }}}}"}, executeOnce=True)
http('Get skills', 2464, 0, records_url('Skills'), AIRTABLE, pages=True,
     query={'filterByFormula': f"={{{{ {USER}.user_filter }}}}"})

# ---------- 2. Ask Claude
code('Build request', 2752, 0, 'build_request.js')
code('Something new', 2864, 160, 'something_new.js')
http('Ask Claude', 2976, 0, 'https://api.anthropic.com/v1/messages', ANTHROPIC, method='POST',
     headers={'anthropic-version': '2026-10-21', 'anthropic-beta': 'server-side-fallback-2026-07-01'},
     body='={{ JSON.stringify($json.body) }}', timeout=600000, **({'disabled': True} if CLAUDE_OFF else {}))
code('Check answer', 3200, 0, 'check_answer.js')

# ---------- 3. Write to Airtable (branches run top to bottom)
code('Plan skills', 3488, 0, 'plan_skills.js')
http('Write skills', 3712, 0, '={{ $json.url }}', AIRTABLE, method='={{ $json.method }}',
     body='={{ JSON.stringify($json.body) }}', batching=True)
http('Read skills again', 3488, 240, records_url('Skills'), AIRTABLE, pages=True,
     query={'filterByFormula': f"={{{{ {USER}.user_filter }}}}"})
code('Plan experience', 3712, 240, 'plan_experience.js')
http('Write experience', 3936, 240, '={{ $json.url }}', AIRTABLE, method='={{ $json.method }}',
     body='={{ JSON.stringify($json.body) }}', batching=True)
http('Read skills after writes', 3488, 480, records_url('Skills'), AIRTABLE, pages=True,
     query={'filterByFormula': f"={{{{ {USER}.user_filter }}}}"})
code('Plan cleanup', 3712, 480, 'plan_cleanup.js')
http('Delete unused skills', 3936, 480, '={{ $json.url }}', AIRTABLE, method='DELETE', batching=True)
code('Summary', 3488, 720, 'summary.js')
# Last, so a build that failed on the way is tried again next week
http('Save sources hash', 3712, 720, f"=https://api.airtable.com/v0/{{{{ {BASE} }}}}/Users/{{{{ {USER}.record_id }}}}", AIRTABLE,
     method='PATCH', body="={{ JSON.stringify({ fields: { sources_hash: $('Build request').first().json.sources_hash } }) }}")
code('Build message', 3936, 720, 'build_message.js')
node('Send message', 'n8n-nodes-base.telegram', 1.2, 4160, 720, {
    'resource': 'message', 'chatId': f"={{{{ {USER}.chat_id }}}}", 'text': '={{ $json.text }}',
    'additionalFields': {'appendAttribution': False, 'disable_web_page_preview': True, 'parse_mode': 'HTML'}},
    credentials=TELEGRAM, retryOnFail=True, maxTries=3, waitBetweenTries=2000)

# Airtable sometimes refuses one connection (seen 3 times): every HTTP node is tried 3 times.
# Ask Claude only twice: a retry after a timeout can pay for the same answer twice
for n in nodes:
    if n['type'] == 'n8n-nodes-base.httpRequest':
        claude = n['name'] == 'Ask Claude'
        n.update({'retryOnFail': True, 'maxTries': 2 if claude else 3, 'waitBetweenTries': 5000 if claude else 2000})

# Public pages need no credential: drop the empty credential settings
for n in nodes:
    if n['type'] == 'n8n-nodes-base.httpRequest' and not n.get('credentials'):
        n.pop('credentials', None)
        p = n['parameters']
        p.pop('nodeCredentialType')
        p['authentication'] = 'none'

sticky('## 1 · Gather the sources\nMy Users row → CV (Google Drive) → GitHub repos + READMEs → my site → what Airtable already has',
       -80, -200, 2680, 560, 7)
sticky('## 2 · Ask Claude\nOne request with all sources + a JSON schema for the answer.\nEvery Sunday: only if a source changed',
       2672, -200, 680, 560, 4)
sticky('## 3 · Write to Airtable\nTop to bottom: skills first, then experience linked to them,\nthen delete skills nothing uses, then a summary and a Telegram message.',
       3408, -200, 960, 1100, 6)

chain = [TRIGGER, 'Settings', 'Get user', 'Check user', 'Read CV', 'List repos', 'Read READMEs',
         'Fetch homepage', 'Find site pages', 'Fetch site pages', 'Get experience', 'Get skills',
         'Build request', 'Something new', 'Ask Claude', 'Check answer']
connections = {a: {'main': [[{'node': b, 'type': 'main', 'index': 0}]]} for a, b in zip(chain, chain[1:])}
connections['Every Sunday'] = {'main': [[{'node': 'Settings', 'type': 'main', 'index': 0}]]}
for a, b in (('Summary', 'Save sources hash'), ('Save sources hash', 'Build message'), ('Build message', 'Send message')):
    connections[a] = {'main': [[{'node': b, 'type': 'main', 'index': 0}]]}
connections['Check answer'] = {'main': [[{'node': n, 'type': 'main', 'index': 0}
                                         for n in ('Plan skills', 'Read skills again', 'Read skills after writes', 'Summary')]]}
connections['Plan skills'] = {'main': [[{'node': 'Write skills', 'type': 'main', 'index': 0}]]}
connections['Read skills again'] = {'main': [[{'node': 'Plan experience', 'type': 'main', 'index': 0}]]}
connections['Plan experience'] = {'main': [[{'node': 'Write experience', 'type': 'main', 'index': 0}]]}
connections['Read skills after writes'] = {'main': [[{'node': 'Plan cleanup', 'type': 'main', 'index': 0}]]}
connections['Plan cleanup'] = {'main': [[{'node': 'Delete unused skills', 'type': 'main', 'index': 0}]]}

workflow = {
    'id': WORKFLOW_ID,
    'name': '02 - profile build',
    'nodes': nodes,
    'connections': connections,
    'settings': {'executionOrder': 'v1', 'callerPolicy': 'workflowsFromSameOwner',
                 'timezone': 'Asia/Jerusalem', 'errorWorkflow': ERROR_WORKFLOW_ID},
    'active': False,
    'pinData': {},
    'tags': [],
}
OUT.write_text(json.dumps(workflow, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
print(f'wrote {OUT} ({len(nodes)} nodes, claude {"OFF" if CLAUDE_OFF else "on"})')
