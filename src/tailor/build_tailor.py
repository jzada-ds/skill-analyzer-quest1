"""Generates the n8n workflow "04 - tailor" (Flow B) from the .js files next to this script
and the shared CV renderer in ../cv.

Usage: python build_tailor.py <output.json> [--posting "<link or text>"]
--posting sets what "Run by hand" tailors (for tests from the terminal).
--claude-off disables the Claude calls, for a free test of the steps before them.
"""
import json
import sys
import uuid
from pathlib import Path

HERE = Path(__file__).parent
CV = HERE.parent / 'cv'
OUT = Path(sys.argv[1])
TEST_POSTING = sys.argv[sys.argv.index('--posting') + 1] if '--posting' in sys.argv else ''
if '--posting-file' in sys.argv:
    TEST_POSTING = Path(sys.argv[sys.argv.index('--posting-file') + 1]).read_text(encoding='utf-8')
# --claude-off: a free test of everything before the first Claude call (it stops there)
CLAUDE_OFF = '--claude-off' in sys.argv

WORKFLOW_ID = 'tailor04FlowB001'
ERROR_WORKFLOW_ID = 'errAlert90Notify'
SCORE_WORKFLOW_ID = 'scorePosting05AB'
AIRTABLE = {'airtableTokenApi': {'id': 'ABBZJTm3KUdWB65B', 'name': 'Airtable - skill-analyzer'}}
DRIVE = {'googleDriveOAuth2Api': {'id': 'tauAoQoOcjZJ56FI', 'name': 'Google Drive - skill-analyzer'}}
DOCS = {'googleDocsOAuth2Api': {'id': 'ydIuqvfeJk8ccXHM', 'name': 'Google Docs - skill-analyzer'}}
ANTHROPIC = {'anthropicApi': {'id': 'qLrtEjMls0zyi1Wy', 'name': 'Anthropic account'}}
TELEGRAM = {'telegramApi': {'id': 'JRUSc8S1S2c7RzW2', 'name': 'Telegram - skill-analyzer'}}
RETRY = {'retryOnFail': True, 'maxTries': 3, 'waitBetweenTries': 2000}
# Claude calls get one more try after 5 seconds (an overloaded or dropped call). Only two tries in all:
# a retry after a timeout can pay for the same answer twice
CLAUDE_RETRY = {'retryOnFail': True, 'maxTries': 2, 'waitBetweenTries': 5000}
S = "$('Settings').first().json"
USER = "$('Check user').first().json"

nodes = []
connections = {}


def node(name, type_, version, x, y, parameters, **extra):
    n = {'parameters': parameters, 'type': type_, 'typeVersion': version, 'position': [x, y],
         'id': str(uuid.uuid5(uuid.NAMESPACE_URL, WORKFLOW_ID + name)), 'name': name}
    n.update(extra)
    nodes.append(n)


def layout_model():
    """../cv/layout_model.js with the Helvetica width table filled in"""
    widths = json.dumps(json.loads((CV / 'helvetica_widths.json').read_text(encoding='utf-8')), separators=(',', ':'))
    js = (CV / 'layout_model.js').read_text(encoding='utf-8')
    assert '/*WIDTHS*/null' in js
    return js.replace('/*WIDTHS*/null', widths)


# Code nodes that measure the page get the shared layout model (and the fit tools) on top
FIT_SHARED = ('layout_model', 'fit_tools.js')
# Read input and Clean posting share their functions with 07 - collect postings
POSTING_TOOLS = ('posting_tools.js',)
# Which projects may appear on the CV
PROJECT_TOOLS = ('project_tools.js',)


def code(name, x, y, source, shared=()):
    path = HERE / source if (HERE / source).exists() else CV / source
    js = path.read_text(encoding='utf-8') if source.endswith('.js') else source
    parts = [layout_model() if s == 'layout_model' else (HERE / s).read_text(encoding='utf-8') for s in shared]
    node(name, 'n8n-nodes-base.code', 2, x, y, {'jsCode': '\n'.join(parts + [js])})


def http(name, x, y, url, credentials=None, *, method='GET', query=None, headers=None, body=None,
         raw=None, file_out=False, full_text=False, timeout=None, retry=True, pages=False):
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
    if raw:
        p.update({'sendBody': True, 'contentType': 'raw', 'rawContentType': raw[0], 'body': raw[1]})
    options = {}
    if file_out:
        options['response'] = {'response': {'responseFormat': 'file', 'outputPropertyName': 'data'}}
    if full_text:
        options['response'] = {'response': {'neverError': True, 'responseFormat': 'text'}}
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
    extra = {'credentials': credentials} if credentials else {}
    if retry:
        extra.update(RETRY)
    node(name, 'n8n-nodes-base.httpRequest', 4.5, x, y, p, **extra)


