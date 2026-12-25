/** هدايا العيد — شيت مستقل: بيقرا الحضور من الشيت القديم، وبيكتب التسليم هنا بس */

// ✏️ الصق هنا رابط شيت الحضور القديم
const ATT_URL = 'https://docs.google.com/spreadsheets/d/1gRQXNs_HTodlNOdUZbePjl2dA6KOF6G1VrIsNeHQfZo/edit';

const KEY = 'Mina_Bra3em'; // نفس المفتاح اللي في data.json
const PREFIX = 'حضور ';
const GIFTS = 'هدايا العيد';
const HDR = ['الكود', 'الاسم', 'الفصل', 'تم التسليم', 'سلّمها', 'وقت التسليم', 'ts'];

/** شغّلها مرة واحدة: بتجهّز التاب وبتتأكد إن شيت الحضور مفتوح */
function setup() {
  giftsSheet_();
  Logger.log('عدد الأطفال المقروءين من الحضور: ' +
    Object.values(readAttendance_()).reduce((n, t) => n + t.rows.length, 0));
}

function doGet(e) {
  if (!e || !e.parameter || e.parameter.key !== KEY) return out_({ ok: false, err: 'auth' });
  try {
    return out_({ ok: true, tabs: readAttendance_(), gifts: readGifts_(), cfg: {} });
  } catch (err) {
    return out_({ ok: false, err: String(err.message || err) });
  }
}

function doPost(e) {
  let b;
  try { b = JSON.parse(e.postData.contents); } catch (err) { return out_({ ok: false, err: 'bad' }); }
  if (!b || b.key !== KEY) return out_({ ok: false, err: 'auth' });
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);
    const sh = giftsSheet_();
    (b.ops || []).forEach(o => { if (o.t === 'gift' && o.id) giftSet_(sh, o); });
    return out_({ ok: true });
  } catch (err) {
    return out_({ ok: false, err: String(err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function readAttendance_() {
  const tabs = {};
  SpreadsheetApp.openByUrl(ATT_URL).getSheets().forEach(sh => {
    const n = sh.getName();
    if (n.indexOf(PREFIX) !== 0) return;
    const rows = sh.getDataRange().getDisplayValues().slice(1)
      .filter(r => r[0].trim())
      .map(r => r.map(v => v.trim()));
    tabs[n.slice(PREFIX.length).trim()] = { rows: rows };
  });
  return tabs;
}

function giftsSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(GIFTS);
  if (sh) return sh;
  sh = ss.insertSheet(GIFTS);
  sh.setRightToLeft(true);
  sh.getRange('A:G').setNumberFormat('@');
  sh.getRange(1, 1, 1, HDR.length).setValues([HDR]).setFontWeight('bold');
  sh.setFrozenRows(1);
  sh.setColumnWidth(2, 230);
  return sh;
}

function readGifts_() {
  const g = {};
  giftsSheet_().getDataRange().getValues().slice(1).forEach(r => {
    if (r[0]) g[String(r[0]).trim()] = { by: String(r[4]), ts: Number(r[6]) || 0 };
  });
  return g;
}

/** v = 1 تسجيل التسليم | v = 0 إلغاؤه */
function giftSet_(sh, o) {
  const id = String(o.id).trim();
  const ids = sh.getDataRange().getValues().map(r => String(r[0]).trim());
  const i = ids.indexOf(id, 1);
  if (!o.v) { if (i > 0) sh.deleteRow(i + 1); return; }
  const ts = Number(o.ts) || Date.now();
  const row = [id, o.name || '', o.cls || '', 'تم', o.by || '',
    Utilities.formatDate(new Date(ts), 'Africa/Cairo', 'yyyy-MM-dd HH:mm'), ts];
  sh.getRange(i > 0 ? i + 1 : sh.getLastRow() + 1, 1, 1, HDR.length)
    .setNumberFormat('@').setValues([row]);
}
