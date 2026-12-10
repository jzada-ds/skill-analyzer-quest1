"""Generates the n8n workflow "08 - weekly report".

By hand, or Sunday 12:00 + 15 minutes (after 07's Sunday 12:00 run): Job Postings in my fields from the last
30 days (the last 7 count most) -> their skill requirements -> one Haiku call (fields of postings
saved without a field, names of the same skill grouped) -> market map in code (demand, rank, trend,
my status) -> Sonnet: 2-3 real gaps with topics and a mini-project, hidden strengths, one task ->
Sonnet with web search: real resources per gap -> Telegram report -> Airtable (Weekly Skill Demand
snapshot, learning plan on Skills, aliases, Weekly Reports).

Usage: python build_report.py <output.json> [--today YYYY-MM-DD]
--today pretends the run is on that date (tests).
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'common'))
from n8n_build import AIRTABLE, RELEVANT_FIELDS, USER, Workflow, records_url  # noqa: E402

OUT = sys.argv[1]
TODAY = sys.argv[sys.argv.index('--today') + 1] if '--today' in sys.argv else None

w = Workflow('weeklyReport08M5', '08 - weekly report', Path(__file__).parent)

# ---------- 1. Start: by hand, or Sunday 12:00, then 15 minutes so 07's Sunday run (also 12:00) is in
w.node('Run by hand', 'n8n-nodes-base.manualTrigger', 1, 0, 0, {})
w.node('Sunday 12:00', 'n8n-nodes-base.scheduleTrigger', 1.2, 0, 200, {
    'rule': {'interval': [{'field': 'cronExpression', 'expression': '0 12 * * 0'}]}})
w.node('After 07', 'n8n-nodes-base.wait', 1.1, 112, 400, {'resume': 'timeInterval', 'amount': 15, 'unit': 'minutes'})
w.settings(224, 0, [
    ('relevant_fields', RELEVANT_FIELDS),
    ('window_days', 30), ('recent_days', 7), ('older_weight', 0.3),
    ('map_size', 25), ('snapshot_size', 20), ('max_searches', 4),
    *([('today', TODAY)] if TODAY else []),
])
w.profile(448, 0)

# ---------- 2. The data: postings, their requirements, earlier snapshots
X = 2016
w.http('Get postings', X, 0, records_url('Job Postings'), AIRTABLE, airtable_pages=True, query={
    'filterByFormula': f"=AND({{{{ {USER}.user_filter }}}}, IS_AFTER({{first_seen}}, DATEADD(TODAY(), -32, 'days')))"})
w.http('Get requirements', X + 224, 0, records_url('Job Requirements'), AIRTABLE, airtable_pages=True,
       query={'filterByFormula': "={kind} != 'Other'"})
w.http('Get snapshots', X + 448, 0, records_url('Weekly Skill Demand'), AIRTABLE, airtable_pages=True,
       query={'filterByFormula': f"={{{{ {USER}.user_filter }}}}"})

# ---------- 3. Market map, gaps, resources
X = 2688
w.code('Plan market', X, 0, 'plan_market.js')
# A failed call does not stop the report: names stay ungrouped, untagged postings are left out
w.claude('Ask Haiku: names', X + 224, 0, sonnet=False, onError='continueRegularOutput')
w.code('Build market map', X + 448, 0, 'build_market_map.js')
w.claude('Ask Sonnet: gaps', X + 672, 0)
w.code('Check gaps', X + 896, 0, 'check_gaps.js')
# Without resources the report still goes out, and says so
w.claude('Ask Sonnet: resources', X + 1120, 0, onError='continueRegularOutput')
w.code('Read resources', X + 1344, 0, 'read_resources.js')

# ---------- 4. Report, then Airtable (branches run top to bottom: the message first)
X = 4256
w.code('Build report', X, 0, 'build_report.js')
w.telegram('Send report', X + 224, -120, '={{ $json.text }}')
w.code('Plan writes', X + 224, 120, 'plan_writes.js')
w.http('Write to Airtable', X + 448, 120, '={{ $json.url }}', AIRTABLE, method='={{ $json.method }}',
       body='={{ JSON.stringify($json.body) }}')
w.code('Plan cleanup', X + 224, 320, 'plan_cleanup.js')
w.http('Delete old rows', X + 448, 320, '={{ $json.url }}', AIRTABLE, method='DELETE')

w.note('## 08 · Weekly report\n'
       'Sunday 12:00 (+15 min, after 07), or by hand. Postings in my fields, last 30 days (last 7 count most) → '
       'skill requirements → Haiku: fields of old postings + names of the same skill → market map in code '
       '(demand, rank, trend, my status) → Sonnet: 2–3 gaps, hidden strengths, one task → Sonnet + web search: '
       'real resources → Telegram → Airtable: snapshot, learning plan, report.\nErrors go to `90 - error alert`.')

# ---------- connections
w.link('Run by hand', 'Settings')
w.chain('Sunday 12:00', 'After 07', 'Settings')
w.chain('Settings', 'Get user', 'Check user', 'Read CV', 'Parse CV', 'Get experience', 'Get skills', 'Build inventory',
        'Get postings', 'Get requirements', 'Get snapshots', 'Plan market', 'Ask Haiku: names', 'Build market map',
        'Ask Sonnet: gaps', 'Check gaps', 'Ask Sonnet: resources', 'Read resources', 'Build report')
w.link('Build report', 'Send report', 'Plan writes', 'Plan cleanup')
w.chain('Plan writes', 'Write to Airtable')
w.chain('Plan cleanup', 'Delete old rows')

w.write(OUT)
