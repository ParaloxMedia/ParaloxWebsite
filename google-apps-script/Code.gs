/**
 * Paralox Media — Careers Application Handler
 * Google Apps Script Web App
 *
 * SETUP:
 *  1. script.google.com → New project → paste this file
 *  2. Deploy → New deployment → Web app
 *     Execute as: Me  |  Who has access: Anyone
 *  3. On first deploy Google will ask you to authorise Drive + Gmail — accept all.
 *  4. Copy the /exec URL → APPLY_ENDPOINT in src/data/careers.js (the /careers form posts there).
 *
 * TESTING WITHOUT THE FRONTEND:
 *  Run testPost() from the editor to verify Drive + email work before going live.
 *
 * CMS (paraloxmedia.com/admin → Applications):
 *  The admin portal lists the applications in DRIVE_FOLDER_ID and saves each one's
 *  status and notes (kept in the candidate folder's description). It calls this
 *  script with a shared password:
 *   1. Project Settings → Script properties → add ADMIN_KEY = <long random text>.
 *   2. Set the same value as APPS_SCRIPT_ADMIN_KEY in Cloudflare Pages (see CMS_SETUP.md).
 *  Without ADMIN_KEY the admin calls are refused; applications and emails work as before.
 *  After changing this file: Deploy → Manage deployments → Edit → Version: New version,
 *  so the /exec URL stays the same.
 */

// ─── CONFIG ──────────────────────────────────────────────────────────────────
var DRIVE_FOLDER_ID = '116K_37TrHv9ZRBdj6OHS5ELRDljw1kkE';
var ADMIN_EMAIL     = 'info@paraloxmedia.com';
var BRAND_NAME      = 'Paralox Media';

// ─── ENTRY POINTS ────────────────────────────────────────────────────────────

// Required: Apps Script calls doGet for any GET request (including redirect follow-through)
function doGet() {
  return ContentService
    .createTextOutput(JSON.stringify({ status: 'Paralox Careers API is live.' }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    // Parse body
    var raw  = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var data = JSON.parse(raw);

    // Calls from the CMS admin portal (never from the public careers form).
    if (data.action) return admin(data);

    Logger.log('Application received for: ' + data.fullName + ' — ' + data.position);

    // Validate required fields
    var required = ['fullName', 'email', 'phone', 'position', 'cv'];
    for (var i = 0; i < required.length; i++) {
      if (!data[required[i]]) {
        Logger.log('Validation failed — missing: ' + required[i]);
        return ok('Validation error: missing ' + required[i]);
      }
    }

    // Create candidate subfolder
    var today      = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
    var folderName = sanitise(data.fullName) + ' - ' + sanitise(data.position) + ' [' + today + ']';
    var parent     = DriveApp.getFolderById(DRIVE_FOLDER_ID);
    folderName     = uniqueName(parent, folderName);
    var folder     = parent.createFolder(folderName);
    Logger.log('Created folder: ' + folderName);

    // Build and save application summary as a plain text file
    var summary = buildSummaryText(data);
    var txtBlob = Utilities.newBlob(summary, 'text/plain', 'Application Summary — ' + sanitise(data.fullName) + '.txt');
    folder.createFile(txtBlob);
    // The same answers as data, for the CMS (files are not repeated here).
    var record = {};
    for (var k in data) if (k !== 'cv' && k !== 'workSamples' && k !== 'action') record[k] = data[k];
    folder.createFile(Utilities.newBlob(JSON.stringify(record, null, 2), 'application/json', APP_JSON));
    Logger.log('Summary file saved.');

    // Upload CV
    uploadBase64(folder, data.cv, data.cvType || 'application/pdf',
      'CV — ' + sanitise(data.fullName) + ext(data.cvName));
    Logger.log('CV uploaded.');

    // Upload work samples (optional)
    if (data.workSamples) {
      uploadBase64(folder, data.workSamples,
        data.workSamplesType || 'application/octet-stream',
        'Work Sample — ' + sanitise(data.fullName) + ext(data.workSamplesName));
      Logger.log('Work samples uploaded.');
    }

    // Emails (non-fatal — Drive upload is the critical part)
    try {
      emailApplicant(data);
      emailAdmin(data, folder.getUrl());
      Logger.log('Emails sent.');
    } catch (mailErr) {
      Logger.log('Email failed (non-fatal): ' + mailErr.message);
    }

    Logger.log('Application complete: ' + folderName);
    return ok('Application received.');

  } catch (err) {
    Logger.log('ERROR in doPost: ' + err.message + '\n' + err.stack);
    return ok('Server error: ' + err.message); // always return 200 so no-cors fetch doesn't throw
  }
}

// Always returns HTTP 200 with JSON — required because no-cors fetch can't read the body anyway
function ok(message) {
  return ContentService
    .createTextOutput(JSON.stringify({ success: true, message: message }))
    .setMimeType(ContentService.MimeType.JSON);
}

// ─── CMS ADMIN API ────────────────────────────────────────────────────────────
// POST { action: 'list' | 'update', key, ... } from the Cloudflare Pages Function
// /api/admin/applications. Answers { ok, ... } or { ok: false, error }.

var APP_JSON  = 'application.json';
var STATUSES  = ['new', 'shortlisted', 'interview', 'hired', 'rejected'];
var CACHE_TTL = 21600; // 6 h; an update clears its entry

function admin(req) {
  var key = PropertiesService.getScriptProperties().getProperty('ADMIN_KEY');
  if (!key || req.key !== key) return out({ ok: false, error: 'Not allowed' });
  try {
    if (req.action === 'list') return out({ ok: true, applications: listApplications() });
    if (req.action === 'update') return out({ ok: true, application: updateApplication(req) });
    if (req.action === 'delete') { deleteApplication(req); return out({ ok: true }); }
    return out({ ok: false, error: 'Unknown action' });
  } catch (err) {
    Logger.log('Admin error: ' + err.message + '\n' + err.stack);
    return out({ ok: false, error: err.message });
  }
}

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function listApplications() {
  var parent  = DriveApp.getFolderById(DRIVE_FOLDER_ID);
  var folders = [];
  var it = parent.searchFolders('trashed = false');
  while (it.hasNext()) folders.push(it.next());
  var cache  = CacheService.getScriptCache();
  var cached = cache.getAll(folders.map(function (f) { return 'app:' + f.getId(); }));
  var fresh  = {};
  var list = folders.map(function (f) {
    var hit = cached['app:' + f.getId()];
    if (hit) return JSON.parse(hit);
    var rec = readApplication(f);
    var str = JSON.stringify(rec);
    if (str.length < 90000) fresh['app:' + f.getId()] = str; // cache values max 100 KB
    return rec;
  });
  if (Object.keys(fresh).length) cache.putAll(fresh, CACHE_TTL);
  list.sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; });
  return list;
}

