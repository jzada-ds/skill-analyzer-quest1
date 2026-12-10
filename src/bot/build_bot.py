"""Generates the n8n workflow "03 - telegram bot": long polling + command router.

Usage: python build_bot.py <output.json>
"""
import json
import sys
import uuid
from pathlib import Path

HERE = Path(__file__).parent
OUT = Path(sys.argv[1])
WORKFLOW_ID = 'tgBot03PollRoute'
AIRTABLE = {'airtableTokenApi': {'id': 'ABBZJTm3KUdWB65B', 'name': 'Airtable - skill-analyzer'}}
TELEGRAM = {'telegramApi': {'id': 'JRUSc8S1S2c7RzW2', 'name': 'Telegram - skill-analyzer'}}
TOKEN = "$('Token as text').first().json.data"
RETRY = {'retryOnFail': True, 'maxTries': 3, 'waitBetweenTries': 2000}

nodes = []


def node(name, type_, version, x, y, parameters, **extra):
    n = {'parameters': parameters, 'type': type_, 'typeVersion': version, 'position': [x, y],
         'id': str(uuid.uuid5(uuid.NAMESPACE_URL, WORKFLOW_ID + name)), 'name': name}
    n.update(extra)
    nodes.append(n)


def code(name, x, js):
    node(name, 'n8n-nodes-base.code', 2, x, 0, {'jsCode': js})


def telegram_api(name, x, method, query, **extra):
    node(name, 'n8n-nodes-base.httpRequest', 4.5, x, 0, {
        'method': 'GET', 'url': f"=https://api.telegram.org/bot{{{{ {TOKEN} }}}}/{method}",
        'sendQuery': True, 'specifyQuery': 'keypair',
        'queryParameters': {'parameters': [{'name': k, 'value': v} for k, v in query.items()]},
        'options': {'timeout': 60000}}, **RETRY, **extra)


node('Every minute', 'n8n-nodes-base.scheduleTrigger', 1.2, 0, 0,
     {'rule': {'interval': [{'field': 'minutes', 'minutesInterval': 1}]}})
node('Run by hand', 'n8n-nodes-base.manualTrigger', 1, 0, 200, {})
node('Settings', 'n8n-nodes-base.set', 3.5, 224, 0, {'assignments': {'assignments': [
    {'id': str(uuid.uuid5(uuid.NAMESPACE_URL, 'bot-base_id')), 'name': 'base_id', 'value': 'YOUR_AIRTABLE_BASE_ID', 'type': 'string'},
    {'id': str(uuid.uuid5(uuid.NAMESPACE_URL, 'bot-user_id')), 'name': 'user_id', 'value': 'jonathan', 'type': 'string'},
    {'id': str(uuid.uuid5(uuid.NAMESPACE_URL, 'bot-started_at')), 'name': 'started_at', 'value': '={{ $now.toMillis() }}', 'type': 'number'},
]}, 'options': {}})
node('Read token file', 'n8n-nodes-base.readWriteFile', 1, 448, 0,
     {'fileSelector': '/home/node/.n8n-files/secrets/telegram_bot_token', 'options': {}})
node('Token as text', 'n8n-nodes-base.extractFromFile', 1, 672, 0, {'operation': 'text', 'options': {}})
code('Time left', 896, (HERE / 'time_left.js').read_text(encoding='utf-8'))
# Long polling: Telegram holds the request for the time left and answers as soon as a message arrives
telegram_api('Get updates', 1120, 'getUpdates', {'timeout': '={{ $json.timeout }}', 'allowed_updates': '["message"]'})
code('New updates', 1344, """// Stops the run here when no message arrived (the usual case).
// Otherwise: the offset that tells Telegram these updates were handled, and the messages.
const updates = $input.first().json.result || [];
if (!updates.length) return [];
return [{
  json: {
    offset: Math.max(...updates.map((u) => u.update_id)) + 1,
    messages: updates
      .filter((u) => u.message)
      .map((u) => ({ chat_id: u.message.chat.id, text: u.message.text || '' })),
  },
}];
""")
# Confirm first, then answer: a failure later never makes the same message run twice
# (a repeated /tailor would pay for Claude again)
telegram_api('Confirm updates', 1568, 'getUpdates', {'offset': '={{ $json.offset }}', 'timeout': '0'})
node('Get user', 'n8n-nodes-base.httpRequest', 4.5, 1792, 0, {
    'method': 'GET', 'url': "=https://api.airtable.com/v0/{{ $('Settings').first().json.base_id }}/Users",
    'authentication': 'predefinedCredentialType', 'nodeCredentialType': 'airtableTokenApi', 'options': {}},
    credentials=AIRTABLE, **RETRY)