def telegram(name, x, y, params):
    node(name, 'n8n-nodes-base.telegram', 1.2, x, y, {
        'resource': 'message', 'chatId': f"={{{{ {USER}.chat_id }}}}", **params}, credentials=TELEGRAM, **RETRY)


def link(a, *targets):
    connections.setdefault(a, {'main': [[]]})['main'][0].extend({'node': b, 'type': 'main', 'index': 0} for b in targets)


def chain(*names):
    for a, b in zip(names, names[1:]):
        link(a, b)


def records_url(table):
    return f"=https://api.airtable.com/v0/{{{{ {S}.base_id }}}}/{table.replace(' ', '%20')}"


def claude(name, x, y, sonnet=True):
    headers = {'anthropic-version': '2026-10-21'}
    if sonnet:  # server-side fallback exists for Sonnet, not for Haiku
        headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'
    http(name, x, y, 'https://api.anthropic.com/v1/messages', ANTHROPIC, method='POST', headers=headers,
         body='={{ JSON.stringify($json.body) }}', timeout=600000, retry=False)
    nodes[-1].update(CLAUDE_RETRY)
    if CLAUDE_OFF:
        nodes[-1]['disabled'] = True


# ---------- 1. Start: from the bot (03), or by hand with a test posting
node('Called by the bot', 'n8n-nodes-base.executeWorkflowTrigger', 1.1, 0, 0, {'inputSource': 'passthrough'})
if TEST_POSTING:  # a terminal run starts at the first enabled trigger: make it "Run by hand"
    nodes[-1]['disabled'] = True
node('Run by hand', 'n8n-nodes-base.manualTrigger', 1, 0, 200, {})
node('Test input', 'n8n-nodes-base.set', 3.5, 224, 200, {'assignments': {'assignments': [
    {'id': str(uuid.uuid5(uuid.NAMESPACE_URL, WORKFLOW_ID + 'test posting')), 'name': 'posting',
     'value': TEST_POSTING, 'type': 'string'}]}, 'options': {}})
node('Settings', 'n8n-nodes-base.set', 3.5, 448, 0, {'assignments': {'assignments': [
    {'id': str(uuid.uuid5(uuid.NAMESPACE_URL, WORKFLOW_ID + k)), 'name': k, 'value': v, 'type': 'string'}
    for k, v in [('base_id', 'YOUR_AIRTABLE_BASE_ID'), ('user_id', 'jonathan'),
                 ('model_sonnet', 'claude-sonnet-5-5'), ('model_haiku', 'claude-haiku-5-5'),
                 ('folder_name', 'Skill Analyzer - CVs'), ('posting', '={{ $json.posting }}')]]}, 'options': {}})
http('Get user', 672, 0, records_url('Users'), AIRTABLE)
code('Check user', 896, 0, """// My Users row: where the CV is, which chat gets the answer, and a filter for my rows
const { user_id } = $('Settings').first().json;
const row = ($input.first().json.records || []).find((r) => r.fields.user_id === user_id);
if (!row) throw new Error(`No Users row with user_id "${user_id}"`);
const doc = String(row.fields.cv_doc_id || '').match(/\\/d\\/([\\w-]+)/);
const chat = String(row.fields.telegram_chat_id || '').trim();
if (!chat) throw new Error('telegram_chat_id is empty');
return [{ json: {
  record_id: row.id,
  cv_doc_id: doc ? doc[1] : String(row.fields.cv_doc_id).trim(),
  chat_id: chat,
  user_filter: `FIND(",${user_id},", "," & ARRAYJOIN({user}, ",") & ",")`,
} }];
""")