function updateApplication(req) {
  var folder = DriveApp.getFolderById(String(req.id || ''));
  if (!isCandidateFolder(folder)) throw new Error('Not found');
  var meta = readMeta(folder);
  if (req.status !== undefined) {
    if (STATUSES.indexOf(req.status) === -1) throw new Error('Unknown status');
    meta.status = req.status;
  }
  if (req.notes !== undefined) meta.notes = String(req.notes).slice(0, 20000);
  meta.updatedAt = new Date().toISOString();
  folder.setDescription(JSON.stringify(meta));
  CacheService.getScriptCache().remove('app:' + folder.getId());
  return readApplication(folder);
}

function deleteApplication(req) {
  var folder = DriveApp.getFolderById(String(req.id || ''));
  if (!isCandidateFolder(folder) || folder.isTrashed()) throw new Error('Not found');
  folder.setTrashed(true);
  CacheService.getScriptCache().remove('app:' + folder.getId());
}

function isCandidateFolder(folder) {
  var parents = folder.getParents();
  while (parents.hasNext()) if (parents.next().getId() === DRIVE_FOLDER_ID) return true;
  return false;
}

// Status and notes live in the folder description as JSON.
function readMeta(folder) {
  try { var m = JSON.parse(folder.getDescription() || '{}'); return m && typeof m === 'object' ? m : {}; } catch (e) { return {}; }
}

function readApplication(folder) {
  var data = null, summary = null, cv = null, sample = null;
  var files = folder.getFiles();
  while (files.hasNext()) {
    var f = files.next(), name = f.getName();
    if (name === APP_JSON) { try { data = JSON.parse(f.getBlob().getDataAsString()); } catch (e) {} }
    else if (/^Application Summary/.test(name)) summary = f;
    else if (/^CV/.test(name)) cv = { name: name, url: f.getUrl(), type: f.getMimeType() };
    else if (/^Work Sample/.test(name)) sample = { name: name, url: f.getUrl(), type: f.getMimeType() };
  }
  // Applications sent before application.json existed: read the summary text.
  if (!data && summary) data = parseSummary(summary.getBlob().getDataAsString());
  data = data || {};
  var meta = readMeta(folder);
  var created = data.submittedAt || folder.getDateCreated().toISOString();
  return {
    id: folder.getId(),
    source: 'drive',
    createdAt: created,
    updatedAt: meta.updatedAt || created,
    fullName: data.fullName || folder.getName().replace(/ - .*$/, ''),
    email: (data.email || '').toLowerCase(),
    phone: data.phone || '',
    position: data.position || '',
    status: STATUSES.indexOf(meta.status) === -1 ? 'new' : meta.status,
    notes: meta.notes || '',
    data: data,
    cv: cv,
    sample: sample,
    folderUrl: folder.getUrl()
  };
}

