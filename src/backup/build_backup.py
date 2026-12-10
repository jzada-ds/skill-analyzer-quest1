"""Generates the n8n workflow "11 - weekly backup": every Sunday, all the Airtable tables are saved as one
JSON file in a private Google Drive folder. The new file is read back and compared; only when it is complete
are the older backups moved to Drive's trash (kept there for 30 days). No Claude call, no cost.

Usage: python build_backup.py <output.json> [--cron "0 13 * * 0"] [--damage]
  --cron:   another schedule (tests)
  --damage: the upload is cut on purpose, so the run must stop and keep the old backups (tests)
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'common'))
from n8n_build import AIRTABLE, DRIVE, S, Workflow  # noqa: E402

if len(sys.argv) < 2:
    sys.exit(__doc__)
OUT = Path(sys.argv[1])
CRON = sys.argv[sys.argv.index('--cron') + 1] if '--cron' in sys.argv else '0 13 * * 0'
DAMAGE = '--damage' in sys.argv
FILES = 'https://www.googleapis.com/drive/v3/files'

w = Workflow('backup11Weekly01', '11 - weekly backup', Path(__file__).parent)

# ---------- 1. Start: every Sunday at 13:00 (after 02, 07 and 08), or by hand
w.node('Run by hand', 'n8n-nodes-base.manualTrigger', 1, 0, 0, {})
w.node('Every Sunday', 'n8n-nodes-base.scheduleTrigger', 1.2, 0, 200, {
    'rule': {'interval': [{'field': 'cronExpression', 'expression': CRON}]}})
w.settings(224, 0, [('folder_name', 'Skill Analyzer - backups'), ('file_prefix', 'skill-analyzer-backup '),
                    ('mark', 'skill-analyzer-backup')])

# ---------- 2. Every table, every row
w.http('Get tables', 448, 0, f"=https://api.airtable.com/v0/meta/bases/{{{{ {S}.base_id }}}}/tables", AIRTABLE)
w.code('List tables', 672, 0, 'list_tables.js')
rows = w.http('Get rows', 896, 0, f"=https://api.airtable.com/v0/{{{{ {S}.base_id }}}}/{{{{ $json.id }}}}", AIRTABLE,
              airtable_pages=True, executeOnce=False)
# One table at a time, about 4 requests a second: Airtable allows 5 a second per base
rows['parameters']['options']['batching'] = {'batch': {'batchSize': 1, 'batchInterval': 250}}
rows['parameters']['options']['pagination']['pagination']['requestInterval'] = 250
w.code('Build backup', 1120, 0, 'build_backup.js')

# ---------- 3. The file, in its Drive folder (made on the first run)
w.http('Find folder', 1344, 0, FILES, DRIVE, query={
    'q': f"=name = '{{{{ {S}.folder_name }}}}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false",
    'fields': 'files(id,name)'})
w.code('Folder exists', 1568, -120, """// Passes the folder on when it already exists
const found = ($input.first().json.files || [])[0];
return found ? [{ json: { id: found.id } }] : [];
""")
w.code('Folder missing', 1568, 120, """// Passes an item on only when the folder does not exist yet
return ($input.first().json.files || []).length ? [] : [{ json: {} }];
""")
w.http('Create folder', 1792, 120, FILES, DRIVE, method='POST',
       body=f"={{{{ JSON.stringify({{ name: {S}.folder_name, mimeType: 'application/vnd.google-apps.folder' }}) }}}}")
w.code('Build upload', 2016, 0, """// One multipart request: the file's details (with this workflow's mark) and its content
const { name, content } = $('Build backup').first().json;
const boundary = `backup-${Date.now()}`;
const folder = $json.id;
const meta = { name, mimeType: 'application/json', parents: [folder], appProperties: { made_by: $('Settings').first().json.mark } };
const body = [
  `--${boundary}`, 'Content-Type: application/json; charset=UTF-8', '', JSON.stringify(meta),
  `--${boundary}`, 'Content-Type: application/json; charset=UTF-8', '', CONTENT,
  `--${boundary}--`, '',
].join('\\r\\n');
return [{ json: { boundary, folder, body } }];
""".replace('CONTENT', 'content.slice(0, -100)' if DAMAGE else 'content'))
upload = w.http('Upload backup', 2240, 0, 'https://www.googleapis.com/upload/drive/v3/files', DRIVE, method='POST',
                query={'uploadType': 'multipart', 'fields': 'id,name'})
upload['parameters'].update({'sendBody': True, 'contentType': 'raw', 'body': '={{ $json.body }}',
                             'rawContentType': '=multipart/related; boundary={{ $json.boundary }}'})

# ---------- 4. Complete on Drive? Only then the older backups go to the trash
back = w.http('Read it back', 2464, 0, f'={FILES}/{{{{ $json.id }}}}', DRIVE, query={'alt': 'media'})
back['parameters']['options']['response'] = {'response': {'responseFormat': 'text'}}
w.code('Check backup', 2688, 0, 'check_backup.js')
w.http('List backups', 2912, 0, FILES, DRIVE, query={
    'q': "='{{ $('Build upload').first().json.folder }}' in parents and trashed = false "
         f"and appProperties has {{ key='made_by' and value='{{{{ {S}.mark }}}}' }}",
    'fields': 'files(id,name,createdTime,appProperties)', 'pageSize': '100'})
w.code('Old backups', 3136, 0, 'old_backups.js')
w.http('Move to trash', 3360, 0, f'={FILES}/{{{{ $json.id }}}}', DRIVE, method='PATCH',
       body='={{ JSON.stringify({ trashed: true }) }}')

w.note('## 11 · Weekly backup\n'
       'Every Sunday at 13:00: all Airtable tables → one JSON file in a private Drive folder → the file is read back and '
       'compared → only then the older backups go to Drive\'s trash (30 days).\n'
       'A table that was not read in full, or a file that is not complete → the run stops, the old backups stay, '
       'and `90 - error alert` tells me.', height=180, width=1400)

w.chain('Run by hand', 'Settings')
w.chain('Every Sunday', 'Settings')
w.chain('Settings', 'Get tables', 'List tables', 'Get rows', 'Build backup', 'Find folder')
w.link('Find folder', 'Folder exists', 'Folder missing')
w.chain('Folder exists', 'Build upload')
w.chain('Folder missing', 'Create folder', 'Build upload')
w.chain('Build upload', 'Upload backup', 'Read it back', 'Check backup', 'List backups', 'Old backups', 'Move to trash')
w.write(OUT)
