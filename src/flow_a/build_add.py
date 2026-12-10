"""Builds 09 - add company: /add <careers page or job site link> from the bot (03) -> the company's job board,
found in the link or on its page -> Target Companies (or Job Sites: a page of job links with no board) -> Telegram.
No Claude call, no cost.

Usage: python build_add.py <output.json> [--link <careers page link>]   (--link: a test run by hand)
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'common'))
from n8n_build import AIRTABLE, BROWSER_UA, Workflow, records_url  # noqa: E402

OUT = Path(sys.argv[1])
TEST_LINK = sys.argv[sys.argv.index('--link') + 1] if '--link' in sys.argv else ''
BOARDS = ('tailor/posting_tools.js', 'flow_a/boards.js')

w = Workflow('addCompany09Bot1', '09 - add company', Path(__file__).parent)

# ---------- 1. Start: from the bot ({ chat_id, link }), or by hand with --link
trigger = w.node('Called by the bot', 'n8n-nodes-base.executeWorkflowTrigger', 1.1, 0, 0, {'inputSource': 'passthrough'})
if TEST_LINK:  # a terminal run starts at the first enabled trigger: make it "Run by hand"
    trigger['disabled'] = True
w.node('Run by hand', 'n8n-nodes-base.manualTrigger', 1, 0, 200, {})
w.code('Test input', 224, 200, f'return [{{ json: {{ link: {TEST_LINK!r} }} }}];\n')
w.code('Input', 448, 0, """// The link from the bot or from the test input
const link = String($input.first().json.link || '').match(/https?:\\/\\/\\S+/)?.[0]?.replace(/[).,]+$/, '');
if (!link) throw new Error('No link to add');
return [{ json: { link } }];
""")
w.settings(672, 0)
w.http('Get user', 896, 0, records_url('Users'), AIRTABLE)
w.code('Check user', 1120, 0, 'common/check_user.js')

# ---------- 2. The board: in the link, or on the page; then its public job list
w.http('Fetch page', 1344, 0, "={{ $('Input').first().json.link }}", full_text=True, timeout=20000, retry=False,
       headers={'User-Agent': BROWSER_UA}, onError='continueRegularOutput')
w.code('Find board', 1568, 0, 'find_board.js', BOARDS)
w.http('Read list', 1792, 0, '={{ $json.list_url }}', full_text=True, timeout=20000, retry=False,
       headers={'User-Agent': BROWSER_UA, 'Accept': 'application/json,text/html;q=0.9'}, onError='continueRegularOutput')
w.http('Get companies', 2016, 0, records_url('Target Companies'), AIRTABLE, airtable_pages=True)
w.http('Get sites', 2240, 0, records_url('Job Sites'), AIRTABLE, airtable_pages=True)

# ---------- 3. Write (when there is something new) and answer
w.code('Plan add', 2464, 0, 'plan_add.js', BOARDS)
w.code('To write', 2688, -100, 'return $input.all().filter((i) => i.json.url);\n')
w.http('Write', 2912, -100, '={{ $json.url }}', AIRTABLE, method='={{ $json.method }}', body='={{ JSON.stringify($json.body) }}')
w.code('Answer', 3136, -100, "return [{ json: { reply: $('Plan add').first().json.reply } }];\n")
w.code('Nothing to write', 2688, 100, 'return $input.all().filter((i) => !i.json.url);\n')
w.telegram('Send reply', 3360, 0, '={{ $json.reply }}')

w.note('## 09 · Add company (/add)\n'
       '`/add <careers page or job site link>` in the bot → the job board in the link or on the page (Greenhouse, Lever, '
       'SmartRecruiters, Comeet) → its public job list → Target Companies, read by `07` twice a week. '
       'No board but job links on the page (a job site) → Job Sites. No job links → nothing saved. Already there → nothing written. No Claude call.',
       height=160, width=1200)

w.link('Called by the bot', 'Input')
w.chain('Run by hand', 'Test input', 'Input')
w.chain('Input', 'Settings', 'Get user', 'Check user', 'Fetch page', 'Find board', 'Read list', 'Get companies',
        'Get sites', 'Plan add')
w.link('Plan add', 'To write', 'Nothing to write')
w.chain('To write', 'Write', 'Answer', 'Send reply')
w.link('Nothing to write', 'Send reply')
w.write(OUT)
