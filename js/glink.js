/*!
 * Thư Ký — Kết nối Google Calendar vĩnh viễn (v6.9)
 * Google chỉ cấp phiên khoảng 1 giờ cho app chạy thuần trên trình duyệt. Cách này nhờ một đoạn mã Google Apps Script
 * nằm trong CHÍNH tài khoản của người dùng ghi lịch giúp app: miễn phí, không máy chủ, không phải đăng nhập lại.
 *  - Phiên Google không rời khỏi Google: app gửi yêu cầu kèm khóa riêng, đoạn mã gọi Calendar rồi trả kết quả.
 *  - Đoạn mã chỉ ghi vào lịch phụ (…@group.calendar.google.com); lịch chính chỉ đọc.
 *  - Từ v7.2 đoạn mã giữ thêm bản dữ liệu chung cho hai máy (js/twin.js) trong kho riêng của nó, và một hộp nhận câu gửi từ ngoài app.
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

// Kho chung cho điện thoại và máy tính. Ghi luân phiên hai ngăn A, B nên đứt mạng giữa chừng vẫn còn bản cũ
function kho(q) {
  const p = PropertiesService.getScriptProperties(), khoa = LockService.getScriptLock();
  khoa.waitLock(20000);
  try {
    const dau = JSON.parse(p.getProperty('dau') || '{"v":0,"n":0}'), ngan = v => v % 2 ? 'A' : 'B';
    if (q.x === 'lay') {
      if (q.v === dau.v) return { v: dau.v };
      const m = p.getProperties();
      let d = '';
      for (let i = 0; i < dau.n; i++) d += m[ngan(dau.v) + i];
      return { v: dau.v, d: d };
    }
    if (q.x === 'ghi') {
      if (q.v !== dau.v) return { v: dau.v, cu: true };
      const d = String(q.d), v = dau.v + 1, moi = {};
      if (d.length > 215000) return { v: dau.v, day: true };
      let n = 0;
      for (; n * 8000 < d.length; n++) moi[ngan(v) + n] = d.slice(n * 8000, n * 8000 + 8000);
      p.setProperties(moi);
      p.setProperty('dau', JSON.stringify({ v: v, n: n }));
      return { v: v };
    }
    const hop = p.getKeys().filter(k => /^h\\d/.test(k)).sort();
    const doc = k => { const s = p.getProperty(k) || ''; try { const o = JSON.parse(s); if (o && o.t) return o; } catch (err) {} return { t: s }; };
    if (q.x === 'gui') {   // câu hoặc tin gửi từ Phím tắt iPhone; z là tin của người khác
      const t = String(q.t || '').trim(), dai = hop.reduce((n, k) => n + doc(k).t.length, 0);
      if (!t) return { loi: 'rong' };
      if (hop.length >= 20 || dai > 16000) return { loi: 'day' };
      let k = Date.now();
      while (hop.includes('h' + k)) k++;
      p.setProperty('h' + k, JSON.stringify({ t: t.slice(0, 2000), z: q.z ? 1 : 0 }));
      p.setProperty('cuoi', JSON.stringify({ i: 'h' + k, z: q.z ? 1 : 0 }));   // để trang cài đặt biết đã tới, dù máy nào nhận
      return { ok: true, cat: t.length > 2000 };
    }
    if (q.x === 'nhan') {   // câu nói với Siri chỉ giao cho một máy; tin nhắn thì máy nào cũng thấy
      const gio = Date.now(), l = [];
      hop.forEach(k => {
        const o = doc(k);
        if (!o.z && o.m !== q.m) {
          if (o.m && gio - o.g < 6 * 3600000) return;
          o.m = q.m; o.g = gio;
          p.setProperty(k, JSON.stringify(o));
        }
        l.push({ i: k, t: o.t, z: o.z ? 1 : 0 });
      });
      return { l: l, c: JSON.parse(p.getProperty('cuoi') || 'null') };
    }
    if (q.x === 'bo') { const l = hop.filter(k => (q.l || []).includes(k)); l.forEach(k => p.deleteProperty(k)); return { l: l }; }
    if (q.x === 'ban') return { ban: 2 };
    return { loi: 'la' };
  } finally { khoa.releaseLock(); }
}

// Phím tắt iPhone gửi tới: khóa nằm trong địa chỉ, chữ nằm trong nội dung. Trả lời bằng chữ để iPhone hiện ra
function phimTat(p, e) {
  if (p.k !== KHOA) return 'Liên kết không đúng. Vào app Thư Ký chép lại liên kết.';
  const b = e.postData || {}, tho = String(b.contents || '');
  if (/multipart|x-www-form/.test(b.type || '')) return 'Chưa gửi được. Ở Yêu cầu nội dung, chọn JSON.';
  let t = tho;
  try { const o = JSON.parse(tho); if (o && typeof o === 'object') t = Object.values(o).join('\\n'); } catch (err) {}
  const r = kho({ x: 'gui', t: t, z: p.z });
  if (r.loi === 'rong') return 'Em chưa nhận được chữ nào.';
  if (r.loi) return 'Hộp nhận đã đầy. Mở app Thư Ký để em xếp bớt.';
  return r.cat ? 'Em nhận rồi, nhưng tin dài quá nên chỉ giữ 2000 chữ cái đầu.' : 'Em nhận rồi ạ. Mở app Thư Ký là em xếp ngay.';
}
const chu = t => ContentService.createTextOutput(t).setMimeType(ContentService.MimeType.TEXT);
function doGet() { return chu('Kết nối đang chạy. Nếu thấy dòng này trong Phím tắt thì đổi GET thành POST.'); }

function doPost(e) {
  const p = e.parameter || {};
  if (p.k) { try { return chu(phimTat(p, e)); } catch (err) { return chu('Google đang bận, thử lại giúp em.'); } }
  let kq;
  try {
    const q = JSON.parse(e.postData.contents);
    if (q.k !== KHOA) kq = { e: 'khoa' };
    else if (q.x) kq = { s: 200, d: JSON.stringify(kho(q)) };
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
    const call = (l, method, path, body) => send(l, { m: method, p: path, b: body || undefined });
    /** Hỏi kho chung (js/twin.js). Đoạn mã dán trước v7.2 chưa có kho: lỗi mang .old = true */
    async function store(l, q) {
        try { return JSON.parse((await send(l, q)).text); } catch (e) { if (e.why === 'cam') e.old = true; throw e; }
    }
    async function send(l, q) {
        let r;
        try { r = await fetch(l.u, { method: 'POST', credentials: 'omit', body: JSON.stringify({ k: l.k, ...q }) }); }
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
    // ---------- Trang hướng dẫn: điện thoại chỉ dán liên kết; máy tính đi từng bước, mỗi lần một bước ----------
    const SECRET = 'Đã chép. Chỉ gửi cho chính Sếp: ai có liên kết này xem được dữ liệu và sửa được lịch của Sếp.';
    const CSS = `.gl-n{color:#64748b;font-weight:700;font-size:13px}.gl-t{font-weight:800;font-size:18px;margin:2px 0 8px}.gl-bar{height:6px;border-radius:3px;background:rgba(100,116,139,.25);margin:4px 0 14px}.gl-bar i{display:block;height:6px;border-radius:3px;background:#1F86DB}
.gl ol{list-style:decimal;padding-left:22px}.gl li{margin:6px 0}.gl-pic{border:1px solid rgba(100,116,139,.35);border-radius:12px;padding:12px;margin:12px 0 0;font-size:13px;background:#f8fafc;color:#334155}.gl-pic p{margin:0 0 8px;color:#64748b;font-size:12.5px}.gl-pic .r{display:flex;align-items:center;gap:12px;padding:7px 4px;flex-wrap:wrap}
.gl-pic b.k{outline:3px solid #f59e0b;outline-offset:2px;border-radius:6px;padding:3px 9px;background:#fff;color:#0f172a}.gl-pic b.btn{background:#1a73e8;color:#fff}.gl-adr{font-weight:800;overflow-wrap:anywhere;margin:4px 0 8px}`;
    const pic = body => `<div class="gl-pic" aria-hidden="true"><p>Trên trang Google, bấm chỗ viền vàng:</p>${body}</div>`;
    const STEPS = [
        ['Chép mã và mở Google Script', '<p>Bấm nút xanh bên dưới. App chép sẵn mã rồi mở trang Google Script ở thẻ mới.</p><p>Google hỏi thì đăng nhập đúng Gmail dùng để nhắc lịch. Xong quay lại thẻ này xem bước 2.</p>'],
        ['Dán mã', '<ol><li>Bấm vào khung chữ ở giữa trang Google Script.</li><li>Nhấn <b>Ctrl + A</b> để chọn hết chữ có sẵn.</li><li>Nhấn <b>Ctrl + V</b> để dán mã đè lên.</li><li>Nhấn <b>Ctrl + S</b> để lưu.</li></ol><p style="margin-top:8px">Máy Mac thì dùng phím ⌘ thay cho Ctrl.</p>'],
        ['Thêm Google Calendar API', '<ol><li>Cột bên trái, bấm dấu <b>+</b> cạnh chữ <b>Services</b> (Dịch vụ).</li><li>Trong danh sách hiện ra, chọn <b>Google Calendar API</b>.</li><li>Bấm <b>Add</b> (Thêm).</li></ol>' + pic('<div class="r">Files</div><div class="r">Libraries</div><div class="r">Services <b class="k">+</b></div>')],
        ['Triển khai', '<ol><li>Góc trên bên phải, bấm <b>Deploy</b> (Triển khai), chọn <b>New deployment</b>.</li><li>Bấm hình bánh răng ⚙, chọn <b>Web app</b>.</li><li>Chọn hai ô như hình dưới, rồi bấm <b>Deploy</b>.</li></ol>' + pic('<div class="r">Execute as <b class="k">Me</b></div><div class="r">Who has access <b class="k">Anyone</b></div><div class="r"><b class="k btn">Deploy</b></div>')],
        ['Cho phép', '<ol><li>Bấm <b>Authorize access</b>, chọn Gmail của Sếp.</li><li>Google báo chưa xác minh. Đây là mã của chính Sếp nên cứ đi tiếp: bấm <b>Advanced</b> (Nâng cao), rồi bấm dòng <b>Go to…</b> ở dưới.</li><li>Đánh dấu hết các ô quyền, bấm <b>Continue</b> hoặc <b>Allow</b>.</li></ol>' + pic('<div class="r">Google hasn’t verified this app</div><div class="r"><b class="k">Advanced</b></div><div class="r"><b class="k">Go to Untitled project (unsafe)</b></div>')],
        ['Dán liên kết về đây', '<p>Google hiện một địa chỉ dưới chữ <b>Web app</b>. Bấm <b>Copy</b> ngay dưới địa chỉ đó, dán vào ô này rồi bấm <b>Kiểm tra</b>.</p>' + pic('<div class="r">Web app</div><div class="r">URL: https://script.google.com/macros/s/…/exec</div><div class="r"><b class="k">Copy</b></div>')]
    ];
    const INPUT = '<input id="gl-url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Dán liên kết vào đây" aria-label="Liên kết Google Script" style="margin-top:12px"><p id="gl-msg" role="status" style="margin-top:8px"></p>';
    const isPhone = () => /iPhone|iPod|Android.+Mobile/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 600);
    let step = 0;

    /** Dán mã mới vào đúng dự án đang chạy, liên kết giữ nguyên nên máy khác không phải nối lại */
    const SYNC = { title: 'Cập nhật mã để đồng bộ hai máy', where: 'Đồng bộ hai máy', test: l => store(l, { x: 'lay', v: -1 }), done: () => root.ThuKyTwin.join() };
    const UPDATE = [
        ['Chép mã mới, mở dự án cũ', '<ol><li>Bấm nút xanh bên dưới. App chép mã mới rồi mở trang Google Script.</li><li>Trong danh sách, bấm vào dự án đã làm lần trước. Tên thường là <b>Untitled project</b> (Dự án không có tiêu đề). Chưa thấy khung mã thì bấm tiếp nút mở dự án ở góc trên.</li></ol>' + pic('<div class="r">My Projects</div><div class="r"><b class="k">Untitled project</b></div>')],
        ['Dán đè mã', '<ol><li>Bấm vào khung chữ ở giữa trang.</li><li>Nhấn <b>Ctrl + A</b> để chọn hết mã cũ.</li><li>Nhấn <b>Ctrl + V</b> để dán mã mới đè lên.</li><li>Nhấn <b>Ctrl + S</b> để lưu.</li></ol>'],
        ['Đưa mã mới vào chạy', '<ol><li>Góc trên bên phải, bấm <b>Deploy</b> (Triển khai), chọn <b>Manage deployments</b>. Đừng chọn New deployment.</li><li>Bấm hình <b>bút chì ✎</b>.</li><li>Ô <b>Version</b>, chọn <b>New version</b>.</li><li>Bấm <b>Deploy</b>. Google hỏi quyền thì cho phép như lần trước.</li></ol>' + pic('<div class="r">Manage deployments <b class="k">✎</b></div><div class="r">Version <b class="k">New version</b></div><div class="r"><b class="k btn">Deploy</b></div>')]
    ];
    /** vi: vì sao cần cập nhật (tên trang, nút phải bấm trên máy tính, cách kiểm tra, việc làm tiếp) */
    function update(vi = SYNC) {
        const { sheet, btn } = root.ThuKyPlanner.ui, box = sheet(vi.title, `<style>${CSS}</style><div class="gl"></div>`).querySelector('.gl'), l = load();
        if (!l) return open();
        let n = 0;
        const draw = (html, ...b) => { box.innerHTML = html; const d = document.createElement('div'); d.className = 'pl-acts'; d.append(...b); box.append(d); box.parentElement.scrollTop = 0; };
        const test = btn('Kiểm tra', async () => {
            const m = box.querySelector('#gl-msg'); test.disabled = true; m.className = ''; m.textContent = 'Đang kiểm tra, có thể mất vài giây…';
            try { await vi.test(l); root.ThuKyPlanner.closeSheet(); vi.done(); }
            catch (e) { m.className = 'pl-warn'; m.textContent = e.old ? 'Google vẫn đang chạy mã cũ. Xem lại bước 3: phải chọn New version rồi bấm Deploy.' : explain(e, navigator.onLine !== false); }
            finally { test.disabled = false; }
        }, 'p');
        const show = () => {
            const last = n === UPDATE.length - 1, back = btn('Quay lại', () => { n--; show(); }), next = btn('Đã xong, sang bước ' + (n + 2), () => { n++; show(); }, n ? 'p' : '');
            const html = `<p class="gl-n">Bước ${n + 1} trên ${UPDATE.length}</p><p class="gl-t">${UPDATE[n][0]}</p><div class="gl-bar"><i style="width:${Math.round((n + 1) / UPDATE.length * 100)}%"></i></div>${UPDATE[n][1]}`;
            if (last) return draw(html + '<p id="gl-msg" role="status" style="margin-top:8px"></p>', test, back);
            if (n) return draw(html, next, btn('Chép lại mã', () => copy(code(l.k), 'Đã chép mã.')), back);
            draw(html, btn('Chép mã mới và mở Google Script', async () => {
                await copy(code(l.k), 'Đã chép mã mới. Sang thẻ mới để dán.'); const w = window.open('https://script.google.com/home', '_blank'); if (w) w.opener = null;
                if (!w) box.insertAdjacentHTML('afterbegin', '<p class="pl-warn">Trình duyệt chặn mở thẻ mới. <a href="https://script.google.com/home" target="_blank" rel="noopener" class="underline">Bấm vào đây để mở Google Script</a>.</p>');
            }, 'p'), next);
        };
        if (!isPhone()) return show();
        draw(`<p>Mã trong Google cần thay một lần, khoảng 2 phút, và phải làm <b>trên máy tính</b> đang kết nối vĩnh viễn.</p><p style="margin-top:8px">Trên máy tính, mở app, vào <b>Cài đặt</b>, bấm <b>${vi.where}</b>. Xong bên đó thì điện thoại này tự chạy, không phải dán gì thêm.</p>`,
            btn('Đã làm trên máy tính', () => { root.ThuKyPlanner.closeSheet(); vi.done(); }, 'p'), btn('Đang dùng máy tính', show));
    }

    function open() {
        const { sheet, btn } = root.ThuKyPlanner.ui, close = () => root.ThuKyPlanner.closeSheet(), box = sheet('Kết nối Google vĩnh viễn', `<style>${CSS}</style><div class="gl"></div>`).querySelector('.gl');
        const q = s => box.querySelector(s), acts = (...b) => { const d = document.createElement('div'); d.className = 'pl-acts'; d.append(...b); return d; };
        const draw = (html, ...b) => { box.innerHTML = html; box.append(acts(...b)); box.parentElement.scrollTop = 0; };
        const msg = (t, bad) => { q('#gl-msg').textContent = t; q('#gl-msg').className = bad ? 'pl-warn' : ''; };
        /** Kiểm tra liên kết trong ô; hỏng thì nói lý do và cho nhảy thẳng về bước cần làm lại */
        const tester = (label, done, phone) => {
            const b = btn(label, async () => {
                const l = parse(q('#gl-url').value, myKey()); q('#gl-back')?.remove();
                if (!l) return msg(phone ? 'Liên kết chưa đúng. Trên máy tính, bấm “Chép liên kết cho điện thoại” rồi dán lại vào đây.' : 'Liên kết chưa đúng. Nó bắt đầu bằng https://script.google.com/ và kết thúc bằng /exec.', true);
                b.disabled = true; msg('Đang kiểm tra, có thể mất vài giây…');
                try { await check(l); done(l); } catch (e) {
                    const t = explain(e, navigator.onLine !== false), n = !phone && /bước (\d)/.exec(t)?.[1]; msg((phone && /bước \d/.test(t) ? 'Cần sửa trên máy tính. ' : '') + t, true);
                    if (n && +n < STEPS.length) { const g = btn('Về bước ' + n, () => { step = n - 1; wizard(); }); g.id = 'gl-back'; b.after(g); }
                } finally { b.disabled = false; }
            }, 'p'); return b;
        };
        const use = l => { root.ThuKySync.useLink(l); close(); };

        function phoneView() {
            const adr = location.host + location.pathname.replace(/index\.html$/, '').replace(/\/$/, '');
            draw(`<p>Việc này phải làm <b>trên máy tính</b>, một lần, khoảng 5 phút. Xong thì mang liên kết về điện thoại.</p>
<p class="pl-h">1. Trên máy tính</p><p>Mở Chrome, vào địa chỉ:</p><p class="gl-adr">${adr}</p><p>Bấm <b>Cài đặt</b> (bánh răng), tìm mục Google Calendar, bấm <b>Kết nối vĩnh viễn</b>. App dẫn Sếp đi từng bước, kết thúc bằng nút <b>Chép liên kết cho điện thoại</b>.</p>
<p class="pl-h">2. Trên điện thoại này</p><p>Gửi liên kết đó cho chính Sếp (Zalo, mục Cloud của tôi), rồi dán vào đây:</p>${INPUT}`,
                tester('Kết nối', use, true), btn('Chép địa chỉ app', () => copy(location.origin + location.pathname.replace(/index\.html$/, ''), 'Đã chép địa chỉ app.')), btn('Đang dùng máy tính', () => wizard()));
        }
        function wizard() {
            const last = step === STEPS.length - 1, [t, body] = STEPS[step], next = btn(step ? 'Đã xong, sang bước ' + (step + 2) : 'Sang bước 2', () => { step++; wizard(); }, step ? 'p' : ''), back = btn('Quay lại', () => { step--; wizard(); });
            const html = `<p class="gl-n">Bước ${step + 1} trên ${STEPS.length}</p><p class="gl-t">${t}</p><div class="gl-bar"><i style="width:${Math.round((step + 1) / STEPS.length * 100)}%"></i></div>${body}`;
            if (last) return draw(html + INPUT, tester('Kiểm tra', finished), back);
            if (step) return draw(html, next, ...(step === 1 ? [btn('Chép lại mã', () => copy(code(myKey()), 'Đã chép mã.'))] : []), back);
            draw(html, btn('Chép mã và mở Google Script', async () => {
                await copy(code(myKey()), 'Đã chép mã. Sang thẻ mới để dán.'); const w = window.open('https://script.google.com/create', '_blank'); if (w) w.opener = null;
                step = 1; wizard(); if (!w) box.insertAdjacentHTML('afterbegin', '<p class="pl-warn">Trình duyệt chặn mở thẻ mới. <a href="https://script.google.com/create" target="_blank" rel="noopener" class="underline">Bấm vào đây để mở Google Script</a>.</p>');
            }, 'p'), next, btn('Đã có liên kết', () => { step = STEPS.length - 1; wizard(); }));
        }
        function finished(l) {
            step = 0;
            draw('<p class="gl-t">Kết nối chạy tốt!</p><p><b>Cho điện thoại:</b> bấm nút dưới, gửi liên kết cho chính Sếp. Trên điện thoại vào lại trang Kết nối vĩnh viễn, dán vào ô rồi bấm Kết nối.</p><p style="margin-top:8px"><b>Cho máy này:</b> bấm Dùng trên máy này.</p><p class="pl-warn">Giữ kín liên kết như mật khẩu.</p>',
                btn('Chép liên kết cho điện thoại', () => copy(share(l), SECRET), 'p'), btn('Dùng trên máy này', () => use(l)));
        }
        const now = load(), start = () => isPhone() ? phoneView() : wizard();
        if (!now) return start();
        draw('<p class="gl-t">Máy này đang kết nối vĩnh viễn</p><p>App tự ghi lịch lên Google, không cần đăng nhập lại.</p>', btn('Đồng bộ hai máy', () => root.ThuKyTwin.open(), 'p'), btn('Chép liên kết cho máy khác', () => copy(share(now), SECRET)), btn('Làm lại từ đầu', () => { step = 0; start(); }), btn('Thôi kết nối vĩnh viễn', () => { root.ThuKySync.useLink(null); close(); }));
    }
    root.ThuKyGLink = { code, parse, share, load, save, call, store, update, check, explain, open, _key: myKey };
})(typeof window !== 'undefined' ? window : globalThis);
