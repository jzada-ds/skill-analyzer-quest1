"""Generates the n8n workflow "07 - collect postings".

Sunday and Wednesday at 12:00: the job lists of every active Target Company and Job Site ->
student and intern roles in Israel never seen before -> the text of each (the same reading as
/tailor) -> 05 - score posting -> Job Postings, Job Requirements and gap skills -> Telegram:
the best new ones with a /tailor_<id> command. Boards learned from job links join Target Companies.
With --gmail-credential, my job alert emails (Gmail label job-alerts, last 4 days, read-only)
join the same way: their job links (LinkedIn, AllJobs, Drushim, boards), and tracking links opened
once to see where they lead. Without it, 07 reads no email.

Usage: python build_collect.py <output.json> [--max-new N] [--gmail-credential <n8n credential id>] [--gmail-days D]
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'common'))
from n8n_build import AIRTABLE, BROWSER_UA, RELEVANT_FIELDS, RETRY, USER, Workflow, records_url  # noqa: E402

OUT = sys.argv[1]
MAX_NEW = int(sys.argv[sys.argv.index('--max-new') + 1]) if '--max-new' in sys.argv else 15
GMAIL = sys.argv[sys.argv.index('--gmail-credential') + 1] if '--gmail-credential' in sys.argv else ''
# 4 days covers the gap between runs (Sunday -> Wednesday -> Sunday); a first sweep can read further back
GMAIL_DAYS = int(sys.argv[sys.argv.index('--gmail-days') + 1]) if '--gmail-days' in sys.argv else 4
GMAIL_QUERY = f'label:job-alerts newer_than:{GMAIL_DAYS}d'
BOARDS = ('flow_a/boards.js',)
POSTING = ('tailor/posting_tools.js',)

# Job sites found on 2026-12-08: Getro boards of Israeli VC funds, read through their page data
DEFAULT_SITES = [
    {'site_name': 'Viola (VC portfolio jobs)', 'site_type': 'Getro',
     'search_urls': ['https://careers.viola-group.com/jobs?q=student', 'https://careers.viola-group.com/jobs?q=intern']},
    {'site_name': 'TLV Partners (VC portfolio jobs)', 'site_type': 'Getro',
     'search_urls': ['https://jobs.tlv.partners/jobs?q=student', 'https://jobs.tlv.partners/jobs?q=intern']},
    {'site_name': 'Vertex Israel (VC portfolio jobs)', 'site_type': 'Getro',
     'search_urls': ['https://jobs.vertexventures.co.il/jobs?q=student', 'https://jobs.vertexventures.co.il/jobs?q=intern']},
    # Sites I sent on 2026-12-09, checked the same day. jobtime blocks automated reading (503) and
    # Indeed's terms forbid it: Indeed comes through its alert emails instead.
    {'site_name': 'ApplyTLV', 'site_type': 'JSON', 'added_by': 'Me', 'search_urls': ['https://applytlv.com/api/jobs'],
     'notes': "The site's own job data (all jobs, about 330); links go to the company boards"},
    {'site_name': 'StartupJobs', 'site_type': 'JSON', 'added_by': 'Me', 'search_urls': ['https://www.startupjobs.co.il/feed/jobs.json'],
     'notes': 'Public JSON Feed of the newest jobs (about 180)'},
    {'site_name': 'ShukShuk (Haifa)', 'site_type': 'Page', 'added_by': 'Me', 'search_urls': ['https://shukshuk.co.il/he/jobs?city=Haifa'],
     'notes': "Read from the page's ItemList; job pages carry JobPosting data"},
    {'site_name': 'WorkFinder (students)', 'site_type': 'Page', 'added_by': 'Me', 'search_urls': ['https://workfinder.co.il/jobs/students'],
     'notes': 'Student job links; job pages are drawn by JavaScript and read from their page data'},
]

w = Workflow('collectPosting07', '07 - collect postings', Path(__file__).parent)

# ---------- 1. Start: by hand, or Sunday and Wednesday at 12:00 (12:00 since 2026-12-09, when the computer is on)
w.node('Run by hand', 'n8n-nodes-base.manualTrigger', 1, 0, 0, {})
w.node('Twice a week', 'n8n-nodes-base.scheduleTrigger', 1.2, 0, 200, {
    'rule': {'interval': [{'field': 'cronExpression', 'expression': '0 12 * * 0,3'}]}})
w.settings(224, 0, [('max_new', MAX_NEW), ('max_check', 60), ('top_n', 5), ('default_sites', DEFAULT_SITES),
                    ('relevant_fields', RELEVANT_FIELDS), ('gmail', bool(GMAIL))])
profile = w.profile(448, 0)

# ---------- 2. What to scan, and what was seen before
X = 2016
w.http('Get companies', X, 0, records_url('Target Companies'), AIRTABLE,
       query={'filterByFormula': f"={{{{ {USER}.user_filter }}}}"})
w.http('Get sites', X + 224, 0, records_url('Job Sites'), AIRTABLE)
w.code('Plan site seeds', X + 448, -240, 'plan_site_seeds.js')
w.http('Write site seeds', X + 672, -240, '={{ $json.url }}', AIRTABLE, method='POST',
       body='={{ JSON.stringify($json.body) }}')
# Read again after the seeds are written (the seed branch runs first: it is drawn higher)
w.http('Get sites now', X + 448, 0, records_url('Job Sites'), AIRTABLE)
w.http('Get known postings', X + 672, 0, records_url('Job Postings'), AIRTABLE, airtable_pages=True,
       query={'filterByFormula': f"={{{{ {USER}.user_filter }}}}", 'fields[]': 'unique_key'})
w.code('Plan lists', X + 896, 0, 'plan_lists.js', BOARDS)

# ---------- 3. Every list -> new student roles -> their text
X = 3136
w.http('Fetch lists', X, 0, '={{ $json.url }}', full_text=True, timeout=20000, retry=False, batch=5,
       headers={'User-Agent': BROWSER_UA, 'Accept': 'application/json,text/html;q=0.9'}, onError='continueRegularOutput')
# Gmail: after the lists, my alert emails -> job links; hidden links are asked where they lead
G = 1120 if GMAIL else 0
if GMAIL:
    w.node('Get alerts', 'n8n-nodes-base.gmail', 2.2, X + 224, 0, {
        'resource': 'message', 'operation': 'getAll', 'returnAll': False, 'limit': 100, 'simple': False,
        'filters': {'q': GMAIL_QUERY, 'readStatus': 'both'}, 'options': {}},
        credentials={'gmailOAuth2': {'id': GMAIL, 'name': 'Gmail - skill-analyzer'}},
        executeOnce=True, alwaysOutputData=True, onError='continueRegularOutput', **RETRY)
    w.code('Read alerts', X + 448, 0, 'read_alerts.js', POSTING + ('flow_a/alerts.js',))
    w.code('Needs resolving', X + 672, 0, "// Continues when an email had hidden links\nreturn $input.first().json.none ? [] : $input.all();\n")
    w.code('Nothing to resolve', X + 672, 200, "// Continues (once) when there were no hidden links\nreturn $input.first().json.none ? [$input.first()] : [];\n")
    resolve = w.http('Resolve links', X + 896, 0, '={{ $json.url }}', full_text=True, timeout=15000, retry=False, batch=5,
                     headers={'User-Agent': BROWSER_UA}, onError='continueRegularOutput')
    resolve['parameters']['options']['redirect'] = {'redirect': {'followRedirects': False}}
w.code('Pick new jobs', X + G + 224, 0, 'pick_new_jobs.js', BOARDS + POSTING + ('score/location.js', 'flow_a/alerts.js'))
w.code('Has new', X + G + 448, 0, "// Continues when there are new student roles\nreturn $input.first().json.none ? [] : $input.all();\n")
w.code('Nothing new', X + G + 448, 400, "// Continues when nothing new was found\nreturn $input.first().json.none ? [$input.first()] : [];\n")
w.http('Fetch postings', X + G + 672, 0, '={{ $json.plan.fetch_url }}', full_text=True, timeout=30000, retry=False, batch=5,
       headers={'User-Agent': BROWSER_UA, 'Accept': 'text/html,application/json;q=0.9,*/*;q=0.8'},
       onError='continueRegularOutput')
w.code('Clean postings', X + G + 896, 0, 'clean_postings.js', BOARDS + POSTING)
w.code('Readable', X + G + 1120, 0, "// Continues with the postings whose text could be read\nreturn $input.all().filter((i) => i.json.ok);\n")
w.code('None readable', X + G + 1120, 400, "// Continues (once) when no posting could be read\nreturn $input.all().some((i) => i.json.ok) ? [] : [{ json: {} }];\n")

# ---------- 4. Score every one (05), save, tell me
X = 4480 + G
w.code('Build score requests', X, 0, 'build_score_requests.js')
w.node('Score posting', 'n8n-nodes-base.executeWorkflow', 1.2, X + 224, 0, {
    'source': 'database', 'workflowId': {'__rl': True, 'mode': 'id', 'value': 'scorePosting05AB'},
    'mode': 'each', 'options': {'waitForSubWorkflow': True}})
w.code('Plan postings', X + 448, 0, 'plan_postings.js')
w.http('Write postings', X + 672, 0, '={{ $json.url }}', AIRTABLE, method='POST', body='={{ JSON.stringify($json.body) }}')
w.code('Postings saved', X + 896, 0, "// One item, so each step below runs once\nreturn [{ json: {} }];\n")
w.code('Plan gap skills', X + 1120, -160, 'plan_gap_skills_many.js')
w.http('Write gap skills', X + 1344, -160, '={{ $json.url }}', AIRTABLE, method='POST', body='={{ JSON.stringify($json.body) }}')
w.http('Read skills again', X + 1120, 0, records_url('Skills'), AIRTABLE, airtable_pages=True,
       query={'filterByFormula': f"={{{{ {USER}.user_filter }}}}"})
w.code('Plan requirements', X + 1344, 0, 'plan_requirements_many.js')
w.http('Write requirements', X + 1568, 0, '={{ $json.url }}', AIRTABLE, method='POST', body='={{ JSON.stringify($json.body) }}')
w.code('Plan learned boards', X + 1120, 200, 'plan_learned_boards.js')
w.http('Write learned boards', X + 1344, 200, '={{ $json.url }}', AIRTABLE, method='POST', body='={{ JSON.stringify($json.body) }}')
w.code('Build suggestions', X + 1120, 400, 'build_suggestions.js')
w.telegram('Send suggestions', X + 1344, 400, '={{ $json.text }}')

w.note('## 07 · Collect postings\n'
       'By hand, and Sunday + Wednesday at 12:00.\n'
       'Job lists of active Target Companies and Job Sites → student and intern roles in Israel not seen before '
       '(max ' + str(MAX_NEW) + ') → their text (same reading as /tailor) → `05 - score posting` → Job Postings, '
       'Job Requirements, gap skills → Telegram: the best 5 with `/tailor_<id>`. Boards learned from job links join '
       'Target Companies. ' + (f'Gmail: job alert emails (`{GMAIL_QUERY}`, read-only) join the same way.'
                               if GMAIL else 'Gmail job alerts join once the Gmail credential exists.'), height=240)

w.link('Run by hand', 'Settings')
w.link('Twice a week', 'Settings')
w.chain('Settings', *profile, 'Get companies', 'Get sites')
w.link('Get sites', 'Plan site seeds', 'Get sites now')
w.chain('Plan site seeds', 'Write site seeds')
w.chain('Get sites now', 'Get known postings', 'Plan lists', 'Fetch lists')
if GMAIL:
    w.chain('Fetch lists', 'Get alerts', 'Read alerts')
    w.link('Read alerts', 'Needs resolving', 'Nothing to resolve')
    w.chain('Needs resolving', 'Resolve links', 'Pick new jobs')
    w.link('Nothing to resolve', 'Pick new jobs')
else:
    w.link('Fetch lists', 'Pick new jobs')
w.link('Pick new jobs', 'Has new', 'Nothing new')
w.chain('Has new', 'Fetch postings', 'Clean postings')
w.link('Clean postings', 'Readable', 'None readable')
w.chain('Readable', 'Build score requests', 'Score posting', 'Plan postings', 'Write postings', 'Postings saved')
w.link('Postings saved', 'Plan gap skills', 'Read skills again', 'Plan learned boards', 'Build suggestions')
w.chain('Plan gap skills', 'Write gap skills')
w.chain('Read skills again', 'Plan requirements', 'Write requirements')
w.chain('Plan learned boards', 'Write learned boards')
w.chain('Build suggestions', 'Send suggestions')
w.link('Nothing new', 'Plan learned boards', 'Build suggestions')
w.link('None readable', 'Plan learned boards', 'Build suggestions')
w.write(OUT)
