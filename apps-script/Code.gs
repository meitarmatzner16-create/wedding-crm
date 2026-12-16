/**
 * Receives leads from the CRM site and adds them as rows to the sheet "לקוחות".
 *
 * Setup (once, about 3 minutes):
 * 1. Open the Google Sheet "CRM לקוחות - צילום חתונות".
 * 2. Extensions > Apps Script. Delete what's there and paste this whole file. Save.
 * 3. Deploy > New deployment > type "Web app".
 *    Execute as: Me.  Who has access: Anyone.
 * 4. Approve the permissions, then copy the "Web app URL".
 * 5. In the CRM site, open "תבניות" and paste the URL under "טבלה בדרייב".
 *
 * Values are matched to columns by header name (row 1), so the column order in
 * the sheet doesn't matter. A header the site doesn't know stays empty.
 * If there is no "מזהה במערכת" column, one is added at the end; it lets the
 * site undo a row it just added.
 *
 * Images: the original image of the inquiry is saved to Drive, in a folder
 * "צילומי פניות" next to this sheet (created on first use). Its link goes to a
 * column named "קישור לתמונה" if there is one, otherwise to the end of "הערות".
 *
 * After changing this code: Deploy > Manage deployments > edit (pencil) >
 * Version: New version > Deploy. The URL stays the same.
 */
var SHEET_NAME = 'לקוחות';
var IMAGES_FOLDER = 'צילומי פניות';

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var body = JSON.parse(e.postData.contents);
    var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_NAME) || SpreadsheetApp.getActive().getSheets()[0];
    var headers = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(String);
    var idCol = findCol_(headers, 'מזהה במערכת');
    if (idCol < 0) {
      sh.getRange(1, headers.length + 1).setValue('מזהה במערכת');
      headers.push('מזהה במערכת');
      idCol = headers.length - 1;
    }

    if (body.action === 'delete' && body.id) {
      var ids = sh.getRange(2, idCol + 1, Math.max(1, sh.getLastRow() - 1), 1).getValues();
      for (var i = ids.length - 1; i >= 0; i--) {
        if (String(ids[i][0]) === String(body.id)) { sh.deleteRow(i + 2); break; }
      }
      return json_({ ok: true });
    }

    var links = saveImages_(body.images || [], body.row['שם הלקוח/ה'] || 'ליד');
    if (links.length) {
      var linkCol = findCol_(headers, 'קישור לתמונה');
      var text = links.join(' ');
      if (linkCol >= 0) body.row['קישור לתמונה'] = text;
      else body.row['הערות'] = [body.row['הערות'], 'תמונה: ' + text].filter(String).join(' · ');
    }

    var row = headers.map(function (h) {
      for (var k in body.row) if (same_(h, k)) return body.row[k];
      return '';
    });
    sh.appendRow(row);
    return json_({ ok: true, images: links });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

/** Saves data-URL images to the folder next to the sheet; returns their links. */
function saveImages_(images, name) {
  if (!images.length) return [];
  var file = DriveApp.getFileById(SpreadsheetApp.getActive().getId());
  var parents = file.getParents();
  var parent = parents.hasNext() ? parents.next() : DriveApp.getRootFolder();
  var it = parent.getFoldersByName(IMAGES_FOLDER);
  var folder = it.hasNext() ? it.next() : parent.createFolder(IMAGES_FOLDER);
  var stamp = Utilities.formatDate(new Date(), 'Asia/Jerusalem', 'yyyy-MM-dd HH-mm');
  return images.map(function (d, i) {
    var m = String(d).match(/^data:(image\/[\w+.-]+);base64,(.+)$/);
    if (!m) return '';
    var ext = m[1].split('/')[1].replace('jpeg', 'jpg');
    var blob = Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], stamp + ' ' + name + (images.length > 1 ? ' ' + (i + 1) : '') + '.' + ext);
    return folder.createFile(blob).getUrl();
  }).filter(String);
}

function norm_(s) { return String(s).replace(/[\s\/\\\-_:.]/g, '').toLowerCase(); }
function same_(a, b) { var x = norm_(a), y = norm_(b); return x && y && (x === y || x.indexOf(y) === 0 || y.indexOf(x) === 0); }
function findCol_(headers, name) { for (var i = 0; i < headers.length; i++) if (same_(headers[i], name)) return i; return -1; }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
