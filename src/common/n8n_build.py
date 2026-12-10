"""Shared helpers for the workflow builders of Flow A (06, 07): nodes, connections, credentials,
and the nodes that load my profile (the same ones 04 - tailor uses)."""
import json
import uuid
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent
AIRTABLE = {'airtableTokenApi': {'id': 'ABBZJTm3KUdWB65B', 'name': 'Airtable - skill-analyzer'}}
DRIVE = {'googleDriveOAuth2Api': {'id': 'tauAoQoOcjZJ56FI', 'name': 'Google Drive - skill-analyzer'}}
ANTHROPIC = {'anthropicApi': {'id': 'qLrtEjMls0zyi1Wy', 'name': 'Anthropic account'}}
TELEGRAM = {'telegramApi': {'id': 'JRUSc8S1S2c7RzW2', 'name': 'Telegram - skill-analyzer'}}
RETRY = {'retryOnFail': True, 'maxTries': 3, 'waitBetweenTries': 2000}
# Claude calls get one more try after 5 seconds (an overloaded or dropped call). Only two tries in all:
# a retry after a timeout can pay for the same answer twice
CLAUDE_RETRY = {'retryOnFail': True, 'maxTries': 2, 'waitBetweenTries': 5000}
ERROR_WORKFLOW_ID = 'errAlert90Notify'
BASE_ID = 'YOUR_AIRTABLE_BASE_ID'
USER_ID = 'jonathan'
S = "$('Settings').first().json"
USER = "$('Check user').first().json"
# My fields: only roles in these are suggested (07) and counted in the market map (08)
RELEVANT_FIELDS = ['Data & analytics', 'Software development', 'QA & automation', 'Information systems & IT']
BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'