# ---------- 2. The posting: fetch a link, or take the pasted text
code('Read input', 1120, 0, 'read_input.js', POSTING_TOOLS)
code('Needs fetching', 1344, -120, "// Passes the item on only for a link\nreturn $input.first().json.kind === 'link' ? [$input.first()] : [];\n")
code('Saved posting', 1344, 360, "// Passes the item on only for a posting 07 suggested (saved in Job Postings)\nreturn $input.first().json.kind === 'saved' ? [$input.first()] : [];\n")
http('Get saved posting', 1568, 360, records_url('Job Postings') + '/{{ $json.record_id }}', AIRTABLE)
# Saved without its place (before 2026-12-10, or the source did not say): its page is read again
code('Place missing', 1792, 480, "// Continues when the saved posting has a link and no place\n"
     "const f = $input.first().json.fields || {};\n"
     "return f.url && !f.location ? [{ json: { fetch_url: planInput(f.url).fetch_url } }] : [];\n", POSTING_TOOLS)
code('Place known', 1792, 300, "// Continues when there is nothing to read again\n"
     "const f = $input.first().json.fields || {};\n"
     "return f.url && !f.location ? [] : [$input.first()];\n")
http('Fetch saved page', 2016, 480, '={{ $json.fetch_url }}', full_text=True, timeout=30000, retry=False, headers={
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
    'Accept': 'text/html,application/json;q=0.9,*/*;q=0.8'})
nodes[-1]['onError'] = 'continueRegularOutput'  # a page that is gone: go on with what is saved
code('Pasted text', 1344, 120, "// Passes the item on only for pasted text\nreturn $input.first().json.kind === 'text' ? [$input.first()] : [];\n")
http('Fetch posting', 1568, -120, '={{ $json.fetch_url }}', full_text=True, timeout=30000, headers={
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
    'Accept': 'text/html,application/json;q=0.9,*/*;q=0.8'})
code('Clean posting', 1792, 0, 'clean_posting.js', POSTING_TOOLS)
code('Posting readable', 2016, 0, "// Continues only when there is enough posting text\nreturn $input.first().json.ok ? [$input.first()] : [];\n")
code('Posting unreadable', 2016, 240, "// Continues only when the posting could not be read\nreturn $input.first().json.ok ? [] : [$input.first()];\n")
telegram('Ask to paste', 2240, 240, {'text': (
    "=I could not read the posting: {{ $json.problem.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') }}.\n\n"
    "Send /tailor again with the posting text pasted after it (copy it from the job page).")
    , 'additionalFields': {'appendAttribution': False, 'disable_web_page_preview': True, 'parse_mode': 'HTML'}})

# ---------- 3. My facts: CV - master + the inventory from 02 - profile build
http('Read CV', 2240, 0, f"=https://www.googleapis.com/drive/v3/files/{{{{ {USER}.cv_doc_id }}}}/export", DRIVE,
     query={'mimeType': 'text/plain'})
code('Parse CV', 2464, 0, 'parse_cv.js')
http('Get experience', 2688, 0, records_url('Experience'), AIRTABLE,
     query={'filterByFormula': f"={{{{ {USER}.user_filter }}}}"})
http('Get skills', 2912, 0, records_url('Skills'), AIRTABLE, pages=True,
     query={'filterByFormula': f"={{{{ {USER}.user_filter }}}}"})
code('Build inventory', 3136, 0, 'build_inventory.js')

# ---------- 4. The score from 05 - score posting, then two Claude calls: write, check
code('Build score request', 3360, 0, 'build_score_request.js', PROJECT_TOOLS)
node('Score posting', 'n8n-nodes-base.executeWorkflow', 1.2, 3584, 0, {
    'source': 'database',
    'workflowId': {'__rl': True, 'mode': 'id', 'value': SCORE_WORKFLOW_ID},
    'mode': 'once',
    'options': {'waitForSubWorkflow': True}}, alwaysOutputData=True)
if CLAUDE_OFF:
    nodes[-1]['disabled'] = True
# Keeps the old node name: the later steps read $('Check analysis')
code('Check analysis', 3808, 0, "// The score from 05 - score posting, under the name the later steps read.\n"
     "// 05 returning nothing must fail loudly (90 - error alert), not end the run without a reply\n"
     "if (!Object.keys($input.first()?.json || {}).length) throw new Error('05 - score posting returned no score');\n"
     "return [$input.first()];\n")
# The two projects of this CV, by the judges' votes; the later steps read my facts from here
code('Choose projects', 3920, 180, 'choose_projects.js', PROJECT_TOOLS)
code('Build CV request', 4032, 0, 'build_cv_request.js')
claude('Ask Sonnet: write CV', 4256, 0)
code('Check CV', 4480, 0, 'check_cv.js', FIT_SHARED)
code('Build check', 4704, 0, 'build_check.js')
claude('Ask Haiku: check', 4928, 0, sonnet=False)
code('Apply check', 5152, 0, 'apply_check.js')

