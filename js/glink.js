/*!
 * Thư Ký — Kết nối Google Calendar vĩnh viễn (v6.9)
 * Google chỉ cấp phiên khoảng 1 giờ cho app chạy thuần trên trình duyệt. Cách này nhờ một đoạn mã Google Apps Script
 * nằm trong CHÍNH tài khoản của người dùng ghi lịch giúp app: miễn phí, không máy chủ, không phải đăng nhập lại.
 *  - Phiên Google không rời khỏi Google: app gửi yêu cầu kèm khóa riêng, đoạn mã gọi Calendar rồi trả kết quả.
 *  - Đoạn mã chỉ ghi vào lịch phụ (…@group.calendar.google.com); lịch chính chỉ đọc.
 *  - Liên kết + khóa nằm trong localStorage của máy, không nằm trong file sao lưu.
 */
(function (root) {
    'use strict';
    const LS = 'thuky_glink', LS_KEY = 'thuky_glink_key';
    const ls = { get: k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }, set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) { /* bộ nhớ bị khóa */ } } };
    const URL_RE = /https:\/\/script\.google\.com\/(?:a\/macros\/[\w.-]+|macros)\/s\/[\w-]{20,}\/exec/;

    /** Khóa riêng của máy này, giữ nguyên giữa các lần mở để mã đã dán vẫn khớp */
    function myKey() {
        let k = ls.get(LS_KEY);
        if (!/^[0-9a-f]{40}$/.test(k)) { k = Array.from(crypto.getRandomValues(new Uint8Array(20)), b => b.toString(16).padStart(2, '0')).join(''); ls.set(LS_KEY, k); }
        return k;
    }
    /** Đoạn mã dán vào Google Apps Script */
    function code(key) {
        return `// Thư Ký: cầu nối Google Calendar. Giữ kín đoạn mã này, đừng gửi cho người khác.
const KHOA = '${key}';
const GOC = 'https://www.googleapis.com/calendar/v3';

function duocPhep(m, p) {
  if (/\\.\\.|[\\\\#]/.test(p)) return false;
  if (m === 'GET') return /^\\/(users\\/me\\/calendarList|calendars\\/[^\\/?]+(\\/events)?)(\\?|$)/.test(p);
  if (m === 'POST' && p === '/calendars') return true;
  // Chỉ ghi vào lịch phụ, không bao giờ ghi vào lịch chính
  return ['POST', 'PUT', 'DELETE'].includes(m) && /^\\/calendars\\/[\\w.-]+(%40|@)group\\.calendar\\.google\\.com\\/events(\\/tk[0-9a-f]+)?$/.test(p);
}

function doPost(e) {
  let kq;
  try {
    const q = JSON.parse(e.postData.contents);
    if (q.k !== KHOA) kq = { e: 'khoa' };
    else if (!duocPhep(q.m, q.p)) kq = { e: 'cam' };
    else {
      const o = { method: q.m.toLowerCase(), headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true };
      if (q.b) { o.contentType = 'application/json'; o.payload = JSON.stringify(q.b); }
      const r = UrlFetchApp.fetch(GOC + q.p, o);
      kq = { s: r.getResponseCode(), d: r.getContentText() };
    }
  } catch (err) { kq = { e: String(err) }; }
  return ContentService.createTextOutput(JSON.stringify(kq)).setMimeType(ContentService.MimeType.JSON);
}

// Hàm này để Google biết cần xin quyền lịch
function quyenLich() { return Calendar.CalendarList.list().items.length; }
`;
    }
    /** Liên kết dán vào: có thể kèm sẵn khóa (#k=…) khi chép từ máy khác */
    function parse(text, key = '') {
        const u = (String(text || '').match(URL_RE) || [])[0]; if (!u) return null;
        const k = (String(text).match(/#k=([0-9a-f]{40})\b/) || [])[1] || key;
        return k ? { u, k } : null;
    }
    const share = l => `${l.u}#k=${l.k}`;
    const load = () => parse(ls.get(LS)), save = l => ls.set(LS, l ? share(l) : '');

    /** Gửi một lệnh Calendar qua đoạn mã. Trả về { status, text }; lỗi có .link = true khi chính cầu nối hỏng */
    async function call(l, method, path, body) {
        let r;
        try { r = await fetch(l.u, { method: 'POST', credentials: 'omit', body: JSON.stringify({ k: l.k, m: method, p: path, b: body || undefined }) }); }
        catch (e) { throw Object.assign(new Error('Chưa gọi được kết nối vĩnh viễn'), { code: 0, reach: true }); }
        if (r.status === 429 || r.status >= 500) throw Object.assign(new Error('Google Apps Script đang bận'), { code: 503 });
        let j = null; try { j = JSON.parse(await r.text()); } catch (e) { /* trang báo lỗi của Google */ }
        if (!j || typeof j.s !== 'number') throw Object.assign(new Error(j?.e || 'Kết nối vĩnh viễn không còn chạy'), { code: 401, link: true, why: j?.e || 'trang' });
        return { status: j.s, text: j.d || '' };
    }
    /** Lý do dễ hiểu khi bấm Kiểm tra */
    function explain(e, online = true) {
        const t = String(e?.why || e?.message || '');
        if (e?.reach) return online ? 'Chưa gọi được liên kết. Thường do bước 4 chưa chọn “Who has access: Anyone” (Bất kỳ ai).' : 'Máy đang mất mạng. Có mạng rồi bấm Kiểm tra lại.';
        if (t === 'khoa') return 'Liên kết đúng nhưng mã trong đó không khớp máy này. Bấm Chép mã, dán đè toàn bộ mã cũ, bấm Lưu, rồi làm lại bước 4.';
        if (/has not been used|SERVICE_DISABLED|is disabled|insufficient|ACCESS_TOKEN_SCOPE/i.test(t)) return 'Thiếu Google Calendar API. Làm lại bước 3, bấm Lưu, rồi làm lại từ bước 4 để lấy liên kết mới.';
        if (/permission|quyền|authoriz/i.test(t)) return 'Đoạn mã chưa được cấp quyền. Làm lại bước 4 và bước 5, nhớ bấm Allow (Cho phép).';
        if (e?.code === 503) return 'Google đang bận. Chờ một lát rồi bấm Kiểm tra lại.';
        if (t === 'trang') return 'Liên kết không trả lời đúng. Chép lại Web app URL ở bước 6, phần cuối phải là /exec.';
        return 'Chưa nối được. Google ghi: “' + t.slice(0, 160) + '”';
    }
    async function check(l) {
        const r = await call(l, 'GET', '/users/me/calendarList?minAccessRole=owner&maxResults=250');
        if (r.status !== 200) throw Object.assign(new Error(r.text), { code: r.status, why: r.text });
        return true;
    }

    // ---------- Hướng dẫn từng bước ----------
    const copy = async (text, done) => { try { await navigator.clipboard.writeText(text); showToast(done, 'success'); return true; } catch (e) { showToast('Máy không cho chép tự động.', 'error'); return false; } };
    function open() {
        const { sheet, btn } = root.ThuKyPlanner.ui, acts = (...b) => { const d = document.createElement('div'); d.className = 'pl-acts'; d.append(...b); return d; }, linked = load();
        const el = sheet('Kết nối Google vĩnh viễn', `<p>${linked ? '<b>Máy này đang kết nối vĩnh viễn.</b> Làm lại các bước dưới đây nếu Sếp muốn đổi tài khoản.' : 'Làm một lần khoảng 5 phút trên máy tính, sau đó app không hỏi đăng nhập Google Calendar nữa. Miễn phí.'}</p>
<p class="pl-h">Đã làm trên máy khác rồi?</p><p>Dán liên kết chép từ máy đó vào ô cuối trang rồi bấm Kiểm tra.</p><p class="pl-h">Làm lần đầu (trên máy tính)</p>
<ol style="padding-left:20px;list-style:decimal" class="space-y-2"><li>Mở app này trên máy tính, vào lại đúng trang này rồi bấm <b>Chép mã</b>.</li>
<li>Mở <a href="https://script.google.com/create" target="_blank" rel="noopener" class="underline">trang Google Script</a>, đăng nhập Gmail dùng để nhắc lịch. Xóa hết chữ có sẵn, dán mã vào, bấm <b>Lưu</b> (hình đĩa mềm).</li>
<li>Cột bên trái, cạnh chữ <b>Services</b> (Dịch vụ) bấm dấu <b>+</b>, chọn <b>Google Calendar API</b>, bấm <b>Add</b> (Thêm).</li>
<li>Góc trên bên phải bấm <b>Deploy</b> (Triển khai) → <b>New deployment</b>. Bấm hình bánh răng, chọn <b>Web app</b>. Ô <b>Execute as</b> chọn <b>Me</b>, ô <b>Who has access</b> chọn <b>Anyone</b>. Bấm <b>Deploy</b>.</li>
<li>Bấm <b>Authorize access</b>, chọn Gmail. Google báo chưa xác minh vì đây là mã của riêng Sếp: bấm <b>Advanced</b> (Nâng cao) → <b>Go to…</b> → đánh dấu các quyền → <b>Allow</b>.</li>
<li>Chép <b>Web app URL</b>, dán vào ô dưới đây rồi bấm <b>Kiểm tra</b>.</li></ol>
<input id="gl-url" autocomplete="off" spellcheck="false" placeholder="https://script.google.com/macros/s/…/exec" aria-label="Liên kết Web app" style="margin-top:12px"><p id="gl-msg" role="status" style="margin-top:8px"></p>`);
        const q = s => el.querySelector(s), msg = (t, bad) => { q('#gl-msg').textContent = t; q('#gl-msg').className = bad ? 'pl-warn' : ''; };
        const first = btn('Chép mã', () => copy(code(myKey()), 'Đã chép mã. Dán vào trang Google Script.'), 'p'); q('ol').before(acts(first));
        const row = acts(), again = btn('Kiểm tra lại', () => { row.replaceChildren(test); test.click(); }), test = btn('Kiểm tra', async () => {
            const l = parse(q('#gl-url').value, myKey());
            if (!l) return msg('Liên kết chưa đúng. Nó bắt đầu bằng https://script.google.com/ và kết thúc bằng /exec.', true);
            test.disabled = true; msg('Đang kiểm tra, có thể mất vài giây…');
            try {
                await check(l); msg('Kết nối chạy tốt. Sếp dùng trên máy này, hay chép sang điện thoại?');
                row.replaceChildren(btn('Dùng trên máy này', () => { root.ThuKySync.useLink(l); root.ThuKyPlanner.closeSheet(); }, 'p'),
                    btn('Chép liên kết sang máy khác', () => copy(share(l), 'Đã chép. Chỉ gửi cho chính Sếp: ai có liên kết này sửa được lịch của Sếp.')), again);
            } catch (e) { msg(explain(e, navigator.onLine !== false), true); } finally { test.disabled = false; }
        }, 'p');
        row.append(test); if (linked) row.append(btn('Chép liên kết đang dùng', () => copy(share(linked), 'Đã chép. Chỉ gửi cho chính Sếp: ai có liên kết này sửa được lịch của Sếp.')), btn('Thôi kết nối vĩnh viễn', () => { root.ThuKySync.useLink(null); root.ThuKyPlanner.closeSheet(); }));
        el.append(row);
    }
    root.ThuKyGLink = { code, parse, share, load, save, call, check, explain, open, _key: myKey };
})(typeof window !== 'undefined' ? window : globalThis);
