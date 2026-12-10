"""Generates the n8n workflow "06 - suggest companies".

Sonnet suggests Israeli tech companies that fit my profile and hire students, with guesses of their
names on public job boards; code checks every guess (Greenhouse, Lever, SmartRecruiters) and keeps
the companies whose board has jobs in Israel. They go to Target Companies, which 07 scans.
Comeet boards cannot be found by name: 07 learns them (and any board) from the job links it sees.

Usage: python build_suggest.py <output.json> [--how-many N]
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'common'))
from n8n_build import AIRTABLE, BROWSER_UA, S, USER, Workflow, records_url  # noqa: E402

OUT = sys.argv[1]
HOW_MANY = int(sys.argv[sys.argv.index('--how-many') + 1]) if '--how-many' in sys.argv else 60
BOARDS = ('flow_a/boards.js',)

w = Workflow('suggestCompany06', '06 - suggest companies', Path(__file__).parent)

# ---------- 1. Start: by hand, or on the 1st of every month at 12:00
w.node('Run by hand', 'n8n-nodes-base.manualTrigger', 1, 0, 0, {})
w.node('Every month', 'n8n-nodes-base.scheduleTrigger', 1.2, 0, 200, {
    'rule': {'interval': [{'field': 'months', 'triggerAtDayOfMonth': 1, 'triggerAtHour': 12}]}})
w.settings(224, 0, [('how_many', HOW_MANY)])
profile = w.profile(448, 0)

# ---------- 2. Sonnet suggests, code checks every board guess
w.http('Get companies', 2016, 0, records_url('Target Companies'), AIRTABLE,
       query={'filterByFormula': f"={{{{ {USER}.user_filter }}}}"})
w.code('Build suggest request', 2240, 0, 'build_suggest_request.js')
w.claude('Ask Sonnet: suggest', 2464, 0)
w.code('Plan probes', 2688, 0, 'plan_probes.js', BOARDS)
# A wrong guess answers 404: that is expected, so the node never fails and never retries
w.http('Probe boards', 2912, 0, '={{ $json.url }}', full_text=True, timeout=15000, retry=False, batch=10,
       headers={'User-Agent': BROWSER_UA, 'Accept': 'application/json,text/html;q=0.9'},
       onError='continueRegularOutput')
w.code('Pick boards', 3136, 0, 'pick_boards.js', BOARDS)

# ---------- 3. Save and tell me
w.code('Plan companies', 3360, -120, 'plan_companies.js')
w.http('Write companies', 3584, -120, '={{ $json.url }}', AIRTABLE, method='POST',
       body='={{ JSON.stringify($json.body) }}')
w.code('Build reply', 3360, 120, 'build_suggest_reply.js')
w.telegram('Send summary', 3584, 120, '={{ $json.text }}')

w.note('## 06 · Suggest companies\n'
       'By hand, and on the 1st of every month.\n'
       'My profile → Sonnet suggests Israeli tech companies that hire students, with guesses of their '
       'job-board names → code checks every guess (Greenhouse, Lever, SmartRecruiters) → companies with '
       'jobs in Israel go to Target Companies (active) → Telegram summary.\n'
       'A company I untick is never suggested again. Comeet boards are learned from job links by `07`.')

w.link('Run by hand', 'Settings')
w.link('Every month', 'Settings')
w.chain('Settings', *profile, 'Get companies', 'Build suggest request', 'Ask Sonnet: suggest', 'Plan probes',
        'Probe boards', 'Pick boards')
w.link('Pick boards', 'Plan companies', 'Build reply')
w.chain('Plan companies', 'Write companies')
w.chain('Build reply', 'Send summary')
w.write(OUT)