// Turns the text from buildSummaryText() back into the form's fields.
function parseSummary(text) {
  var LABELS = {
    'Full Name': 'fullName', 'Email': 'email', 'Phone / WhatsApp': 'phone', 'Current Location': 'location',
    'Preferred Work Setup': 'workSetup', 'Position Applied For': 'position', 'Years of Experience': 'experience',
    'Current Job Title': 'currentTitle', 'Start Date': 'startDate', 'Expected Salary': 'expectedSalary',
    'Employment Type': 'employmentType', 'Portfolio URL': 'portfolioLink', 'LinkedIn URL': 'linkedinUrl',
    'Found Via': 'source', 'Referred By': 'referral'
  };
  var QUESTIONS = {
    'Why join Paralox Media?': 'whyJoin', 'Why are you a good fit?': 'whyFit', 'Project most proud of': 'proudProject',
    'AI tools in workflow': 'aiTools', 'Comfortable with feedback/deadlines?': 'comfortableFeedback',
    'Own equipment & software?': 'ownEquipment', 'Additional information': 'additionalInfo'
  };
  var EMPTY = { '—': 1, 'Not provided': 1, 'N/A': 1 };
  var d = {}, lines = String(text).split(/\r?\n/), inQa = false, cur = null, buf = [];
  var flush = function () { if (cur) { var v = buf.join('\n').trim(); d[cur] = EMPTY[v] ? '' : v; } buf = []; };
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    var sub = line.match(/^Submitted:\s*(.+)$/);
    if (sub && !d.submittedAt) { d.submittedAt = sub[1].trim(); continue; }
    if (!inQa) {
      if (line.trim() === 'SCREENING QUESTIONS') { inQa = true; continue; }
      var m = line.match(/^([^:]{2,40}):\s*(.*)$/);
      if (m && LABELS[m[1].trim()]) { var v = m[2].trim(); d[LABELS[m[1].trim()]] = EMPTY[v] ? '' : v; }
      continue;
    }
    if (/^─{10,}/.test(line)) { if (cur) break; continue; } // the line under the heading, then the footer
    if (QUESTIONS[line.trim()]) { flush(); cur = QUESTIONS[line.trim()]; continue; }
    if (cur) buf.push(line);
  }
  flush();
  // "Yes — note" / "No" back to the form's values.
  if (d.comfortableFeedback) {
    var fb = d.comfortableFeedback.match(/^(Yes|No)(?:\s+—\s+([\s\S]*))?$/);
    if (fb) { d.comfortableFeedback = fb[1].toLowerCase(); if (fb[2]) d.feedbackNote = fb[2].trim(); }
  }
  if (d.ownEquipment === 'Yes' || d.ownEquipment === 'No') d.ownEquipment = d.ownEquipment.toLowerCase();
  if (d.submittedAt && isNaN(new Date(d.submittedAt).getTime())) delete d.submittedAt;
  return d;
}

// ─── APPLICATION SUMMARY TEXT ─────────────────────────────────────────────────

function buildSummaryText(d) {
  var lines = [];
  var line  = function(l, v) { lines.push((l + ':').padEnd(26) + (v || '—')); };
  var sep   = function(t)    { lines.push('\n' + t.toUpperCase() + '\n' + '─'.repeat(50)); };

  lines.push(BRAND_NAME + ' — Application Summary');
  lines.push('Submitted: ' + (d.submittedAt || new Date().toISOString()));
  lines.push('');

  sep('Candidate Information');
  line('Full Name',           d.fullName);
  line('Email',               d.email);
  line('Phone / WhatsApp',    d.phone);
  line('Current Location',    d.location);
  line('Preferred Work Setup',d.workSetup);

  sep('Position & Availability');
  line('Position Applied For', d.position);
  line('Years of Experience',  d.experience);
  line('Current Job Title',    d.currentTitle);
  line('Start Date',           d.startDate);
  line('Expected Salary',      d.expectedSalary);
  line('Employment Type',      d.employmentType);

  sep('Portfolio & Links');
  line('Portfolio URL', d.portfolioLink || 'Not provided');
  line('LinkedIn URL',  d.linkedinUrl   || 'Not provided');

  sep('Vacancy Source');
  line('Found Via',   d.source);
  line('Referred By', d.referral || 'N/A');

  sep('Screening Questions');

  var qa = [
    ['Why join Paralox Media?',              d.whyJoin],
    ['Why are you a good fit?',              d.whyFit],
    ['Project most proud of',               d.proudProject],
    ['AI tools in workflow',                d.aiTools],
    ['Comfortable with feedback/deadlines?',
      (d.comfortableFeedback === 'yes' ? 'Yes' : 'No') +
      (d.feedbackNote ? ' — ' + d.feedbackNote : '')],
    ['Own equipment & software?',           d.ownEquipment === 'yes' ? 'Yes' : 'No'],
    ['Additional information',              d.additionalInfo || '—'],
  ];

  qa.forEach(function(pair) {
    lines.push('\n' + pair[0]);
    lines.push(pair[1] || '—');
  });

  lines.push('\n' + '─'.repeat(50));
  lines.push(BRAND_NAME + ' Private Limited  ·  Confidential');
  lines.push(new Date().toUTCString());

  return lines.join('\n');
}

