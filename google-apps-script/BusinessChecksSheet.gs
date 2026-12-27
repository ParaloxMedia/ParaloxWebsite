/**
 * Paralox Hub: AI Business Check results → one Google Sheet, one row per completed check.
 * Create the Sheet in the Business Checks Drive folder, then Extensions → Apps Script and paste
 * this file (and BusinessChecksSheet.appsscript.json as the manifest). The script is bound to that
 * Sheet and its only permission is spreadsheets.currentonly: it can edit that one Sheet and
 * nothing else in Drive. Nothing here is deployed automatically: see BUSINESS_CHECKS.md.
 *
 * Paralox Hub POSTs { secret, row } after each check. The row goes on the "All checks" tab and on
 * a tab named after the business, so one business's checks (questions, answers, reports) are
 * together before a consultation. A check that is reported again (the visitor reloads the page)
 * updates its own row instead of adding a new one. The reply carries the link to the business tab,
 * which Paralox Hub shows next to that business.
 *
 * Script property (Project Settings → Script properties):
 *   SECRET  a long random string (at least 24 characters), also saved in Cloudflare as BC_SHEET_SECRET
 */
var HEADERS = ['Check ID', 'Date', 'Business name', 'Location', 'Contact name', 'Phone', 'Email', 'Business type', 'Team', 'About the business', 'Score', 'Areas', 'Questions and answers', 'Report', 'Written by', 'Country'];
var FIELDS = ['id', 'date', 'businessName', 'location', 'contactName', 'phone', 'email', 'businessType', 'team', 'about', 'score', 'areas', 'answers', 'report', 'source', 'country'];
var ALL = 'All checks';

function doPost(e) {
  var out = { ok: false };
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var secret = PropertiesService.getScriptProperties().getProperty('SECRET') || '';
    if (secret.length < 24 || !same(String(body.secret || ''), secret)) return reply({ ok: false, error: 'not allowed' });
    var row = body.row || {};
    if (!/^[A-Za-z0-9]{16,40}$/.test(String(row.id || ''))) return reply({ ok: false, error: 'bad id' });
    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      var ss = SpreadsheetApp.getActiveSpreadsheet();
      var values = FIELDS.map(function (f) { return cell(row[f]); });
      put(tab(ss, ALL), row.id, values);
      var mine = tab(ss, tabName(row.businessName));
      put(mine, row.id, values);
      out = { ok: true, url: 'https://docs.google.com/spreadsheets/d/' + ss.getId() + '/edit#gid=' + mine.getSheetId() };
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    out = { ok: false, error: 'failed' };
  }
  return reply(out);
}

/** The tab with this name, made (with headers) the first time. */
function tab(ss, name) {
  var t = ss.getSheetByName(name);
  if (!t) {
    t = name === ALL && ss.getSheets().length === 1 && ss.getSheets()[0].getLastRow() === 0 ? ss.getSheets()[0].setName(ALL) : ss.insertSheet(name);
    t.appendRow(HEADERS); t.setFrozenRows(1); t.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
  }
  return t;
}

/** Update the check's row, or add it. */
function put(t, id, values) {
  var ids = t.getLastRow() > 1 ? t.getRange(2, 1, t.getLastRow() - 1, 1).getValues() : [];
  for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) { t.getRange(i + 2, 1, 1, values.length).setValues([values]); return; }
  t.appendRow(values);
}

/** A safe tab name for the business: no characters Sheets refuses, never the "All checks" tab. */
function tabName(name) {
  var n = String(name || '').replace(/[\[\]\*\?\/\\:']/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
  if (!n) return 'Unnamed business';
  return n.toLowerCase() === ALL.toLowerCase() ? n + ' (business)' : n;
}

/** Text only, never a formula: a value starting with = + - @ is kept as plain text. */
function cell(v) {
  if (typeof v === 'number') return v;
  var s = String(v == null ? '' : v).slice(0, 45000);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function same(a, b) {
  if (a.length !== b.length) return false;
  var d = 0;
  for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function reply(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
