/**
 * Paralox Hub: one Google Drive folder per AI Business Check, like career Applications.
 * A standalone script (script.google.com → New project), separate from the Sheet script so that one
 * keeps its one-Sheet permission. Paste this file and BusinessChecksDrive.appsscript.json (manifest).
 * Nothing here is deployed automatically: see BUSINESS_CHECKS.md.
 *
 * Paralox Hub POSTs { secret, action: 'folder', check: { id, createdAt, businessName, location,
 * folderId?, version }, report: '<text>', data: { ... } } after each check, and again when someone
 * presses "Create Drive folder" / "Try again" in Hub. Safe to repeat:
 *  - The folder is found again by the check id in its description (a marker), or, if a try made the
 *    folder but stopped before writing the marker, by the "(id tag)" at the end of its name. A retry
 *    never makes a second folder.
 *  - The script only updates the files it made itself (their ids are in the marker), and only if
 *    nobody changed them since. A same-named file someone else added or edited is left alone: the
 *    new report goes into a new file next to it.
 *  - version is when the check was last saved. An older try that arrives late never replaces a
 *    newer report.
 * It only ever creates folders and files inside PARENT_ID and updates its own files: it never
 * deletes, trashes, moves, renames or shares anything.
 *
 * Script properties (Project Settings → Script properties):
 *   SECRET     a long random string (at least 24 characters), also saved in Cloudflare as BC_DRIVE_SECRET
 *   PARENT_ID  the id of the existing Business Checks Drive folder (from its link: …/folders/<id>)
 */
var FILES = { report: { name: 'Business Check report', ext: '.txt', type: 'text/plain' }, data: { name: 'check', ext: '.json', type: 'application/json' } };
var MARK = 'paralox-business-check';
var EDIT_SLACK_MS = 10000; // Drive's "last updated" can trail our own write by a moment

function doPost(e) {
  var out;
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var props = PropertiesService.getScriptProperties();
    var secret = props.getProperty('SECRET') || '';
    if (secret.length < 24 || !same(String(body.secret || ''), secret)) return reply({ ok: false, error: 'not allowed' });
    if (body.action !== 'folder') return reply({ ok: false, error: 'unknown action' });
    var check = body.check || {};
    if (!/^[A-Za-z0-9]{16,40}$/.test(String(check.id || ''))) return reply({ ok: false, error: 'bad id' });
    var parentId = props.getProperty('PARENT_ID') || '';
    var parent;
    try { parent = DriveApp.getFolderById(parentId); } catch (err) { parent = null; }
    if (!parent || parent.isTrashed()) return reply({ ok: false, error: 'parent folder not found' });
    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      var folder = findFolder(parent, check) || makeFolder(parent, check);
      var mark = readMark(folder);
      var version = String(check.version || '');
      if (mark.version && version && version < mark.version) {
        out = { ok: true, id: folder.getId(), name: folder.getName(), stale: true }; // a newer report is already there
      } else {
        mark.files = mark.files || {};
        mark.files.report = putFile(folder, FILES.report, String(body.report || '').slice(0, 200000), mark.files.report);
        mark.files.data = putFile(folder, FILES.data, JSON.stringify(body.data || {}, null, 2).slice(0, 500000), mark.files.data);
        if (version) mark.version = version;
        writeMark(folder, mark);
        out = { ok: true, id: folder.getId(), name: folder.getName() };
      }
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    out = { ok: false, error: 'failed' };
  }
  return reply(out);
}

/** The tag at the end of the folder name: enough of the id to find a folder whose marker is missing. */
function tagOf(id) { return '(' + String(id).slice(-8) + ')'; }

/**
 * This check's folder in the parent: the one Hub remembers, else the one marked with its id, else
 * one with its tag whose marker never got written (that try stopped part-way); that one is adopted.
 */
function findFolder(parent, check) {
  if (check.folderId) {
    try { var known = DriveApp.getFolderById(String(check.folderId)); if (inParent(known, parent) && readMark(known).checkId === check.id) return known; } catch (err) { /* gone or no access: look below */ }
  }
  var orphan = null, it = parent.getFolders();
  while (it.hasNext()) {
    var f = it.next();
    if (f.isTrashed()) continue;
    var m = readMark(f);
    if (m.checkId === check.id) return f;
    if (!orphan && !m.checkId && endsWith(f.getName(), ' ' + tagOf(check.id))) orphan = f;
  }
  if (orphan) writeMark(orphan, { app: MARK, checkId: check.id });
  return orphan;
}

function inParent(folder, parent) {
  if (folder.isTrashed()) return false;
  var ps = folder.getParents();
  while (ps.hasNext()) if (ps.next().getId() === parent.getId()) return true;
  return false;
}

/** The marker in the folder description: { app, checkId, version, files }, or {} if it isn't ours. */
function readMark(folder) {
  try { var m = JSON.parse(folder.getDescription() || '{}'); return m && m.app === MARK && typeof m.checkId === 'string' ? m : {}; } catch (err) { return {}; }
}
function writeMark(folder, mark) { mark.app = MARK; folder.setDescription(JSON.stringify(mark)); }

/** "Ocean Spice - Negombo [2026-12-27] (ab12cd34)": readable; the tag finds it again if needed. */
function makeFolder(parent, check) {
  var name = [clean(check.businessName) || 'Unnamed business', clean(check.location)].filter(String).join(' - ');
  var day = /^\d{4}-\d{2}-\d{2}/.test(String(check.createdAt || '')) ? String(check.createdAt).slice(0, 10) : '';
  var folder = parent.createFolder(name + (day ? ' [' + day + ']' : '') + ' ' + tagOf(check.id));
  writeMark(folder, { app: MARK, checkId: check.id });
  return folder;
}

/**
 * Write one of the script's own files and return { id, at } for the marker. Updates the file it made
 * last time if it is still in the folder and nobody changed it since; otherwise makes a new file, and
 * if the usual name is taken by someone else's file, a dated name, so nothing of theirs is replaced.
 */
function putFile(folder, spec, content, known) {
  if (known && known.id) {
    try {
      var f = DriveApp.getFileById(known.id);
      var untouched = known.at && f.getLastUpdated().getTime() <= Date.parse(known.at) + EDIT_SLACK_MS;
      if (!f.isTrashed() && inFolder(f, folder) && untouched) { f.setContent(content); return { id: f.getId(), at: new Date().toISOString() }; }
    } catch (err) { /* gone: make a new one */ }
  }
  var name = spec.name + spec.ext;
  if (folder.getFilesByName(name).hasNext()) name = spec.name + ' ' + Utilities.formatDate(new Date(), 'Asia/Colombo', 'yyyy-MM-dd HH-mm-ss') + spec.ext;
  var made = folder.createFile(name, content, spec.type);
  return { id: made.getId(), at: new Date().toISOString() };
}

function inFolder(file, folder) {
  var ps = file.getParents();
  while (ps.hasNext()) if (ps.next().getId() === folder.getId()) return true;
  return false;
}

function endsWith(s, end) { s = String(s); return s.length >= end.length && s.slice(-end.length) === end; }

function clean(v) { return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f\/\\:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80); }

function same(a, b) {
  if (a.length !== b.length) return false;
  var d = 0;
  for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function reply(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