class Workflow:
    def __init__(self, workflow_id, name, here):
        self.id = workflow_id
        self.name = name
        self.here = Path(here)
        self.nodes = []
        self.connections = {}

    # ---------- nodes
    def node(self, name, type_, version, x, y, parameters, **extra):
        n = {'parameters': parameters, 'type': type_, 'typeVersion': version, 'position': [x, y],
             'id': str(uuid.uuid5(uuid.NAMESPACE_URL, self.id + name)), 'name': name}
        n.update(extra)
        self.nodes.append(n)
        return n

    def code(self, name, x, y, source, shared=()):
        """source: a .js file next to the builder (or a path under src/), or the code itself.
        shared: .js files under src/ put on top of the code."""
        def read(path):
            p = self.here / path if (self.here / path).exists() else SRC / path
            return p.read_text(encoding='utf-8')
        js = read(source) if source.endswith('.js') else source
        return self.node(name, 'n8n-nodes-base.code', 2, x, y, {'jsCode': '\n'.join([read(s) for s in shared] + [js])})

    def http(self, name, x, y, url, credentials=None, *, method='GET', query=None, headers=None, body=None,
             full_text=False, timeout=None, retry=True, batch=None, airtable_pages=False, **extra):
        p = {'method': method, 'url': url}
        if credentials:
            p.update({'authentication': 'predefinedCredentialType', 'nodeCredentialType': next(iter(credentials))})
        if query:
            p.update({'sendQuery': True, 'specifyQuery': 'keypair',
                      'queryParameters': {'parameters': [{'name': k, 'value': v} for k, v in query.items()]}})
        if headers:
            p.update({'sendHeaders': True, 'specifyHeaders': 'keypair',
                      'headerParameters': {'parameters': [{'name': k, 'value': v} for k, v in headers.items()]}})
        if body:
            p.update({'sendBody': True, 'specifyBody': 'json', 'jsonBody': body})
        options = {}
        if full_text:  # never fails on an error status: the next node reads the status code
            options['response'] = {'response': {'neverError': True, 'responseFormat': 'text', 'fullResponse': True}}
        if timeout:
            options['timeout'] = timeout
        if batch:  # at most this many requests at once
            options['batching'] = {'batch': {'batchSize': batch, 'batchInterval': 200}}
        if airtable_pages:  # every page of an Airtable list (100 rows each), one item per page
            options['pagination'] = {'pagination': {
                'paginationMode': 'updateAParameterInEachRequest',
                'parameters': {'parameters': [{'type': 'qs', 'name': 'offset', 'value': '={{ $response.body.offset }}'}]},
                'paginationCompleteWhen': 'other',
                'completeExpression': '={{ !$response.body.offset }}',
                'limitPagesFetched': True, 'maxRequests': 50}}
            # A whole-table read happens once, however many items come in: after a read of 2+ pages
            # the next read ran once per page and returned every row twice (08, 2026-12-09)
            extra.setdefault('executeOnce', True)
        p['options'] = options
        if credentials:
            extra['credentials'] = credentials
        if retry:
            extra.update(RETRY)
        return self.node(name, 'n8n-nodes-base.httpRequest', 4.5, x, y, p, **extra)

    def claude(self, name, x, y, sonnet=True, **extra):
        headers = {'anthropic-version': '2026-10-21'}
        if sonnet:  # server-side fallback exists for Sonnet, not for Haiku
            headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'
        return self.http(name, x, y, 'https://api.anthropic.com/v1/messages', ANTHROPIC, method='POST', headers=headers,
                         body='={{ JSON.stringify($json.body) }}', timeout=600000, retry=False, **CLAUDE_RETRY, **extra)

    def telegram(self, name, x, y, text):
        return self.node(name, 'n8n-nodes-base.telegram', 1.2, x, y, {
            'resource': 'message', 'chatId': f"={{{{ {USER}.chat_id }}}}", 'text': text,
            'additionalFields': {'appendAttribution': False, 'disable_web_page_preview': True, 'parse_mode': 'HTML'}},
            credentials=TELEGRAM, **RETRY)

    def note(self, content, x=-80, y=-420, height=220, width=520):
        return self.node('Note', 'n8n-nodes-base.stickyNote', 1, x, y,
                         {'content': content, 'height': height, 'width': width, 'color': 7})

    # ---------- connections
    def link(self, a, *targets):
        self.connections.setdefault(a, {'main': [[]]})['main'][0].extend(
            {'node': b, 'type': 'main', 'index': 0} for b in targets)

    def chain(self, *names):
        for a, b in zip(names, names[1:]):
            self.link(a, b)

    # ---------- my profile (the same nodes and code as 04 - tailor)
    def settings(self, x, y, extra=()):
        """A Code node named Settings: the base, the user, the models, plus extra (name, value) pairs"""
        values = {'base_id': BASE_ID, 'user_id': USER_ID, 'model_sonnet': 'claude-sonnet-5-5',
                  'model_haiku': 'claude-haiku-5-5', **dict(extra)}
        return self.code('Settings', x, y, '// Settings for this workflow\nreturn [{ json: '
                         + json.dumps(values, ensure_ascii=False, indent=2) + ' }];\n')

    def profile(self, x, y, step=224, cv=True):
        """Get user -> Check user [-> Read CV -> Parse CV] -> Get experience -> Get skills -> Build inventory.
        Returns the names in order."""
        names = []
        self.http('Get user', x, y, records_url('Users'), AIRTABLE)
        self.code('Check user', x + step, y, 'common/check_user.js')
        names += ['Get user', 'Check user']
        if cv:
            self.http('Read CV', x + step * len(names), y,
                      f"=https://www.googleapis.com/drive/v3/files/{{{{ {USER}.cv_doc_id }}}}/export", DRIVE,
                      query={'mimeType': 'text/plain'})
            names.append('Read CV')
            self.code('Parse CV', x + step * len(names), y, 'cv/parse_cv.js')
            names.append('Parse CV')
        self.http('Get experience', x + step * len(names), y, records_url('Experience'), AIRTABLE,
                  query={'filterByFormula': f"={{{{ {USER}.user_filter }}}}"})
        names.append('Get experience')
        self.http('Get skills', x + step * len(names), y, records_url('Skills'), AIRTABLE, airtable_pages=True,
                  query={'filterByFormula': f"={{{{ {USER}.user_filter }}}}"})
        names.append('Get skills')
        self.code('Build inventory', x + step * len(names), y, 'tailor/build_inventory.js')
        names.append('Build inventory')
        return names

    # ---------- output
    def write(self, out, timezone='Asia/Jerusalem', error_workflow=True):
        names = {n['name'] for n in self.nodes}
        for a, c in self.connections.items():
            assert a in names, a
            for t in c['main'][0]:
                assert t['node'] in names, t['node']
        settings = {'executionOrder': 'v1', 'callerPolicy': 'workflowsFromSameOwner', 'timezone': timezone}
        if error_workflow:
            settings['errorWorkflow'] = ERROR_WORKFLOW_ID
        wf = {'id': self.id, 'name': self.name, 'nodes': self.nodes, 'connections': self.connections,
              'settings': settings, 'active': False, 'pinData': {}, 'tags': []}
        Path(out).write_text(json.dumps(wf, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
        print(f'wrote {out} ({len(self.nodes)} nodes)')


def records_url(table):
    return f"=https://api.airtable.com/v0/{{{{ {S}.base_id }}}}/{table.replace(' ', '%20')}"
