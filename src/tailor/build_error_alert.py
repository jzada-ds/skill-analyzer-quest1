"""Generates "90 - error alert": when a workflow that names it as its error workflow fails,
send me a Telegram message with the workflow, the node and the error.

Usage: python build_error_alert.py <output.json>
"""
import json
import sys
import uuid
from pathlib import Path

OUT = Path(sys.argv[1])
WORKFLOW_ID = 'errAlert90Notify'
AIRTABLE = {'airtableTokenApi': {'id': 'ABBZJTm3KUdWB65B', 'name': 'Airtable - skill-analyzer'}}
TELEGRAM = {'telegramApi': {'id': 'JRUSc8S1S2c7RzW2', 'name': 'Telegram - skill-analyzer'}}
RETRY = {'retryOnFail': True, 'maxTries': 3, 'waitBetweenTries': 2000}
nodes = []


def node(name, type_, version, x, y, parameters, **extra):
    n = {'parameters': parameters, 'type': type_, 'typeVersion': version, 'position': [x, y],
         'id': str(uuid.uuid5(uuid.NAMESPACE_URL, WORKFLOW_ID + name)), 'name': name}
    n.update(extra)
    nodes.append(n)


node('A workflow failed', 'n8n-nodes-base.errorTrigger', 1, 0, 0, {})
node('Settings', 'n8n-nodes-base.set', 3.5, 224, 0, {'assignments': {'assignments': [
    {'id': str(uuid.uuid5(uuid.NAMESPACE_URL, WORKFLOW_ID + k)), 'name': k, 'value': v, 'type': 'string'}
    for k, v in [('base_id', 'YOUR_AIRTABLE_BASE_ID'), ('user_id', 'jonathan')]]}, 'options': {}})
node('Get user', 'n8n-nodes-base.httpRequest', 4.5, 448, 0, {
    'method': 'GET', 'url': "=https://api.airtable.com/v0/{{ $('Settings').first().json.base_id }}/Users",
    'authentication': 'predefinedCredentialType', 'nodeCredentialType': 'airtableTokenApi', 'options': {}},
    credentials=AIRTABLE, **RETRY)
node('Build alert', 'n8n-nodes-base.code', 2, 672, 0, {'jsCode': """// The message: which workflow, which node, what went wrong
const { user_id } = $('Settings').first().json;
const row = ($input.first().json.records || []).find((r) => r.fields.user_id === user_id);
const chat = String(row?.fields.telegram_chat_id || '').trim();
if (!chat) throw new Error('No telegram_chat_id to send the alert to');
const e = $('A workflow failed').first().json;
const step = e.execution?.lastNodeExecuted || e.trigger?.error?.node?.name || 'unknown';

// The bot asks Telegram for messages every minute. A failure before a message arrived needs no alert: the
// next minute tries again, and Telegram keeps messages for 24 hours. After one arrived, I must know.
const AFTER_A_MESSAGE = ['Confirm updates', 'Get user', 'Route', 'Send reply', 'Tailor jobs', 'Start tailor', 'Add jobs', 'Start add'];
if (e.workflow?.id === 'tgBot03PollRoute' && !AFTER_A_MESSAGE.includes(step)) return [];

// An address in an error can hold the bot's token: never repeat it
const safe = (s) => String(s ?? '').replace(/\\d{6,}:[\\w-]{20,}/g, '<token>');
// Sent as HTML: Telegram's default Markdown would mangle "_" and "*" in error messages
const esc = (s) => safe(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const text = [
  `Something failed in "${esc(e.workflow?.name || 'a workflow')}".`,
  `Step: ${esc(step)}`,
  `Error: ${esc(safe(e.execution?.error?.message || e.trigger?.error?.message || 'unknown').slice(0, 1500))}`,
  '',
  ['tgBot03PollRoute', 'tailor04FlowB001', 'scorePosting05AB', 'addCompany09Bot1'].includes(e.workflow?.id)
    ? 'You can send the command again.'
    : 'Run it by hand in n8n, or wait for its next scheduled run.',
].join('\\n');
return [{ json: { chat_id: chat, text } }];
"""})
node('Send alert', 'n8n-nodes-base.telegram', 1.2, 896, 0, {
    'resource': 'message', 'chatId': '={{ $json.chat_id }}', 'text': '={{ $json.text }}',
    'additionalFields': {'appendAttribution': False, 'parse_mode': 'HTML'}}, credentials=TELEGRAM, **RETRY)
node('Note', 'n8n-nodes-base.stickyNote', 1, -80, -240, {
    'content': '## 90 · Error alert\n'
               'The error workflow of 02-11: a Telegram message with the workflow, the step and the error. '
               'The bot (03) alerts only after a message arrived. Anything that looks like a bot token is masked.',
    'height': 160, 'width': 1120, 'color': 7})

chain = ['A workflow failed', 'Settings', 'Get user', 'Build alert', 'Send alert']
connections = {a: {'main': [[{'node': b, 'type': 'main', 'index': 0}]]} for a, b in zip(chain, chain[1:])}
workflow = {'id': WORKFLOW_ID, 'name': '90 - error alert', 'nodes': nodes, 'connections': connections,
            'settings': {'executionOrder': 'v1'}, 'active': False, 'pinData': {}, 'tags': []}
OUT.write_text(json.dumps(workflow, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
print(f'wrote {OUT} ({len(nodes)} nodes)')