// ─── FILE UPLOAD ─────────────────────────────────────────────────────────────

function uploadBase64(folder, base64, mimeType, fileName) {
  var decoded = Utilities.base64Decode(base64);
  var blob    = Utilities.newBlob(decoded, mimeType, fileName);
  folder.createFile(blob);
}

// ─── EMAIL ───────────────────────────────────────────────────────────────────

function emailApplicant(d) {
  var subject = 'Application Received — ' + d.position + ' at ' + BRAND_NAME;
  var body =
    'Hi ' + d.fullName + ',\n\n' +
    'Thank you for applying for the ' + d.position + ' role at ' + BRAND_NAME + '.\n\n' +
    'We have received your application and our team will review it within 5 business days.\n' +
    'We will be in touch at ' + d.email + ' if you are shortlisted.\n\n' +
    'Best regards,\n' + BRAND_NAME + ' Careers Team\n' +
    'info@paraloxmedia.com';
  GmailApp.sendEmail(d.email, subject, body, { name: BRAND_NAME + ' Careers', replyTo: ADMIN_EMAIL });
}

function emailAdmin(d, folderUrl) {
  // Name and role first, plain text only (emoji in subjects can show as garbled characters).
  var subject = d.fullName + ' - ' + d.position + ' | New application';
  var body =
    'A new application was submitted.\n\n' +
    'Name     : ' + d.fullName  + '\n' +
    'Email    : ' + d.email     + '\n' +
    'Phone    : ' + d.phone     + '\n' +
    'Position : ' + d.position  + '\n' +
    'Location : ' + d.location  + '\n' +
    'Source   : ' + d.source    + '\n' +
    'Submitted: ' + (d.submittedAt || new Date().toISOString()) + '\n\n' +
    'Drive folder:\n' + folderUrl;
  GmailApp.sendEmail(ADMIN_EMAIL, subject, body, { name: BRAND_NAME + ' Careers Bot' });
}

// ─── HELPERS ─────────────────────────────────────────────────────────────────

function sanitise(str) {
  return (str || 'Unknown').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().slice(0, 80);
}

function ext(filename) {
  if (!filename) return '';
  var i = filename.lastIndexOf('.');
  return i !== -1 ? filename.slice(i) : '';
}

function uniqueName(parent, name) {
  var folders = parent.getFoldersByName(name);
  if (!folders.hasNext()) return name;
  var n = 2;
  while (true) {
    var candidate = name + ' (' + n + ')';
    if (!parent.getFoldersByName(candidate).hasNext()) return candidate;
    n++;
  }
}

// ─── TEST FUNCTION (run from editor to verify setup) ─────────────────────────

function testPost() {
  var fakeData = {
    fullName:        'Test Applicant',
    email:           ADMIN_EMAIL,
    phone:           '+94 75 000 0000',
    location:        'Colombo',
    workSetup:       'Remote',
    position:        'Video Editor',
    experience:      '2–3 years',
    currentTitle:    'Junior Editor',
    startDate:       '2025-01-01',
    expectedSalary:  'LKR 80,000',
    employmentType:  'Full-Time',
    portfolioLink:   'https://example.com',
    linkedinUrl:     '',
    source:          'LinkedIn',
    referral:        '',
    whyJoin:         'Test answer',
    whyFit:          'Test answer',
    proudProject:    'Test answer',
    aiTools:         'Test answer',
    comfortableFeedback: 'yes',
    feedbackNote:    '',
    ownEquipment:    'yes',
    additionalInfo:  '',
    // 1x1 white pixel PNG as base64 (minimal valid file for testing)
    cv:     'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    cvName: 'test-cv.png',
    cvType: 'image/png',
    submittedAt: new Date().toISOString(),
  };

  var result = doPost({ postData: { contents: JSON.stringify(fakeData) } });
  Logger.log('testPost result: ' + result.getContent());
}