# ---------- 4b. One page, measured before the Doc is made: plan, then only if needed
# a targeted Sonnet edit (checked by Haiku), then code removals by relevance
code('Plan fit', 5376, 0, 'plan_fit.js', FIT_SHARED)
code('Claude fit', 5600, -160, "// Continues when the plan has work for Claude (shorten, merge or fill)\nreturn $input.first().json.needs_claude ? [$input.first()] : [];\n")
code('No Claude fit', 5600, 160, "// Continues when there is nothing for Claude to do\nreturn $input.first().json.needs_claude ? [] : [$input.first()];\n")
code('Build fit request', 5824, -160, 'build_fit_request.js', FIT_SHARED)
claude('Ask Sonnet: fit', 6048, -160)
code('Check fit', 6272, -160, 'check_fit.js', FIT_SHARED)
code('Build fit check', 6496, -160, 'build_check.js')
claude('Ask Haiku: check fit', 6720, -160, sonnet=False)
code('Apply fit', 6944, 0, 'apply_fit.js', FIT_SHARED)
SHIFT_FROM = len(nodes)  # the nodes after this point are drawn 1792 px further right

# ---------- 5. The document: HTML -> Google Doc -> exact layout -> PDF
code('Render HTML', 5376, 0, 'render_html.js')
http('Find folder', 5600, 0, 'https://www.googleapis.com/drive/v3/files', DRIVE, query={
    'q': f"=name = '{{{{ {S}.folder_name }}}}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false",
    'fields': 'files(id,name)'})
code('Folder exists', 5824, -120, """// Passes the folder on when it already exists
const found = ($input.first().json.files || [])[0];
return found ? [{ json: { folder_id: found.id } }] : [];
""")
code('Folder missing', 5824, 120, """// Passes an item on only when the folder does not exist yet
return ($input.first().json.files || []).length ? [] : [{ json: {} }];
""")
http('Create folder', 6048, 120, 'https://www.googleapis.com/drive/v3/files', DRIVE, method='POST',
     body=f"={{{{ JSON.stringify({{ name: {S}.folder_name, mimeType: 'application/vnd.google-apps.folder' }}) }}}}")
code('Build upload', 6272, 0, """// One multipart request: the file's details (name, folder, "make it a Google Doc")
// and the HTML itself. Drive converts the HTML into a Google Doc on upload.
const folderId = $json.folder_id || $json.id;
const { html, title } = $('Render HTML').first().json;
const boundary = `cv-${Date.now()}`;
const meta = { name: title, mimeType: 'application/vnd.google-apps.document', parents: [folderId] };
const body = [
  `--${boundary}`, 'Content-Type: application/json; charset=UTF-8', '', JSON.stringify(meta),
  `--${boundary}`, 'Content-Type: text/html; charset=UTF-8', '', html,
  `--${boundary}--`, '',
].join('\\r\\n');
return [{ json: { boundary, body } }];
""")
http('Upload as Doc', 6496, 0, 'https://www.googleapis.com/upload/drive/v3/files', DRIVE, method='POST',
     query={'uploadType': 'multipart', 'fields': 'id,webViewLink'},
     raw=('=multipart/related; boundary={{ $json.boundary }}', '={{ $json.body }}'))
http('Get doc', 6720, 0, '=https://docs.googleapis.com/v1/documents/{{ $json.id }}', DOCS)
code('Polish layout', 6944, 0, 'polish_layout.js', ('layout_model',))
http('Apply layout', 7168, 0, '=https://docs.googleapis.com/v1/documents/{{ $json.document_id }}:batchUpdate', DOCS,
     method='POST', body='={{ JSON.stringify($json.body) }}')
http('Export PDF', 7392, 0, "=https://www.googleapis.com/drive/v3/files/{{ $('Upload as Doc').first().json.id }}/export",
     DRIVE, query={'mimeType': 'application/pdf'}, file_out=True)
code('Name the PDF', 7616, 0, """// Telegram shows this name on the file
const items = $input.all();
items[0].binary.data.fileName = `${$('Render HTML').first().json.title}.pdf`;
return items;
""")
# The text of each page of the PDF: how many pages, and how many lines spilled onto page 2
node('Count pages', 'n8n-nodes-base.extractFromFile', 1, 7840, 0,
     {'operation': 'pdf', 'binaryPropertyName': 'data', 'options': {'joinPages': False}})


