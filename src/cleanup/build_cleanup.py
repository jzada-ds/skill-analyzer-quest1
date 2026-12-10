"""Builds 10 - monthly cleanup: on the 1st of every month, old Job Requirements rows (and very old
Job Postings rows) are deleted so the Airtable base stays small. Postings with a tailored CV are kept.
No Claude call, no cost. See plan_cleanup.js for the rules.

Usage: python build_cleanup.py <output.json> [--dry-run] [--today YYYY-MM-DD]
  --dry-run: the report says what would be deleted, nothing is deleted (a test run by hand)
  --today:   count ages from this date instead of today (tests)
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'common'))
from n8n_build import AIRTABLE, USER, Workflow, records_url  # noqa: E402

if len(sys.argv) < 2:
    sys.exit(__doc__)
OUT = Path(sys.argv[1])
DRY_RUN = '--dry-run' in sys.argv
TODAY = sys.argv[sys.argv.index('--today') + 1] if '--today' in sys.argv else ''

w = Workflow('cleanup10Monthly', '10 - monthly cleanup', Path(__file__).parent)

# ---------- 1. Start: by hand, or on the 1st of every month at 13:00 (06 runs at 12:00)
w.node('Run by hand', 'n8n-nodes-base.manualTrigger', 1, 0, 0, {})
w.node('Every month', 'n8n-nodes-base.scheduleTrigger', 1.2, 0, 200, {
    'rule': {'interval': [{'field': 'months', 'triggerAtDayOfMonth': 1, 'triggerAtHour': 13}]}})
w.settings(224, 0, [('requirements_days', 60), ('posting_days', 180), ('max_rows', 3000),
                    ('dry_run', DRY_RUN)] + ([('today', TODAY)] if TODAY else []))
w.http('Get user', 448, 0, records_url('Users'), AIRTABLE)
w.code('Check user', 672, 0, 'common/check_user.js')

# ---------- 2. My postings (dates and links only) -> what to delete
w.http('Get postings', 896, 0, records_url('Job Postings'), AIRTABLE, airtable_pages=True, query={
    'filterByFormula': f"={{{{ {USER}.user_filter }}}}",
    'fields[0]': 'first_seen', 'fields[1]': 'analyzed_at', 'fields[2]': 'requirements', 'fields[3]': 'tailored_cvs'})
w.code('Plan cleanup', 1120, 0, 'plan_cleanup.js')

# ---------- 3. Delete (not in a dry run), then report
w.code('To delete', 1344, -100, "// Continues with the delete requests, unless this is a dry run\n"
       "return $input.all().filter((i) => i.json.url && !i.json.dry_run);\n")
delete = w.http('Delete', 1568, -100, '={{ $json.url }}', AIRTABLE, method='DELETE')
# One request at a time, about 3 a second: Airtable allows 5 a second per base
delete['parameters']['options']['batching'] = {'batch': {'batchSize': 1, 'batchInterval': 300}}
w.code('Deleted', 1792, -100, "// One item for the report\nreturn [{ json: { report: $('Plan cleanup').first().json.report } }];\n")
w.code('Nothing deleted', 1344, 100, "// Continues (once) in a dry run or when there was nothing to delete\n"
       "const items = $input.all();\n"
       "return items.some((i) => i.json.url && !i.json.dry_run) ? [] : [{ json: { report: items[0].json.report } }];\n")
w.telegram('Send report', 2016, 0, '={{ $json.report }}')

w.note('## 10 · Monthly cleanup\n'
       '1st of the month, 13:00. Postings first seen over 60 days ago lose their `Job Requirements` rows '
       '(08 reads only the last 30 days; the posting row stays, so it is never scored twice). Postings over '
       '180 days old are deleted with their requirements. Postings with a tailored CV are kept. '
       'Over 3,000 rows at once → stops without deleting. No Claude call.',
       height=180, width=1000)

w.chain('Run by hand', 'Settings')
w.chain('Every month', 'Settings')
w.chain('Settings', 'Get user', 'Check user', 'Get postings', 'Plan cleanup')
w.link('Plan cleanup', 'To delete', 'Nothing deleted')
w.chain('To delete', 'Delete', 'Deleted', 'Send report')
w.link('Nothing deleted', 'Send report')
w.write(OUT)