code('Route', 2016, (HERE / 'route.js').read_text(encoding='utf-8'))
node('Send reply', 'n8n-nodes-base.telegram', 1.2, 2240, 0, {
    'resource': 'message', 'operation': 'sendMessage',
    'chatId': '={{ $json.chat_id }}', 'text': '={{ $json.reply }}',
    'additionalFields': {'appendAttribution': False}}, credentials=TELEGRAM, **RETRY)

# /tailor runs as its own execution of "04 - tailor" (about 2 minutes), so the bot keeps
# answering meanwhile. This branch sits above Send reply: branches run top to bottom, and
# the Send reply branch loops until the end of the run.
node('Tailor jobs', 'n8n-nodes-base.code', 2, 2240, -200, {'jsCode': """// The /tailor messages that came with a link or text
return $input.all()
  .filter((i) => i.json.command === 'tailor' && i.json.argument)
  .map((i) => ({ json: { chat_id: i.json.chat_id, posting: i.json.argument } }));
"""})
node('Start tailor', 'n8n-nodes-base.executeWorkflow', 1.2, 2464, -200, {
    'source': 'database',
    'workflowId': {'__rl': True, 'mode': 'id', 'value': 'tailor04FlowB001'},
    'mode': 'each',
    'options': {'waitForSubWorkflow': False}})
# /add <careers page or job site link> runs "09 - add company" the same way
node('Add jobs', 'n8n-nodes-base.code', 2, 2240, -400, {'jsCode': r"""// The /add messages that came with a link
return $input.all()
  .filter((i) => i.json.command === 'add' && /https?:\/\//.test(i.json.argument))
  .map((i) => ({ json: { chat_id: i.json.chat_id, link: i.json.argument } }));
"""})
node('Start add', 'n8n-nodes-base.executeWorkflow', 1.2, 2464, -400, {
    'source': 'database',
    'workflowId': {'__rl': True, 'mode': 'id', 'value': 'addCompany09Bot1'},
    'mode': 'each',
    'options': {'waitForSubWorkflow': False}})

node('Note', 'n8n-nodes-base.stickyNote', 1, -80, -620, {
    'content': '## 03 · Telegram bot (long polling)\n'
               'Every minute: ask Telegram for new messages → confirm them → answer only my chat ID → ask again, until 55 s.\n'
               'Successful runs are not saved (1,440 a day). Users is read only when a message arrives.\n'
               '`/tailor` starts `04 - tailor` and `/add` starts `09 - add company`, without waiting for them.\n'
               'A message that arrived and could not be handled → `90 - error alert`.',
    'height': 200, 'width': 2420, 'color': 7})

chain = ['Settings', 'Read token file', 'Token as text', 'Time left', 'Get updates', 'New updates',
         'Confirm updates', 'Get user', 'Route', 'Send reply']
connections = {a: {'main': [[{'node': b, 'type': 'main', 'index': 0}]]} for a, b in zip(chain, chain[1:])}
# The loop: after replying, poll again for the time left
connections['Send reply'] = {'main': [[{'node': 'Time left', 'type': 'main', 'index': 0}]]}
connections['Route'] = {'main': [[{'node': 'Add jobs', 'type': 'main', 'index': 0},
                                  {'node': 'Tailor jobs', 'type': 'main', 'index': 0},
                                  {'node': 'Send reply', 'type': 'main', 'index': 0}]]}
connections['Tailor jobs'] = {'main': [[{'node': 'Start tailor', 'type': 'main', 'index': 0}]]}
connections['Add jobs'] = {'main': [[{'node': 'Start add', 'type': 'main', 'index': 0}]]}
for trigger in ('Every minute', 'Run by hand'):
    connections[trigger] = {'main': [[{'node': 'Settings', 'type': 'main', 'index': 0}]]}

workflow = {
    'id': WORKFLOW_ID,
    'name': '03 - telegram bot',
    'nodes': nodes,
    'connections': connections,
    # A failed run is saved (and holds the token in "Token as text"); a successful one is not
    # 90 - error alert tells me when a message arrived and its handling failed (not about a dropped connection
    # while waiting: the next minute tries again)
    'settings': {'executionOrder': 'v1', 'saveDataSuccessExecution': 'none', 'saveDataErrorExecution': 'all',
                 'errorWorkflow': 'errAlert90Notify'},
    'active': False,
    'pinData': {},
    'tags': [],
}
OUT.write_text(json.dumps(workflow, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
print(f'wrote {OUT} ({len(nodes)} nodes)')