# ---------- 6. The safety net of the one-page rule: if the PDF is still longer than one page, code removes
# by relevance what spilled over, and the CV is made again (the long Doc goes to the trash)
code('Page check', 8064, 0, 'page_check.js', FIT_SHARED)
code('Too long', 8288, -480, "// Continues when the PDF is longer than one page\nreturn $input.first().json.route === 'trim' ? [$input.first()] : [];\n")
code('Fits one page', 8288, 160, "// Continues when the PDF is one page (or nothing more can be cut)\nconst d = $input.first().json;\nreturn d.route === 'fits' || d.route === 'give_up' ? [$input.first()] : [];\n")
http('Trash long doc', 8512, -480, "=https://www.googleapis.com/drive/v3/files/{{ $('Upload as Doc').first().json.id }}", DRIVE,
     method='PATCH', body='={{ JSON.stringify({ trashed: true }) }}')
code('Code trims', 8736, -480, "// The trimmed CV goes back to Render HTML\nreturn [{ json: $('Page check').first().json.trimmed }];\n")

# ---------- 7a. Answer in Telegram (runs first: it is what I wait for)
code('Build reply', 8736, -240, 'build_reply.js', FIT_SHARED)
telegram('Send summary', 8960, -240, {'text': '={{ $json.text }}', 'additionalFields': {
    'appendAttribution': False, 'disable_web_page_preview': True, 'parse_mode': 'HTML'}})
code('PDF again', 9184, -240, "// The PDF from Name the PDF (the message node's output has no file)\nreturn $('Name the PDF').all();\n")
telegram('Send PDF', 9408, -240, {'operation': 'sendDocument', 'binaryData': True, 'binaryPropertyName': 'data',
                                  'additionalFields': {'caption': "={{ $('Render HTML').first().json.title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') }}",
                                                       'parse_mode': 'HTML'}})

# ---------- 7b. Save to Airtable (branches run top to bottom)
http('Find posting', 8736, 240, records_url('Job Postings'), AIRTABLE, query={
    'filterByFormula': f"=AND({{unique_key}} = '{{{{ $('Clean posting').first().json.unique_key }}}}', {{{{ {USER}.user_filter }}}})"})
code('Plan posting', 8960, 240, 'plan_posting.js')
http('Write posting', 9184, 240, '={{ $json.url }}', AIRTABLE, method='={{ $json.method }}',
     body='={{ JSON.stringify($json.body) }}')
code('Plan gap skills', 9408, 160, 'plan_gap_skills.js')
http('Write gap skills', 9632, 160, '={{ $json.url }}', AIRTABLE, method='POST', body='={{ JSON.stringify($json.body) }}')
code('Plan removal', 9408, 320, """// The requirements from an earlier /tailor of this posting, to be replaced
const settings = $('Settings').first().json;
const old = $('Write posting').first().json.fields?.requirements || [];
const table = `https://api.airtable.com/v0/${settings.base_id}/${encodeURIComponent('Job Requirements')}`;
const inTens = (list) => Array.from({ length: Math.ceil(list.length / 10) }, (_, i) => list.slice(i * 10, i * 10 + 10));
return inTens(old).map((ids) => ({ json: { url: `${table}?${ids.map((id) => `records%5B%5D=${id}`).join('&')}` } }));
""")
http('Delete old requirements', 9632, 320, '={{ $json.url }}', AIRTABLE, method='DELETE')
http('Read skills again', 9408, 480, records_url('Skills'), AIRTABLE, pages=True,
     query={'filterByFormula': f"={{{{ {USER}.user_filter }}}}"})
code('Plan requirements', 9632, 480, 'plan_requirements.js')
http('Write requirements', 9856, 480, '={{ $json.url }}', AIRTABLE, method='POST', body='={{ JSON.stringify($json.body) }}')
code('Plan tailored CV', 9408, 640, 'plan_tailored_cv.js', FIT_SHARED)
http('Write tailored CV', 9632, 640, '={{ $json.url }}', AIRTABLE, method='POST', body='={{ JSON.stringify($json.body) }}')
# A link to a company's own board adds that board to Target Companies, scanned by 07
http('Get companies', 9408, 800, records_url('Target Companies'), AIRTABLE,
     query={'filterByFormula': f"={{{{ {USER}.user_filter }}}}"})
