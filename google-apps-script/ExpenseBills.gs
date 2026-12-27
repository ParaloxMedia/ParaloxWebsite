/**
 * Paralox Hub: bills from one Google Drive folder → Expenses. READ-ONLY.
 * A separate Apps Script project from Code.gs (careers). It only lists and reads files inside
 * FOLDER_ID and its month subfolders; Paralox Hub calls it with a shared key and keeps its own
 * copy of each bill. It never moves, renames, deletes, edits or creates anything in Drive, and
 * its manifest (ExpenseBills.appsscript.json) grants only the read-only Drive scope, so Google
 * refuses any write even if one were added by mistake. Nothing here is deployed automatically:
 * see EXPENSES_AI_SETUP.md.
 *
 * Folder layout it understands (one level of subfolders, usually one per month):
 *   Bills/                 ← FOLDER_ID
 *     bill.pdf             ← read
 *     2026-12 December/
 *       slip.jpg           ← read
 *       Processed/         ← ignored (bills handled by the earlier version of this script)
 *       Older/…            ← ignored (only one level deep)
 *     Processed/           ← ignored
 *
 * Actions (POST JSON with the key):
 *   list  { after }  → up to 100 bills in a fixed order (date created, then id), after the cursor
 *                      `after` ('' = from the start), plus `more` when another page follows.
 *   get   { id }     → the bill's bytes (base64), only for files listed above.
 *
 * Script properties (Project Settings → Script properties):
 *   FOLDER_ID  the Drive folder where the team drops bills
 *   KEY        a long random string (at least 24 characters), also saved in Cloudflare as EXPENSE_DRIVE_KEY
 */
var TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/heic-sequence', 'image/heif-sequence']; // HEIC/HEIF: iPhone photos
// Drive often labels an iPhone photo with a generic type (uploaded from Windows or the web): those
// are listed only when the name ends in .heic/.heif/.hif. Paralox Hub checks the bytes when it reads it.
var GENERIC = ['', 'application/octet-stream', 'binary/octet-stream', 'application/x-octet-stream'];
var HEIF_NAME = /\.(heic|heif|hif)$/i;
function listable(mimeType, name) {
  return TYPES.indexOf(mimeType) >= 0 || (GENERIC.indexOf(String(mimeType || '').toLowerCase()) >= 0 && HEIF_NAME.test(String(name || '')));
}
var MAX_BYTES = 10 * 1024 * 1024;
var MAX_LIST = 100;    // bills per page
var MAX_SCAN = 5000;   // bills in the folder; beyond this the script says so instead of skipping any
var PROCESSED = 'processed';
var CURSOR_RE = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z\|[\w-]{10,200}$/;

function doPost(e) {
  var props = PropertiesService.getScriptProperties();
  var body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return out({ ok: false, error: 'Bad request' }); }
  var key = props.getProperty('KEY') || '';
  if (!body || key.length < 24 || body.key !== key) return out({ ok: false, error: 'Not allowed' });
  var root = DriveApp.getFolderById(props.getProperty('FOLDER_ID'));

  if (body.action === 'list') {
    var after = String(body.after || '');
    if (after && !CURSOR_RE.test(after)) return out({ ok: false, error: 'Bad cursor' });
    var all = [];
    try {
      addFiles(root, '', all);
      var subs = monthFolders(root);
      for (var i = 0; i < subs.length; i++) addFiles(subs[i], subs[i].getName(), all);
    } catch (err) {
      if (err === TOO_MANY) return out({ ok: false, error: 'Too many files' });
      throw err;
    }
    all.sort(function (a, b) { return a.key < b.key ? -1 : a.key > b.key ? 1 : 0; });
    var rest = after ? all.filter(function (f) { return f.key > after; }) : all;
    return out({ ok: true, files: rest.slice(0, MAX_LIST), more: rest.length > MAX_LIST, total: all.length });
  }

  if (body.action === 'get') {
    var file = inBills(root, body.id);
    if (!file) return out({ ok: false, error: 'Not found' });
    if (file.getSize() > MAX_BYTES) return out({ ok: false, error: 'Too large' });
    return out({ ok: true, name: file.getName(), mimeType: file.getMimeType(), data: Utilities.base64Encode(file.getBlob().getBytes()) });
  }
  return out({ ok: false, error: 'Unknown action' });
}

var TOO_MANY = { tooMany: true };
var isProcessed = function (folder) { return String(folder.getName()).trim().toLowerCase() === PROCESSED; };

/** The direct subfolders of the bills folder, except Processed (and trashed ones). */
function monthFolders(root) {
  var list = [], it = root.getFolders();
  while (it.hasNext()) {
    var f = it.next();
    if (!isProcessed(f) && !(f.isTrashed && f.isTrashed())) list.push(f);
  }
  return list;
}

/** Bill files directly in `folder`, with a sort key that doesn't change while the file exists. */
function addFiles(folder, month, files) {
  var it = folder.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    if (!listable(f.getMimeType(), f.getName()) || f.isTrashed()) continue;
    if (files.length >= MAX_SCAN) throw TOO_MANY;
    var created = f.getDateCreated().toISOString();
    files.push({ id: f.getId(), name: f.getName(), mimeType: f.getMimeType(), size: f.getSize(), folder: month, created: created, key: created + '|' + f.getId() });
  }
}

/** The file, only if it sits in the bills folder or one of its month folders. */
function inBills(root, id) {
  if (!id || !/^[\w-]{10,200}$/.test(String(id))) return null;
  try {
    var allowed = {};
    allowed[root.getId()] = true;
    var subs = monthFolders(root);
    for (var i = 0; i < subs.length; i++) allowed[subs[i].getId()] = true;
    var file = DriveApp.getFileById(id), parents = file.getParents();
    if (file.isTrashed()) return null;
    while (parents.hasNext()) if (allowed[parents.next().getId()]) return file;
  } catch (err) { /* no access or no such file */ }
  return null;
}

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
