/**
 * Paralox Hub: bills from one Google Drive folder → Expenses.
 * A separate Apps Script project from Code.gs (careers). It can only list, read and move files
 * inside FOLDER_ID and its month subfolders; Paralox Hub calls it with a shared key. Nothing
 * here is deployed automatically: see EXPENSES_AI_SETUP.md.
 *
 * Folder layout it understands (one level of subfolders, usually one per month):
 *   Bills/                 ← FOLDER_ID
 *     bill.pdf             ← read; when done, moved to Bills/Processed/
 *     2026-12 December/
 *       slip.jpg           ← read; when done, moved to Bills/2026-12 December/Processed/
 *       Processed/         ← ignored (already handled)
 *       Older/…            ← ignored (only one level deep)
 *     Processed/           ← ignored
 *
 * Script properties (Project Settings → Script properties):
 *   FOLDER_ID  the Drive folder where the team drops bills
 *   KEY        a long random string (at least 24 characters), also saved in Cloudflare as EXPENSE_DRIVE_KEY
 */
var TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
var MAX_BYTES = 10 * 1024 * 1024;
var MAX_LIST = 100;
var PROCESSED = 'processed';

function doPost(e) {
  var props = PropertiesService.getScriptProperties();
  var body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return out({ ok: false, error: 'Bad request' }); }
  var key = props.getProperty('KEY') || '';
  if (!body || key.length < 24 || body.key !== key) return out({ ok: false, error: 'Not allowed' });
  var root = DriveApp.getFolderById(props.getProperty('FOLDER_ID'));

  if (body.action === 'list') {
    var files = [];
    addFiles(root, '', files);
    var subs = monthFolders(root);
    for (var i = 0; i < subs.length && files.length < MAX_LIST; i++) addFiles(subs[i], subs[i].getName(), files);
    return out({ ok: true, files: files });
  }

  var found = inBills(root, body.id);
  if (!found) return out({ ok: false, error: 'Not found' });

  if (body.action === 'get') {
    if (found.file.getSize() > MAX_BYTES) return out({ ok: false, error: 'Too large' });
    return out({ ok: true, name: found.file.getName(), mimeType: found.file.getMimeType(), data: Utilities.base64Encode(found.file.getBlob().getBytes()) });
  }
  if (body.action === 'done') {
    // Processed sits inside the folder the bill came from, so months stay apart.
    var done = found.parent.getFoldersByName('Processed');
    found.file.moveTo(done.hasNext() ? done.next() : found.parent.createFolder('Processed'));
    return out({ ok: true });
  }
  return out({ ok: false, error: 'Unknown action' });
}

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

/** Bill files directly in `folder`, up to MAX_LIST in total. */
function addFiles(folder, month, files) {
  var it = folder.getFiles();
  while (it.hasNext() && files.length < MAX_LIST) {
    var f = it.next();
    if (TYPES.indexOf(f.getMimeType()) < 0 || f.isTrashed()) continue;
    files.push({ id: f.getId(), name: f.getName(), mimeType: f.getMimeType(), size: f.getSize(), folder: month });
  }
}

/** { file, parent } only if the file sits in the bills folder or one of its month folders. */
function inBills(root, id) {
  if (!id || !/^[\w-]{10,200}$/.test(String(id))) return null;
  try {
    var allowed = {};
    allowed[root.getId()] = root;
    var subs = monthFolders(root);
    for (var i = 0; i < subs.length; i++) allowed[subs[i].getId()] = subs[i];
    var file = DriveApp.getFileById(id), parents = file.getParents();
    while (parents.hasNext()) {
      var p = parents.next();
      if (allowed[p.getId()]) return { file: file, parent: allowed[p.getId()] };
    }
  } catch (err) { /* no access or no such file */ }
  return null;
}

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