code('Plan learned board', 9632, 800, 'plan_learned_board.js', ('../flow_a/boards.js',))
http('Write learned board', 9856, 800, '={{ $json.url }}', AIRTABLE, method='POST', body='={{ JSON.stringify($json.body) }}')

node('Note', 'n8n-nodes-base.stickyNote', 1, -80, -420, {
    'content': '## 04 · Tailor (Flow B)\n'
               'Called by `03 - telegram bot` for `/tailor <link or text>`.\n'
               'Posting → my facts → `05 - score posting`: requirements once per posting, 5 Haiku judgments, score with a range → the two projects that fit the posting best, by the judges\' votes → Sonnet writes the CV with a source '
               'per line → Haiku checks every line, unsupported lines are removed → '
               'one page, measured in code before the Doc is made: only if needed a targeted Sonnet edit '
               'checked by Haiku, then removals by relevance → '
               'HTML → Google Doc → PDF → Telegram, then Airtable.\n'
               'Errors go to `90 - error alert`.',
    'height': 260, 'width': 520, 'color': 7})

# ---------- connections
link('Called by the bot', 'Settings')
chain('Run by hand', 'Test input', 'Settings', 'Get user', 'Check user', 'Read input')
link('Read input', 'Needs fetching', 'Pasted text', 'Saved posting')
chain('Saved posting', 'Get saved posting')
link('Get saved posting', 'Place missing', 'Place known')
chain('Place missing', 'Fetch saved page', 'Clean posting')
link('Place known', 'Clean posting')
chain('Needs fetching', 'Fetch posting', 'Clean posting')
link('Pasted text', 'Clean posting')
link('Clean posting', 'Posting readable', 'Posting unreadable')
link('Posting unreadable', 'Ask to paste')
chain('Posting readable', 'Read CV', 'Parse CV', 'Get experience', 'Get skills', 'Build inventory',
      'Build score request', 'Score posting', 'Check analysis', 'Choose projects', 'Build CV request', 'Ask Sonnet: write CV',
      'Check CV', 'Build check', 'Ask Haiku: check', 'Apply check', 'Plan fit')
link('Plan fit', 'Claude fit', 'No Claude fit')
chain('Claude fit', 'Build fit request', 'Ask Sonnet: fit', 'Check fit', 'Build fit check', 'Ask Haiku: check fit', 'Apply fit')
link('No Claude fit', 'Apply fit')
chain('Apply fit', 'Render HTML', 'Find folder')
link('Find folder', 'Folder exists', 'Folder missing')
link('Folder exists', 'Build upload')
chain('Folder missing', 'Create folder', 'Build upload')
chain('Build upload', 'Upload as Doc', 'Get doc', 'Polish layout', 'Apply layout', 'Export PDF', 'Name the PDF',
      'Count pages', 'Page check')
link('Page check', 'Too long', 'Fits one page')
chain('Too long', 'Trash long doc', 'Code trims', 'Render HTML')
link('Fits one page', 'Build reply', 'Find posting')
chain('Build reply', 'Send summary', 'PDF again', 'Send PDF')
chain('Find posting', 'Plan posting', 'Write posting')
link('Write posting', 'Plan gap skills', 'Plan removal', 'Read skills again', 'Plan tailored CV', 'Get companies')
chain('Get companies', 'Plan learned board', 'Write learned board')
chain('Plan gap skills', 'Write gap skills')
chain('Plan removal', 'Delete old requirements')
chain('Read skills again', 'Plan requirements', 'Write requirements')
chain('Plan tailored CV', 'Write tailored CV')

for n in nodes[SHIFT_FROM:]:
    if n['type'] != 'n8n-nodes-base.stickyNote':
        n['position'][0] += 1792

names = {n['name'] for n in nodes}
for a, c in connections.items():
    assert a in names, a
    for t in c['main'][0]:
        assert t['node'] in names, t['node']

workflow = {'id': WORKFLOW_ID, 'name': '04 - tailor', 'nodes': nodes, 'connections': connections,
            'settings': {'executionOrder': 'v1', 'callerPolicy': 'workflowsFromSameOwner',
                         **({} if CLAUDE_OFF else {'errorWorkflow': ERROR_WORKFLOW_ID})},
            'active': False, 'pinData': {}, 'tags': []}
OUT.write_text(json.dumps(workflow, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
print(f'wrote {OUT} ({len(nodes)} nodes)')
