/**
 * Paralox Hub: bills from one Google Drive folder → Expenses.
 * A separate Apps Script project from Code.gs (careers). It can only list, read and move files
 * inside FOLDER_ID; Paralox Hub calls it with a shared key. Nothing here is deployed
 * automatically: see EXPENSES_AI_SETUP.md.
 *
 * Script properties (Project Settings → Script properties):
 *   FOLDER_ID  the Drive folder where the team drops bills
 *   KEY        a long random string (at least 24 characters), also saved in Cloudflare as EXPENSE_DRIVE_KEY
 */
var TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
var MAX_BYTES = 10 * 1024 * 1024;

function doPost(e) {
  var props = PropertiesService.getScriptProperties();
  var body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return out({ ok: false, error: 'Bad request' }); }
  var key = props.getProperty('KEY') || '';
  if (!body || key.length < 24 || body.key !== key) return out({ ok: false, error: 'Not allowed' });
  var folder = DriveApp.getFolderById(props.getProperty('FOLDER_ID'));

  if (body.action === 'list') {
    var files = [], it = folder.getFiles();
    while (it.hasNext() && files.length < 100) {
      var f = it.next();
      if (TYPES.indexOf(f.getMimeType()) < 0 || f.isTrashed()) continue;
      files.push({ id: f.getId(), name: f.getName(), mimeType: f.getMimeType(), size: f.getSize() });
    }
    return out({ ok: true, files: files });
  }

  var file = inFolder(folder, body.id);
  if (!file) return out({ ok: false, error: 'Not found' });

  if (body.action === 'get') {
    if (file.getSize() > MAX_BYTES) return out({ ok: false, error: 'Too large' });
    return out({ ok: true, name: file.getName(), mimeType: file.getMimeType(), data: Utilities.base64Encode(file.getBlob().getBytes()) });
  }
  if (body.action === 'done') {
    var done = folder.getFoldersByName('Processed');
    file.moveTo(done.hasNext() ? done.next() : folder.createFolder('Processed'));
    return out({ ok: true });
  }
  return out({ ok: false, error: 'Unknown action' });
}

/** The file, only if it sits directly in the bills folder. */
function inFolder(folder, id) {
  if (!id || !/^[\w-]{10,200}$/.test(String(id))) return null;
  try {
    var file = DriveApp.getFileById(id), parents = file.getParents();
    while (parents.hasNext()) if (parents.next().getId() === folder.getId()) return file;
  } catch (err) { /* no access or no such file */ }
  return null;
}

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
