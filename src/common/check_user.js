// My Users row: where the CV is, which chat gets the answer, and a filter for my rows
const { user_id } = $('Settings').first().json;
const row = ($input.first().json.records || []).find((r) => r.fields.user_id === user_id);
if (!row) throw new Error(`No Users row with user_id "${user_id}"`);
const doc = String(row.fields.cv_doc_id || '').match(/\/d\/([\w-]+)/);
const chat = String(row.fields.telegram_chat_id || '').trim();
if (!chat) throw new Error('telegram_chat_id is empty');
return [{ json: {
  record_id: row.id,
  cv_doc_id: doc ? doc[1] : String(row.fields.cv_doc_id).trim(),
  chat_id: chat,
  user_filter: `FIND(",${user_id},", "," & ARRAYJOIN({user}, ",") & ",")`,
} }];
