/**
 * 組內互評平台（後端）
 * 資料全部存在這份 Google 試算表。請勿手動修改各工作表的欄位順序。
 */
const SHEETS = {
  '學期': ['名稱'],
  '課程': ['代碼', '學期', '課程名稱', '班級', '開始', '截止', '理由門檻', '門檻規則', '驗證方式', '信箱網域', '評量項目'],
  '名單': ['課程代碼', '組別', '學號', '姓名', '信箱', '備用驗證碼'],
  '填答': ['課程代碼', '評分者學號', '狀態', '時間', '內容']
};
const OTP_SEC = 600, LOCK_SEC = 600, TOKEN_SEC = 21600, MAX_TRY = 5, MIN_REASON = 10;

/* ---------- 試算表選單 ---------- */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('互評平台')
    .addItem('1. 初始設定／更改教師密碼', 'menuPassword')
    .addItem('2. 設定／顯示教師後台網址', 'menuUrl').addToUi();
}
function menuPassword() {
  const ui = SpreadsheetApp.getUi(); // 從網頁呼叫時，這一行會直接失敗，因此外人無法改密碼
  const r = ui.prompt('設定教師密碼', '請輸入至少 8 個字的密碼，不要和其他帳號共用：', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const pw = r.getResponseText().trim();
  if (pw.length < 8) return ui.alert('密碼至少要 8 個字，請再執行一次。');
  Object.keys(SHEETS).forEach(sheet_);
  const salt = Utilities.getUuid(), p = PropertiesService.getScriptProperties();
  if (!p.getProperty('KEY')) p.setProperty('KEY', Utilities.getUuid());
  p.setProperties({ SS: SpreadsheetApp.getActiveSpreadsheet().getId(), SALT: salt, PW: hash_(pw, salt), EPOCH: Utilities.getUuid() });
  ui.alert('設定完成。接著請部署網頁應用程式。');
}
function menuUrl() {
  const ui = SpreadsheetApp.getUi(), now = baseUrl_();
  const r = ui.prompt('教師後台網址', (now ? '目前的後台網址：\n' + now + '?p=admin\n\n要更換時，' : '還沒有設定網址。') + '請貼上平台的 GitHub 網址（https://….github.io/…/）：', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK || !r.getResponseText().trim()) return;
  try { ui.alert('已儲存。教師後台網址：\n\n' + saveUrl_(r.getResponseText()) + '?p=admin'); } catch (e) { ui.alert(e.message); }
}
function saveUrl_(v) {
  const m = String(v || '').trim().match(/^https:\/\/(script\.google\.com\/[\w.\-\/]+\/exec|[\w\-]+\.github\.io\/[\w.\-\/]*)(?=$|[?#])/);
  if (!m) fail_('網址不正確。請貼上 https://….github.io/…/ 的平台網址，或結尾是 /exec 的 Google 網址。');
  PropertiesService.getScriptProperties().setProperty('URL', m[0]); return m[0];
}

/* ---------- 網頁入口 ---------- */
function doGet(e) {
  const q = (e && e.parameter) || {};
  const boot = { admin: q.p === 'admin', cid: /^[a-z0-9]{6,20}$/.test(q.c || '') ? q.c : '' };
  let page; // 網頁放在 GitHub Pages 時，不需要 Index 檔
  try { page = HtmlService.createHtmlOutputFromFile('Index').getContent(); } catch (e) { return HtmlService.createHtmlOutput('<p>組內互評平台的服務已啟用。請使用老師提供的平台網址。</p>').setTitle('組內互評平台'); }
  const html = page.replace('__BOOT__', function () { return JSON.stringify(boot); });
  return HtmlService.createHtmlOutput(html).setTitle('組內互評平台').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
// 給 GitHub Pages 上的網頁呼叫。身分只看內容裡的登入憑證，不使用 Google 登入狀態
function doPost(e) {
  const body = (e && e.postData && e.postData.contents) || '';
  return ContentService.createTextOutput(body.length > 200000 ? JSON.stringify({ ok: false, msg: '內容太長。' }) : api(body)).setMimeType(ContentService.MimeType.JSON);
}
function api(json) {
  try {
    const q = JSON.parse(json), f = Object.prototype.hasOwnProperty.call(API, q.fn) && API[q.fn];
    if (!f) fail_('無此功能');
    const a = q.a || {};
    if (q.fn.indexOf('t_') === 0 && q.fn !== 't_login') teacher_(q.token);
    return JSON.stringify({ ok: true, d: f(a, q.token) });
  } catch (err) {
    if (err && err.app) return JSON.stringify({ ok: false, msg: err.message, auth: !!err.auth, retry: !!err.busy });
    console.error(err && err.stack || err);
    return JSON.stringify({ ok: false, msg: '系統忙碌或發生錯誤，請稍後再試一次。', retry: true });
  }
}

/* ---------- 共用工具 ---------- */
function fail_(m, auth) { const e = new Error(m); e.app = true; e.auth = auth; throw e; }
function ss_() { const id = PropertiesService.getScriptProperties().getProperty('SS'); return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet(); }
function sheet_(n) {
  const ss = ss_(); let s = ss.getSheetByName(n);
  if (!s) { s = ss.insertSheet(n); s.getRange(1, 1, 1, SHEETS[n].length).setValues([SHEETS[n]]); s.setFrozenRows(1); }
  return s;
}
// 一律以文字存入，避免學號開頭的 0 消失，也避免內容被當成公式執行
function out_(r) { return r.map(function (x) { return "'" + String(x == null ? '' : x); }); }
function rows_(n) {
  const s = sheet_(n), l = s.getLastRow(); if (l < 2) return [];
  return s.getRange(2, 1, l - 1, SHEETS[n].length).getValues().map(function (r) { return r.map(function (x) { return String(x).replace(/^'/, ''); }); });
}
function append_(n, list) { if (!list.length) return; const s = sheet_(n); s.getRange(s.getLastRow() + 1, 1, list.length, SHEETS[n].length).setValues(list.map(out_)); }
function setRow_(n, i, r) { sheet_(n).getRange(i + 2, 1, 1, r.length).setValues([out_(r)]); }
function replace_(n, drop, add) { // 先寫入再清掉多餘列，中途失敗時不會整張清空
  const old = rows_(n), all = old.filter(function (r) { return !drop(r); }).concat(add || []), s = sheet_(n), w = SHEETS[n].length;
  if (all.length) s.getRange(2, 1, all.length, w).setValues(all.map(out_));
  if (old.length > all.length) s.getRange(2 + all.length, 1, old.length - all.length, w).clearContent();
}
function locked_(f, noFlush) { const l = LockService.getScriptLock(); if (!l.tryLock(20000)) { const e = new Error('目前使用人數較多，請稍後再按一次。'); e.app = e.busy = true; throw e; } try { const r = f(); if (!noFlush) SpreadsheetApp.flush(); return r; } finally { l.releaseLock(); } }
function hex_(b) { return b.map(function (x) { return ('0' + (x & 255).toString(16)).slice(-2); }).join(''); }
function sha_(s) { return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)); }
function hash_(pw, salt) { let h = salt + pw; for (let i = 0; i < 300; i++) h = sha_(salt + h); return h; }
function pin_() { return String(100000 + parseInt(sha_(Utilities.getUuid() + Utilities.getUuid()).slice(0, 12), 16) % 900000); }
function newId_() { return 'c' + Utilities.getUuid().replace(/-/g, '').slice(0, 11); }
function cache_() { return CacheService.getScriptCache(); }
function txt_(v, max) { return String(v == null ? '' : v).trim().slice(0, max); }
function time_(s) { return new Date(s + ':00+08:00').getTime(); }
function dt_(v) { if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v || '') || isNaN(time_(v))) fail_('請填寫正確的日期與時間。'); return v; }
function baseUrl_() {
  return PropertiesService.getScriptProperties().getProperty('URL') || ''; // 不用 getService().getUrl()，它可能回傳打不開的網址
}
function course_(r) { return { id: r[0], sem: r[1], name: r[2], cls: r[3], start: r[4], end: r[5], pass: +r[6], rule: r[7], verify: r[8], dom: r[9], items: JSON.parse(r[10]) }; }
function courseRow_(c) { return [c.id, c.sem, c.name, c.cls, c.start, c.end, c.pass, c.rule, c.verify, c.dom, JSON.stringify(c.items)]; }
function courses_() { return rows_('課程').filter(function (r) { return r[0]; }).map(course_); }
function getCourse_(cid) { const c = courses_().filter(function (x) { return x.id === cid; })[0]; if (!c) fail_('找不到這門課程，請確認網址或 QR Code。'); return c; }
function saveCourse_(c) { const i = rows_('課程').findIndex(function (r) { return r[0] === c.id; }); if (i < 0) fail_('找不到這門課程。'); setRow_('課程', i, courseRow_(c)); }
function person_(r) { const p = { g: r[1], id: r[2], name: r[3], code: r[5] }; if (r[4]) p.mail = r[4]; return p; }
function roster_(cid) { return rows_('名單').filter(function (r) { return r[0] === cid; }).map(person_); }
function mailOf_(c, p) { return p.mail || p.id.toLowerCase() + '@' + c.dom; }
function mask_(m) { return m.replace(/^(.{2}).*@/, '$1***@'); }
function state_(c, n) { const t = Date.now(); return !n ? '待貼名單' : t < time_(c.start) ? '尚未開始' : t > time_(c.end) ? '已截止' : '開放填答中'; }
function subRow_(cid, rid) { const all = rows_('填答'); for (let i = 0; i < all.length; i++) if (all[i][0] === cid && all[i][1] === rid) return { i: i, r: all[i] }; return null; }
function doneCount_(cid) { return rows_('填答').filter(function (r) { return r[0] === cid && r[2] === '已送出'; }).length; }
function sum_(a) { return a.reduce(function (x, y) { return x + y; }, 0); }
function low_(c, v) { return c.rule === 'item' ? v.some(function (x, i) { return x / c.items[i].max * 100 < c.pass; }) : sum_(v) < c.pass; }
function bump_(key, max, sec) { // 計次，超過上限回傳 true；須在鎖定中呼叫
  const k = cache_(), n = +(k.get(key) || 0) + 1; k.put(key, String(n), sec); return n > max;
}

/* ---------- 學生端 ---------- */
function find_(cid, id) { id = txt_(id, 40).toUpperCase(); return roster_(cid).filter(function (p) { return p.id.toUpperCase() === id; })[0]; }
function key_(cid, id) { return 'k' + sha_(PropertiesService.getScriptProperties().getProperty('KEY') + cid + '|' + id).slice(0, 12); } // 不把組員學號傳到學生手機
function open_(c, n) { const s = state_(c, n); if (s !== '開放填答中') fail_(s === '已截止' ? '填答已截止，如有問題請聯絡老師。' : '目前還沒開放填答。'); }
function pack_(c, all, me) {
  const old = subRow_(c.id, me.id), mates = all.filter(function (p) { return p.g === me.g && p.id !== me.id; }), sent = !!old && old.r[2] === '已送出';
  const o = { me: { name: me.name, g: me.g, k: key_(c.id, me.id) }, mail: mask_(mailOf_(c, me)), sent: sent, pass: c.pass, rule: c.rule, items: c.items, peers: mates.map(function (p) { return { id: key_(c.id, p.id), name: p.name }; }) };
  if (old && !sent) { // 老師退回重填時，帶回原本內容
    const d = JSON.parse(old.r[4]); o.draft = { at: +old.r[3], scores: {}, note: d.note, about: d.about ? key_(c.id, d.about) : '' };
    Object.keys(d.scores).forEach(function (id) { o.draft.scores[key_(c.id, id)] = d.scores[id]; });
  }
  return o;
}
function student_(token) {
  const v = /^[\w-]{20,80}$/.test(token || '') && cache_().get('st:' + token); if (!v) fail_('登入已逾時，請重新確認身分。', true);
  const t = JSON.parse(v), c = getCourse_(t.cid), all = roster_(c.id), me = all.filter(function (p) { return p.id === t.rid; })[0];
  if (!me) fail_('名單已更新，請重新確認身分。', true);
  return { c: c, all: all, me: me };
}
const API = {
  s_info: function (a) { const c = getCourse_(a.cid); return { id: c.id, name: c.name, cls: c.cls, start: c.start, end: c.end, verify: c.verify, state: state_(c, roster_(c.id).length) }; },
  s_send: function (a) {
    const c = getCourse_(a.cid), p = find_(c.id, a.id); open_(c, 1);
    if (c.verify !== 'mail') fail_('這門課使用老師發的驗證碼。');
    if (!p) fail_('這門課的名單裡沒有這個學號，請再確認一次。');
    const id = c.id + ':' + p.id, k = cache_(), to = mailOf_(c, p);
    const code = locked_(function () {
      if (k.get('lock:' + id)) fail_('輸入錯誤太多次，請 10 分鐘後再試，或請老師解除鎖定。');
      if (k.get('sent:' + id)) return null; // 60 秒內不重複寄
      if (MailApp.getRemainingDailyQuota() < 1) fail_('今天的寄信額度已用完，請向老師索取備用驗證碼。');
      if (bump_('mails:' + id, 5, 3600)) fail_('寄送次數太多，請一小時後再試，或向老師索取備用驗證碼。');
      const x = pin_(); k.put('otp:' + id, x, OTP_SEC); k.put('sent:' + id, '1', 60); return x;
    }, true);
    if (code) try {
      MailApp.sendEmail({ to: to, name: '組內互評平台', subject: '組內互評驗證碼 ' + code, body: p.name + ' 同學你好：\n\n你的「' + c.name + '」組內互評驗證碼是 ' + code + '\n\n10 分鐘內有效。請勿把驗證碼告訴別人。\n如果不是你本人操作，請忽略這封信，並告知老師。' });
    } catch (e) { console.error(e); k.removeAll(['otp:' + id, 'sent:' + id]); fail_('驗證信寄送失敗，請稍後再試，或向老師索取備用驗證碼。'); }
    return { mail: mask_(to), again: !code };
  },
  s_login: function (a) {
    const c = getCourse_(a.cid), all = roster_(c.id), p = find_(c.id, a.id), code = txt_(a.code, 10), k = cache_(); open_(c, all.length);
    if (!p) fail_('學號或驗證碼不符。');
    const id = c.id + ':' + p.id, wait = '輸入錯誤太多次，請 10 分鐘後再試，或請老師解除鎖定。';
    locked_(function () {
      if (k.get('lock:' + id)) fail_(wait);
      const otp = c.verify === 'mail' && !a.bk ? k.get('otp:' + id) : null;
      if (c.verify === 'mail' && !a.bk && !otp) fail_('驗證碼已過期，請重新寄送。');
      if (!/^\d{6}$/.test(code) || code !== (otp || p.code)) {
        if (bump_('try:' + id, MAX_TRY - 1, LOCK_SEC)) { k.put('lock:' + id, '1', LOCK_SEC); k.removeAll(['try:' + id, 'otp:' + id]); fail_(wait); }
        fail_('學號或驗證碼不符，還可以試 ' + (MAX_TRY - k.get('try:' + id)) + ' 次。');
      }
      if (otp) k.put('otp:' + id, otp, 90); // 保留 90 秒，網路中斷自動重試時仍可登入
      k.removeAll(['try:' + id, 'sent:' + id]);
    }, true);
    const token = Utilities.getUuid() + Utilities.getUuid(); k.put('st:' + token, JSON.stringify({ cid: c.id, rid: p.id }), TOKEN_SEC);
    const o = pack_(c, all, p); o.token = token; return o;
  },
  s_me: function (a, token) { const s = student_(token); open_(s.c, 1); if (s.c.id !== a.cid) fail_('請重新確認身分。', true); return pack_(s.c, s.all, s.me); },
  s_out: function (a, token) { if (/^[\w-]{20,80}$/.test(token || '')) cache_().remove('st:' + token); return 1; },
  s_submit: function (a, token) {
    // 檢查都在排隊之前完成，只有寫入需要排隊，全班同時送出時才不會塞住
    const s = student_(token), c = s.c, me = s.me; open_(c, 1);
    if (JSON.stringify(a.items) !== JSON.stringify(c.items.map(function (i) { return i.id + ':' + i.max; }))) fail_('老師剛更新了評量項目，請重新整理頁面再填一次。');
      const mates = s.all.filter(function (p) { return p.g === me.g && p.id !== me.id; }), scores = {}, by = {};
    if (!mates.length) fail_('你的組別目前沒有其他組員，請聯絡老師。');
      mates.forEach(function (p) {
        const k = key_(c.id, p.id), x = a.scores && a.scores[k]; by[k] = p.id;
        if (!x || !Array.isArray(x.v) || x.v.length !== c.items.length || !x.v.every(function (n, i) { return Number.isInteger(n) && n >= 0 && n <= c.items[i].max; })) fail_('「' + p.name + '」的評分不完整，請再檢查一次。');
        const low = low_(c, x.v), reason = low ? txt_(x.reason, 800) : '';
        if (low && reason.length < MIN_REASON) fail_('「' + p.name + '」的分數較低，請寫出至少 ' + MIN_REASON + ' 個字的理由。');
        scores[p.id] = { v: x.v, reason: reason };
      });
    const row = [c.id, me.id, '已送出', Date.now(), JSON.stringify({ scores: scores, note: txt_(a.note, 2000), about: Object.prototype.hasOwnProperty.call(by, a.about) ? by[a.about] : '' })];
    if (row[4].length > 49000) fail_('文字內容太長，請縮短後再送出。');
    const res = locked_(function () {
      const old = subRow_(c.id, me.id); if (old && old.r[2] === '已送出') return { dup: true };
      if (old) setRow_('填答', old.i, row); else append_('填答', [row]);
      return { c: c, me: me };
    });
    if (!res.dup) try {
      if (MailApp.getRemainingDailyQuota() > 0) MailApp.sendEmail({ to: mailOf_(res.c, res.me), name: '組內互評平台', subject: '已收到你的組內互評：' + res.c.name, body: res.me.name + ' 同學你好：\n\n老師已收到你在「' + res.c.name + '」的組內互評。\n\n如果你沒有填寫過，表示可能有人冒用你的身分，請立刻告訴老師。' });
    } catch (e) { console.error(e); }
    return 1;
  },

  /* ---------- 教師端 ---------- */
  t_login: function (a) {
    const p = PropertiesService.getScriptProperties(), pw = p.getProperty('PW'), k = cache_();
    if (!pw) fail_('還沒設定教師密碼。請到試算表上方選單「互評平台」完成初始設定。');
    const good = hash_(txt_(a.pw, 200), p.getProperty('SALT')) === pw;
    locked_(function () {
      if (+(k.get('ttry') || 0) >= 8) fail_('密碼錯誤太多次，請 10 分鐘後再試。');
      if (!good) { bump_('ttry', 99, LOCK_SEC); fail_('密碼不正確。'); }
      k.remove('ttry');
    });
    const token = Utilities.getUuid() + Utilities.getUuid(); k.put('tt:' + token, p.getProperty('EPOCH'), TOKEN_SEC); return token;
  },
  t_out: function (a, token) { cache_().remove('tt:' + token); return 1; },
  t_load: function () {
    const by = {}, done = {}; rows_('名單').forEach(function (r) { (by[r[0]] = by[r[0]] || []).push(person_(r)); });
    rows_('填答').forEach(function (r) { if (r[2] === '已送出') done[r[0]] = (done[r[0]] || 0) + 1; });
    const cs = courses_(); cs.forEach(function (c) { c.roster = by[c.id] || []; c.done = done[c.id] || 0; });
    return { sems: rows_('學期').map(function (r) { return r[0]; }).filter(String).sort(function (x, y) { const p = x.split('-'), q = y.split('-'); return (q[0] - p[0]) || (q[1] - p[1]) || (x < y ? 1 : -1); }), courses: cs, url: baseUrl_(), quota: MailApp.getRemainingDailyQuota() };
  },
  t_subs: function (a) {
    const o = {}, l = [], k = cache_(); rows_('填答').forEach(function (r) { if (r[0] === a.cid && r[2] === '已送出') { const d = JSON.parse(r[4]); d.at = +r[3]; o[r[1]] = d; } });
    const ids = roster_(a.cid).map(function (p) { return 'lock:' + a.cid + ':' + p.id; });
    if (ids.length) Object.keys(k.getAll(ids)).forEach(function (x) { l.push(x.split(':').slice(2).join(':')); });
    return { subs: o, locked: l };
  },
  t_semAdd: function (a) { return locked_(function () { const n = sem_(a.name); append_('學期', [[n]]); return n; }); },
  t_courseAdd: function (a) {
    return locked_(function () {
      const n = txt_(a.name, 60), cs = courses_(); if (!n) fail_('請輸入課程名稱。');
      if (!rows_('學期').some(function (r) { return r[0] === a.sem; })) fail_('請先新增學期。');
      const c = { id: newId_(), sem: a.sem, name: n, cls: txt_(a.cls, 60), start: dt_(a.start), end: dt_(a.end), pass: 60, rule: 'total', verify: 'mail', dom: cs.length ? cs[cs.length - 1].dom : (Session.getEffectiveUser().getEmail().split('@')[1] || ''), items: items_([['出席與準時', '準時參加討論，缺席會事先告知', 20], ['工作完成度', '如期完成分配的工作，品質良好', 30], ['溝通合作', '願意傾聽、協調，尊重組員意見', 25], ['主動與貢獻', '主動提出想法並協助解決問題', 25]].map(function (x) { return { name: x[0], desc: x[1], max: x[2] }; })) };
      append_('課程', [courseRow_(c)]); return c.id;
    });
  },
  t_copySem: function (a) {
    return locked_(function () {
      const src = courses_().filter(function (c) { return (a.ids || []).indexOf(c.id) >= 0; }); if (!src.length) fail_('請至少選一門課程。');
      dt_(a.start); dt_(a.end); if (a.start >= a.end) fail_('截止時間必須晚於開始時間。');
      const n = sem_(a.name); append_('學期', [[n]]);
      append_('課程', src.map(function (c) { c.id = newId_(); c.sem = n; c.start = a.start; c.end = a.end; return courseRow_(c); })); return n;
    });
  },
  t_set: function (a) {
    return locked_(function () {
      const c = getCourse_(a.cid), k = a.k; let v = txt_(a.v, 100);
      if (k === 'name') { if (!v) fail_('課程名稱不能空白。'); } else if (k === 'cls') { }
      else if (k === 'start' || k === 'end') dt_(v);
      else if (k === 'pass') { v = +v; if (!Number.isInteger(v) || v < 1 || v > 100) fail_('請輸入 1 到 100 的整數。'); }
      else if (k === 'rule') { if (v !== 'total' && v !== 'item') fail_('設定值不正確。'); }
      else if (k === 'verify') { if (v !== 'mail' && v !== 'code') fail_('設定值不正確。'); }
      else if (k === 'dom') { v = v.replace(/^@/, '').toLowerCase(); if (!/^[\w-]+(\.[\w-]+)+$/.test(v)) fail_('請填 @ 後面的部分，例如 student.example.edu'); }
      else fail_('設定值不正確。');
      c[k] = v; if (c.start >= c.end) fail_('截止時間必須晚於開始時間。'); saveCourse_(c); return v;
    });
  },
  t_items: function (a) { return locked_(function () { const c = getCourse_(a.cid); if (rows_('填答').some(function (r) { return r[0] === c.id; })) fail_('已有學生填答，項目不能再修改。'); c.items = items_(a.items); saveCourse_(c); return c.items; }); },
  t_roster: function (a) {
    return locked_(function () {
      const c = getCourse_(a.cid), seen = {}, n = {}, old = {};
      if (rows_('填答').some(function (r) { return r[0] === c.id; }) && !a.clear) fail_('這門課已有學生填答，請重新整理後再操作。');
      roster_(c.id).forEach(function (p) { old[p.id] = p.code; });
      const list = (a.list || []).map(function (p) {
        const g = txt_(p.g, 40), id = txt_(p.id, 40), nm = txt_(p.name, 40), m = txt_(p.mail, 100), u = id.toUpperCase();
        if (!g || !nm || !/^[\w.\-]+$/.test(id)) fail_('名單有不完整的資料，或學號含有特殊符號：' + id); if (seen[u]) fail_('學號 ' + id + ' 重複。'); seen[u] = 1; n[g] = (n[g] || 0) + 1;
        if (m && !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(m)) fail_('信箱格式不正確：' + m);
        return [c.id, g, id, nm, m, old[id] || pin_()];
      });
      if (!list.length) fail_('名單是空的。'); Object.keys(n).forEach(function (g) { if (n[g] < 2) fail_(g + ' 只有 1 人，無法互評。'); });
      if (a.clear) replace_('填答', function (r) { return r[0] === c.id; });
      replace_('名單', function (r) { return r[0] === c.id; }, list); return roster_(c.id);
    });
  },
  // 單獨新增（id 空白）、修改或刪除（p 空白）一位學生，並同步整理已送出的評分
  t_person: function (a) {
    return locked_(function () {
      const c = getCourse_(a.cid), all = rows_('名單'), i = a.id ? all.findIndex(function (r) { return r[0] === c.id && r[2] === a.id; }) : -1, del = !a.p;
      if (a.id ? i < 0 : del) fail_('找不到這位學生，請按「更新資料」後再試。');
      const was = i < 0 ? null : all[i].slice(), g = {}; let now = null, redo = 0, gone = false;
      if (!del) {
        const p = a.p, gr = txt_(p.g, 40).replace(/^0*(\d+)$/, '第$1組'), id = txt_(p.id, 40), nm = txt_(p.name, 40), m = txt_(p.mail, 100);
        if (!gr || !id || !nm) fail_('組別、學號、姓名都要填寫。'); if (!/^[\w.\-]+$/.test(id)) fail_('學號只能用英文、數字和 . - _');
        if (m && !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(m)) fail_('信箱格式不正確。');
        if (all.some(function (r, j) { return j !== i && r[0] === c.id && r[2].toUpperCase() === id.toUpperCase(); })) fail_('學號 ' + id + ' 已經在名單裡。');
        now = [c.id, gr, id, nm, m, was ? was[5] : pin_()];
      }
      const moved = !was || del || was[1] !== now[1], newId = was && now && was[2] !== now[2];
      all.forEach(function (r) { if (r[0] === c.id) g[r[2]] = r[1]; });
      if (was && (moved || newId) || !was) rows_('填答').forEach(function (r, j) {
        if (r[0] !== c.id) return;
        const d = JSON.parse(r[4]); let ch = false;
        if (was && r[1] === was[2]) {
          if (del) { gone = true; return; }
          if (newId) { r[1] = now[2]; ch = true; } if (moved && r[2] === '已送出') { r[2] = '退回'; redo++; ch = true; }
        } else {
          if (was && d.scores[was[2]]) { if (!moved) d.scores[now[2]] = d.scores[was[2]]; delete d.scores[was[2]]; ch = true; }
          if (newId && d.about === was[2]) { d.about = now[2]; ch = true; }
          if (!del && moved && g[r[1]] === now[1] && r[2] === '已送出') { r[2] = '退回'; redo++; ch = true; }
        }
        if (ch) { r[4] = JSON.stringify(d); setRow_('填答', j, r); }
      });
      if (gone) replace_('填答', function (r) { return r[0] === c.id && r[1] === was[2]; });
      if (del) replace_('名單', function (r) { return r[0] === c.id && r[2] === was[2]; }); else if (was) setRow_('名單', i, now); else append_('名單', [now]);
      return { roster: roster_(c.id), redo: redo };
    });
  },
  t_code: function (a) { return locked_(function () { const all = rows_('名單'); let hit = 0; all.forEach(function (r, i) { if (r[0] === a.cid && (a.all || r[2] === a.id)) { r[5] = pin_(); hit++; if (!a.all) setRow_('名單', i, r); } }); if (!hit) fail_('找不到這位學生。'); if (a.all) replace_('名單', function () { return true; }, all); return roster_(a.cid); }); },
  t_unlock: function (a) { const id = a.cid + ':' + a.id; cache_().removeAll(['lock:' + id, 'try:' + id, 'mails:' + id, 'sent:' + id]); return 1; },
  t_back: function (a) { return locked_(function () { const x = subRow_(a.cid, a.id); if (!x) fail_('找不到這份填答。'); x.r[2] = '退回'; setRow_('填答', x.i, x.r); return 1; }); },
  t_del: function (a) { return locked_(function () { getCourse_(a.cid); const f = function (r) { return r[0] === a.cid; }; replace_('填答', f); replace_('名單', f); replace_('課程', f); return 1; }); },
  t_url: function (a) { return saveUrl_(a.url); },
  t_test: function () { const m = Session.getEffectiveUser().getEmail(); MailApp.sendEmail({ to: m, name: '組內互評平台', subject: '組內互評平台測試信', body: '收到這封信，表示平台可以正常寄信。' }); return m; }
};
function teacher_(token) { const p = PropertiesService.getScriptProperties().getProperty('EPOCH'); if (!p || !/^[\w-]{20,80}$/.test(token || '') || cache_().get('tt:' + token) !== p) fail_('登入已逾時，請重新輸入密碼。', true); }
function sem_(v) { const n = txt_(v, 30); if (!n) fail_('請輸入學期名稱。'); if (rows_('學期').some(function (r) { return r[0] === n; })) fail_('這個學期已經存在，請換一個名稱。'); return n; }
function items_(list) {
  if (!Array.isArray(list) || !list.length || list.length > 15) fail_('評量項目需要 1 到 15 項。');
  const o = list.map(function (x, i) { const m = +x.max, n = txt_(x.name, 40); if (!n) fail_('每個項目都要有名稱。'); if (!Number.isInteger(m) || m < 1) fail_('配分必須是 1 以上的整數。'); return { id: 'i' + (i + 1) + sha_(Utilities.getUuid()).slice(0, 5), name: n, desc: txt_(x.desc, 120), max: m }; });
  if (sum_(o.map(function (x) { return x.max; })) !== 100) fail_('配分合計必須是 100 分。'); return o;
}
