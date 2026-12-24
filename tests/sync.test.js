// Chạy js/gcal-sync.js thật với một Google Calendar giả lập trong bộ nhớ.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), vm = require('vm'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const wait = ms => new Promise(r => setTimeout(r, ms));
function world({ hook, denyList = false } = {}) {
    const store = {}, cals = { cal1: new Map() }, log = []; let n = 1;
    const reply = (status, body) => ({ ok: status < 400, status, json: async () => body || {} });
    const g = {
        console, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, TextEncoder, crypto: globalThis.crypto, URL, URLSearchParams, Date, AbortSignal,
        location: { origin: 'https://x', pathname: '/' }, navigator: {}, document: { getElementById: () => null, addEventListener() {}, head: { appendChild() {} }, createElement: () => ({}), hidden: false },
        localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
        tasks: [], events: [], notes: [], delegations: [], contacts: [], settings: { gcalPush: true }, persistLocal() {}, showToast() {}, openSettingsModal() {}, addEventListener() {}
    };
    g.window = g; g.google = { accounts: { oauth2: { initTokenClient: o => ({ requestAccessToken: () => o.callback({ access_token: 't', expires_in: 3600 }) }), hasGrantedAllScopes: () => true } } };
    g.fetch = async (url, o) => {
        const p = decodeURIComponent(String(url).split('/calendar/v3')[1]), body = o.body ? JSON.parse(o.body) : null;
        log.push(o.method + ' ' + p);
        await wait(5);
        if (hook) { const h = await hook(o.method, p, body, g, o); if (h) return reply(h[0], h[1]); }
        if (p.startsWith('/users/me')) return denyList ? reply(403, { error: { message: 'forbidden' } }) : reply(200, { items: Object.keys(cals).map(id => ({ id, summary: 'Thư Ký' })) });
        if (p === '/calendars') { const id = 'cal' + (++n); cals[id] = new Map(); return reply(200, { id }); }
        const m = p.match(/^\/calendars\/([^/]+)(?:\/events(?:\/(.+))?)?$/), cal = cals[m[1]];
        if (!cal) return reply(404); if (!p.includes('/events')) return reply(200, { id: m[1] });
        if (o.method === 'POST') { if (cal.has(body.id)) return reply(409); cal.set(body.id, body); return reply(200, body); }
        if (o.method === 'PUT') { if (!cal.has(m[2])) return reply(404); cal.set(m[2], body); return reply(200, body); }
        if (o.method === 'DELETE') { const e = cal.get(m[2]); if (!e || e.status === 'cancelled') return reply(410); cal.set(m[2], { ...e, status: 'cancelled' }); return reply(204); }
    };
    vm.createContext(g);
    vm.runInContext(read('js/core.js'), g); vm.runInContext(read('js/daycal.js'), g); vm.runInContext(read('js/remind.js'), g); vm.runInContext(read('js/gcal-sync.js'), g);
    const S = g.ThuKySync; S.init(); S.meta.calendarId = 'cal1';
    const live = () => Object.values(cals).flatMap(c => [...c.values()]).filter(e => e.status !== 'cancelled');
    const idle = async () => { for (let i = 0; i < 400; i++) { await wait(10); if (S.state !== 'syncing' && !S.pendingCount()) return; } };
    return { g, S, cals, log, live, idle };
}
const ev = (id, time = '09:00', title = 'Họp ' + id) => ({ id, title, date: '2026-12-30', time, duration: 60, location: '' });
test('sửa giờ trong lúc đang gửi: Google phải nhận giờ mới', async () => {
    let done = false;
    const w = world({ hook: (m, p, b, g) => { if (m === 'POST' && !done && p.includes('/events')) { done = true; g.events[0].time = '15:00'; g.ThuKySync.onSave(); } } });
    w.g.events.push(ev('a')); w.S.onSave(); w.S.connect(); await w.idle(); await wait(50); await w.idle();
    assert.match(w.live()[0].start.dateTime, /T15:00/); assert.equal(w.S.state, 'ok');
});
test('xóa trong lúc gửi lần đầu: không còn sự kiện ma', async () => {
    let done = false;
    const w = world({ hook: (m, p, b, g) => { if (m === 'POST' && !done && p.includes('/events')) { done = true; g.events.splice(0, 1); g.ThuKySync.onSave(); } } });
    w.g.events.push(ev('a')); w.S.onSave(); w.S.connect(); await wait(100); await w.idle();
    assert.equal(w.live().length, 0);
});
test('xóa mục đang xếp hàng: không được đẩy lên', async () => {
    let done = false;
    const w = world({ hook: (m, p, b, g) => { if (m === 'POST' && !done && p.includes('/events')) { done = true; g.events.splice(1, 1); g.ThuKySync.onSave(); } } });
    w.g.events.push(ev('a'), ev('b')); w.S.onSave(); w.S.connect(); await wait(100); await w.idle();
    assert.equal(w.live().length, 1);
});
test('hoàn tác sau khi đã xóa trên Google: sự kiện sống lại', async () => {
    const w = world(); const a = ev('a'); w.g.events.push(a); w.S.onSave(); w.S.connect(); await w.idle();
    w.g.events.splice(0, 1); w.S.onSave(); await w.S.flush(); assert.equal(w.live().length, 0);
    w.g.events.push(a); w.S.onSave(); await w.S.flush(); assert.equal(w.live().length, 1);
});
test('Google giới hạn tốc độ (403): giữ lại để gửi sau, không báo xong', async () => {
    let limited = true;
    const w = world({ hook: (m, p) => limited && m === 'POST' && p.includes('/events') ? [403, { error: { message: 'Rate Limit Exceeded', errors: [{ reason: 'rateLimitExceeded' }] } }] : null });
    w.g.events.push(ev('a')); w.S.onSave(); w.S.connect(); await wait(60);
    assert.equal(w.S.state, 'error'); assert.equal(w.S.pendingCount(), 1);
    limited = false; await w.S.flush(); assert.equal(w.live().length, 1); assert.equal(w.S.state, 'ok');
});
test('lỗi riêng một mục: chip báo lỗi, chạm để thử lại', async () => {
    let bad = true;
    const w = world({ hook: (m, p) => bad && m === 'POST' && p.includes('/events') ? [400, { error: { message: 'Bad' } }] : null });
    w.g.events.push(ev('a')); w.S.onSave(); w.S.connect(); await wait(60);
    assert.equal(w.S.state, 'error'); bad = false; w.S.onChipClick(); await w.idle(); assert.equal(w.live().length, 1); assert.equal(w.S.state, 'ok');
});
test('lịch bị xóa trên Google: tạo lại đúng một lịch, đủ mọi mục', async () => {
    const w = world({ denyList: true });
    for (const id of 'abcd') w.g.events.push(ev(id)); w.S.onSave(); w.S.connect(); await w.idle(); assert.equal(w.live().length, 4);
    delete w.cals.cal1; w.g.events[0].time = '10:00'; w.S.onSave(); await w.S.flush(); await w.idle(); await wait(1400); await w.idle();
    assert.equal(Object.keys(w.cals).length, 1); assert.equal(w.live().length, 4);
});
test('mục nhạy cảm: không lộ tên việc, địa điểm, người được giao', async () => {
    const w = world(); w.g.delegations.push({ id: 'd1', title: 'Giải ngân đợt 2', assignee: 'Khách A', dueDate: '2026-12-30', status: 'waiting' });
    w.g.events.push({ ...ev('e1', '09:00', 'Họp hồ sơ tín dụng Vidu Xyz'), location: 'Trụ sở Vidu Xyz' }); w.S.onSave(); w.S.connect(); await w.idle();
    assert.equal(w.live().length, 2); assert.ok(!/Khách A|Vidu Xyz|iải ngân/.test(JSON.stringify(w.live())));
});
test('hạn "trong 48h" không thành 23:00', () => {
    const w = world(); const b = w.S._buildBody('tasks', { id: 't', title: 'x', dueDate: '2026-12-30', deadline: 'trong 48h' }, 'tasks:t');
    assert.match(b.start.dateTime, /T08:30/);
});
test('nhắc 7h45: chỉ ngày làm việc, chỉ số lượng, đổi thì cập nhật chứ không nhân đôi', async () => {
    const w = world(); let text = '☀️ Giao ban: 1 họp'; w.g.ThuKyPlanner = { digest: () => text };
    w.g.events.push(ev('a')); w.S.onSave(); w.S.connect(); await w.idle(); await wait(400);
    const dg = () => w.live().filter(e => /Giao ban/.test(e.summary)); const n = dg().length;
    assert.ok(n >= 9 && n <= 10, 'số ngày ' + n); assert.ok(dg().every(e => /T07:45/.test(e.start.dateTime)));
    const calls = w.log.length; await w.S.flush(); await wait(100); assert.equal(w.log.length, calls);
    text = '☀️ Giao ban: 2 họp'; await w.S.flush(); await wait(400); assert.equal(dg().length, n); assert.ok(dg().every(e => /2 họp/.test(e.summary)));
});
const MAIN = 'https://www.googleapis.com/auth/calendar.events.owned.readonly';
/** Thế giới có lịch chính: items là sự kiện Google trả về, grant là quyền Sếp đồng ý */
function mainWorld(items, { grant = MAIN } = {}) {
    const box = { items, scopes: [], toasts: [], saves: 0 };
    const w = world({ hook: (m, p) => p.startsWith('/calendars/primary/events') ? [200, { items: box.items }] : null });
    w.g.saveAllData = () => { box.saves++; w.S.onSave(); }; w.g.URLSearchParams = URLSearchParams; w.g.showToast = t => box.toasts.push(t);
    w.g.google.accounts.oauth2.initTokenClient = o => { box.scopes.push(o.scope); return { requestAccessToken: () => o.callback({ access_token: 't', expires_in: 3600, scope: grant }) }; };
    return { ...w, box };
}
const day = (n, h = 9, m = 0) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, h, m); };
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const gev = (id, n, h, extra = {}) => ({ id, status: 'confirmed', summary: 'Lịch ' + id, start: { dateTime: day(n, h).toISOString() }, end: { dateTime: day(n, h + 1).toISOString() }, ...extra });
test('đọc lịch chính: chỉ xin quyền khi Sếp cho phép, không đẩy ngược lên Google', async () => {
    const w = mainWorld([gev('a', 1, 9, { summary: 'Họp hội đồng', recurringEventId: 'r', htmlLink: 'https://www.google.com/calendar/event?eid=1' }), gev('b', 1, 10, { status: 'cancelled' }), gev('c', 1, 11, { attendees: [{ self: true, responseStatus: 'declined' }] }), { id: 'd', status: 'confirmed', summary: 'Nghỉ lễ', start: { date: iso(day(2)) }, end: { date: iso(day(3)) } }, gev('e', 1, 13, { visibility: 'private', htmlLink: 'javascript:alert(1)' }), gev('f', 1, 14, { summary: 'HỌP trùng' })]);
    w.g.events.push({ ...ev('x', '14:00', 'Họp trùng'), date: iso(day(1)) }); assert.equal(w.S.askMain, true);
    w.S.onSave(); w.S.connect(); await w.idle(); assert.ok(!w.box.scopes[0].includes(MAIN)); assert.ok(!w.log.some(l => l.includes('primary')));
    w.S.toggleMain(true); await wait(80); assert.ok(w.box.scopes.at(-1).includes(MAIN)); assert.equal(w.S.askMain, false);
    const ext = w.g.events.filter(e => e.gext); assert.deepEqual([...ext.map(e => e.id)], ['ga', 'ge']); assert.deepEqual([...w.g.ThuKyDayCal.days.map(x => `${x.title} ${x.date} ${x.to}`)], [`Nghỉ lễ ${iso(day(2))} ${iso(day(2))}`]); assert.ok(!w.log.some(l => /calendarList.*selected/.test(l)), 'phiên đăng nhập thường: không hỏi các lịch khác');
    assert.deepEqual([ext[0].title, ext[0].date, ext[0].time, ext[0].duration, ext[0].seriesId, ext[0].gext.link], ['Họp hội đồng', iso(day(1)), '09:00', 60, 'gr', 'https://www.google.com/calendar/event?eid=1']); assert.equal(ext[1].isConfidential, true); assert.equal(ext[1].gext.link, '');
    w.S.onSave(); await w.S.flush(); assert.equal(w.S.pendingCount(), 0); assert.equal(w.live().filter(e => /Lịch|hội đồng/.test(e.summary)).length, 0, 'không đẩy ngược'); assert.ok(w.log.filter(l => l.includes('primary')).every(l => l.startsWith('GET')));
    // Google đổi giờ và xóa: app theo đúng, không sinh lệnh xóa
    w.box.items = [gev('a', 1, 15)]; const saves = w.box.saves; await w.S.pullMain(true); assert.deepEqual([...w.g.events.filter(e => e.gext).map(e => e.id + e.time)], ['ga15:00']); assert.equal(w.S.meta.tombstones.length, 0); assert.equal(w.box.saves, saves + 1); await w.S.pullMain(true); assert.equal(w.box.saves, saves + 1, 'không đổi thì không ghi lại');
    w.box.items.push({ id: 'z', summary: 'Công tác', start: { date: iso(day(3)) }, end: { date: iso(day(6)) } }); await w.S.pullMain(true); assert.equal(w.g.ThuKyDayCal.days[0].to, iso(day(5)));
    w.S.toggleMain(false); assert.equal(w.g.events.filter(e => e.gext).length, 0); assert.equal(w.g.events.length, 1); assert.equal(w.g.ThuKyDayCal.days.length, 0);
});
test('đọc lịch chính: Sếp không tick quyền thì thôi, phần nhắc vẫn chạy; ngắt kết nối thì bỏ hết', async () => {
    const w = mainWorld([gev('a', 1, 9)], { grant: 'khac' }); w.S.toggleMain(true); await wait(50); assert.equal(w.g.settings.readMainCal, false); assert.equal(w.g.events.length, 0); assert.ok(w.S.connected);
    const v = mainWorld([gev('a', 1, 9)]); v.S.toggleMain(true); await wait(60); assert.equal(v.g.events.length, 1); v.S.disconnect(); assert.equal(v.g.events.length, 0); assert.equal(v.S.meta.tombstones.length, 0);
});

// ---------- v6.9: nhớ phiên và kết nối vĩnh viễn ----------
const L = { u: 'https://script.google.com/macros/s/AKfycbTESTTESTTESTTESTTEST/exec', k: 'a'.repeat(40) };
/** Chạy đúng đoạn mã Apps Script mà app đưa cho Sếp, với Google giả */
function script(key, google) {
    const g = { JSON, String, ScriptApp: { getOAuthToken: () => 'BI-MAT' }, UrlFetchApp: { fetch: (u, o) => { const r = google(u, o); return { getResponseCode: () => r[0], getContentText: () => JSON.stringify(r[1] || {}) }; } }, ContentService: { MimeType: { JSON: 1 }, createTextOutput: t => ({ setMimeType: () => t }) } };
    vm.createContext(g); vm.runInContext(read('js/glink.js'), g); vm.runInContext(g.ThuKyGLink.code(key), g);
    return body => g.doPost({ postData: { contents: body } });
}
const glink = () => { const g = {}; vm.createContext(g); vm.runInContext(read('js/glink.js'), g); return g.ThuKyGLink; };
test('nhớ phiên: mở lại app trong 1 giờ không phải đăng nhập, ngắt kết nối thì quên', async () => {
    const w = world(); w.g.localStorage.removeItem = k => w.g.localStorage.setItem(k, null);
    w.g.events.push(ev('a')); w.S.onSave(); w.S.connect(); await w.idle(); assert.ok(w.g.localStorage.getItem('thuky_gsession'));
    vm.runInContext(read('js/gcal-sync.js'), w.g); assert.equal(w.g.ThuKySync.connected, false); w.g.ThuKySync.init(); assert.equal(w.g.ThuKySync.connected, true);
    const s = JSON.parse(w.g.localStorage.getItem('thuky_gsession')); w.g.localStorage.setItem('thuky_gsession', JSON.stringify({ ...s, e: Date.now() - 1 }));
    vm.runInContext(read('js/gcal-sync.js'), w.g); w.g.ThuKySync.init(); assert.equal(w.g.ThuKySync.connected, false);
    w.g.ThuKySync.connect(); assert.equal(w.g.ThuKySync.connected, true); w.g.ThuKySync.disconnect(); assert.ok(!w.g.localStorage.getItem('thuky_gsession')); assert.equal(w.g.ThuKySync.connected, false);
});
test('kết nối vĩnh viễn: đẩy lịch qua đoạn mã, không cần phiên, phiên không lọt ra app', async () => {
    const w = world(), direct = w.g.fetch, seen = [], out = [];
    w.g.google = undefined; w.g.localStorage.removeItem = () => {};
    vm.runInContext(read('js/glink.js'), w.g);
    let dead = false; const queue = [];
    w.g.fetch = async (u, o) => {
        assert.equal(u, L.u); assert.equal(o.credentials, 'omit'); assert.ok(!o.headers); if (dead) return { status: 200, text: async () => '<html>' };
        const q = JSON.parse(o.body); let real; const run = script(L.k, (gu, go) => { seen.push(go.headers.Authorization); real = [gu, go]; return [200]; });
        const first = JSON.parse(run(o.body)); if (first.e) { out.push(first.e); return { status: 200, text: async () => JSON.stringify(first) }; }
        const r = await direct(real[0], { method: real[1].method.toUpperCase(), body: real[1].payload }), t = JSON.stringify({ s: r.status, d: JSON.stringify(await r.json()) }); assert.ok(!t.includes('BI-MAT')); return { status: 200, text: async () => t };
    };
    w.S.meta.calendarId = ''; w.g.ThuKySync.useLink(L); w.cals['tk@group.calendar.google.com'] = w.cals.cal1; delete w.cals.cal1;
    w.g.events.push(ev('a')); w.S.onSave(); await w.S.flush(); await w.idle(); assert.equal(w.live().length, 1); assert.equal(w.S.state, 'ok'); assert.equal(w.S.linked, true); assert.deepEqual(out, []); assert.equal(seen[0], 'Bearer BI-MAT');
    w.g.events[0].time = '16:00'; w.S.onSave(); await w.S.flush(); await w.idle(); assert.match(w.live()[0].start.dateTime, /T16:00/);
    w.g.events.splice(0, 1); w.S.onSave(); await w.S.flush(); await wait(80); assert.equal(w.live().length, 0);
    dead = true; w.g.events.push(ev('b')); w.S.onSave(); await w.S.flush(); assert.equal(w.S.state, 'needs_auth'); assert.equal(w.S.linked, false); assert.equal(w.S.pendingCount(), 1);
});
/** Cầu nối vĩnh viễn giả: gọi thẳng vào Google giả, ghi thì bị từ chối tới khi được cấp quyền */
function bridged(w, st) {
    const direct = w.g.fetch, bad = { error: { message: 'Request had insufficient authentication scopes.', errors: [{ reason: 'insufficientPermissions' }] } }; w.g.localStorage.removeItem = () => {}; vm.runInContext(read('js/glink.js'), w.g);
    w.g.fetch = async (u, o) => {
        if (u !== L.u) { st.via.push('phiên'); return direct(u, o); }
        const q = JSON.parse(o.body), out = (s, d) => ({ status: 200, text: async () => JSON.stringify({ s, d: JSON.stringify(d) }) }); st.via.push('mã ' + q.m);
        if (q.m !== 'GET' && !st.write) return out(403, bad); const r = await direct('https://www.googleapis.com/calendar/v3' + q.p, { method: q.m, body: q.b && JSON.stringify(q.b) }); return out(r.status, r.status === 204 ? {} : await r.json());
    };
}
test('đoạn mã chỉ được xem lịch: không bỏ mục nào, đăng nhập là lên, cấp quyền xong thì tự ghi lại qua đoạn mã', async () => {
    const w = world(), st = { via: [], write: false }; bridged(w, st); const g = w.g.google; w.g.google = undefined; w.g.ThuKySync.useLink(L);
    w.g.events.push(ev('a'), ev('b')); w.S.onSave(); await w.S.flush(); await wait(30);
    assert.equal(w.S.state, 'needs_auth'); assert.equal(w.S.pendingCount(), 2); assert.equal(w.g.events.some(e => e.gcalError), false); assert.equal(w.S.linked, true); assert.equal(w.S.lookOnly, true); assert.equal(st.via.filter(x => x === 'mã POST').length, 1, 'không gọi dồn');
    w.g.google = g; w.S.connect(); await w.idle(); assert.equal(w.S.state, 'ok'); assert.equal(w.live().length, 2); assert.ok(st.via.includes('phiên'));
    st.write = true; st.via.length = 0; w.S.useLink(L); w.g.events[0].time = '10:00'; w.S.onSave(); await w.S.flush(); await w.idle(); assert.equal(w.S.lookOnly, false); assert.ok(st.via.length && !st.via.includes('phiên')); assert.match(w.live().find(e => e.summary === 'Họp a').start.dateTime, /T10:00/);
});
test('còn phiên đăng nhập thì đoạn mã thiếu quyền ghi cũng không làm lịch báo lỗi', async () => {
    const w = world(), st = { via: [], write: false }; bridged(w, st); w.S.connect(true); w.S.useLink(L); await w.idle();
    w.g.events.push(ev('a')); w.S.onSave(); await w.S.flush(); await w.idle(); assert.equal(w.S.state, 'ok'); assert.equal(w.live().length, 1);
});
test('mục bị báo lỗi thiếu quyền ở bản cũ tự đẩy lại khi mở app; phiên thiếu quyền thì hỏi lại quyền', async () => {
    const w = world(); w.g.events.push({ ...ev('a'), gcalPending: false, gcalError: 'Request had insufficient authentication scopes.' }, { ...ev('b'), gcalPending: false, gcalError: 'lỗi khác' }); w.S.init();
    assert.equal(w.S.pendingCount(), 1); assert.equal(w.g.events[0].gcalError, undefined); assert.equal(w.g.events[1].gcalError, 'lỗi khác');
    const v = world({ hook: m => m === 'POST' ? [403, { error: { message: 'Request had insufficient authentication scopes.' } }] : null }); v.g.events.push(ev('a')); v.S.onSave(); v.S.connect(); for (let i = 0; i < 40 && v.S.state !== 'needs_auth'; i++) await wait(10);
    assert.equal(v.S.state, 'needs_auth'); assert.equal(v.S.pendingCount(), 1); assert.equal(v.S.meta.consented, false);
});
test('kiểm tra quyền ghi: không ghi gì, thiếu quyền thì chỉ đúng chỗ', async () => {
    const g = {}; vm.createContext(g); vm.runInContext(read('js/glink.js'), g); const G = g.ThuKyGLink, sent = [], tra = (s, t) => { g.fetch = async (u, o) => { sent.push(JSON.parse(o.body)); return { status: 200, text: async () => JSON.stringify({ s, d: t }) }; }; };
    tra(404, '{}'); assert.equal(await G.canWrite(L), true); tra(403, '{"error":{"message":"Request had insufficient authentication scopes."}}'); const e = await G.canWrite(L).then(() => null, x => x); assert.equal(e.why, 'ghi'); assert.match(G.explain(e), /chưa cho ghi/);
    assert.ok(sent.every(q => q.m === 'DELETE' && /^\/calendars\/thu-quyen%40/.test(q.p))); const run = script(L.k, () => [404, {}]); assert.equal(JSON.parse(run(JSON.stringify(sent[0]))).s, 404, 'đoạn mã cho lệnh thử này đi qua');
    const ma = G.code(L.k); assert.match(ma, /Calendar\.Events\.insert\(/); assert.match(ma, /CalendarApp\.createCalendar\(/);
    let made = 0; const s = { Calendar: { CalendarList: { list: () => ({ items: [1, 2] }) }, Calendars: { insert: () => made++ }, Events: { insert: () => made++ } }, CalendarApp: { createCalendar: () => made++ }, ScriptApp: {}, UrlFetchApp: {} }; vm.createContext(s); vm.runInContext(ma, s); assert.equal(s.quyenLich(), 2); assert.equal(s.quyenLich({}), 2); assert.equal(made, 0, 'bấm Run không tạo gì');
});
test('đoạn mã Apps Script: sai khóa thì từ chối, không ghi được vào lịch chính', () => {
    let n = 0; const run = script(L.k, () => { n++; return [200, {}]; }), go = (m, p, k = L.k) => JSON.parse(run(JSON.stringify({ k, m, p })));
    assert.equal(go('GET', '/users/me/calendarList', 'b'.repeat(40)).e, 'khoa'); assert.ok(JSON.parse(run('rác')).e);
    for (const [m, p] of [['POST', '/calendars/primary/events'], ['DELETE', '/calendars/ai%40gmail.com/events/tk61'], ['DELETE', '/calendars/tk%40group.calendar.google.com'], ['GET', '/calendars/../users/me/settings'], ['PATCH', '/calendars/tk%40group.calendar.google.com/events/tk61'], ['GET', '/users/me/settings']]) assert.equal(go(m, p).e, 'cam', m + ' ' + p);
    assert.equal(n, 0);
    for (const [m, p] of [['GET', '/calendars/primary/events?singleEvents=true&timeMin=2026-12-09T17%3A00%3A00.000Z'], ['POST', '/calendars'], ['POST', '/calendars/tk%40group.calendar.google.com/events'], ['PUT', '/calendars/tk%40group.calendar.google.com/events/tk6576'], ['DELETE', '/calendars/tk%40group.calendar.google.com/events/tk6576'], ['GET', '/calendars/tk%40group.calendar.google.com']]) assert.equal(go(m, p).s, 200, m + ' ' + p);
});
test('liên kết vĩnh viễn: nhận đúng địa chỉ, giải thích lỗi theo bước', () => {
    const G = glink(), k = 'c'.repeat(40);
    assert.equal(G.parse(L.u, k).k, k); assert.equal(G.parse('Đây: ' + G.share(L), k).k, L.k); assert.equal(G.parse(L.u), null); assert.equal(G.parse('https://evil.example/macros/s/AKfycbTESTTESTTESTTESTTEST/exec', k), null); assert.equal(G.parse(L.u.replace('/exec', '/dev'), k), null);
    assert.match(G.explain({ reach: true }), /bước 4/); assert.match(G.explain({ reach: true }, false), /mất mạng/); assert.match(G.explain({ why: 'khoa' }), /Chép mã/);
    assert.match(G.explain({ why: 'Google Calendar API has not been used in project 1 before or it is disabled' }), /bước 3/); assert.match(G.explain({ why: 'trang' }), /\/exec/); assert.match(G.explain({ why: 'lạ' }), /lạ/);
});
test('trang quyền riêng tư: có thật, mở được từ Cài đặt, nêu đủ các quyền Google đang xin', () => {
    const p = read('privacy.html'); assert.match(read('index.html'), /href="privacy\.html"/);
    for (const x of ['Lịch do ứng dụng tạo', 'Xem lịch chính', 'Google Drive', 'Sử dụng hạn chế', 'gồm cả lịch đọc từ Google Calendar']) assert.ok(p.includes(x), x);
});

test('v7.8: lịch cả ngày lên Google thành sự kiện cả ngày, ngày cuối tính thêm một', async () => {
    const w = world(); w.g.events.push({ id: 'cn', title: 'Đi Hải Phòng', date: '2026-12-30', to: '2027-01-01', allDay: true, time: '' }); w.S.onSave(); w.S.connect(); await w.idle();
    const e = w.live()[0]; assert.deepEqual([e.summary, e.start.date, e.end.date, e.start.dateTime, e.reminders.overrides[0].minutes], ['Đi Hải Phòng', '2026-12-30', '2027-01-02', undefined, 240]);
    const D = w.g.ThuKyDayCal; w.g.events[0].to = '2026-12-30'; w.S.onSave(); await w.idle(); assert.equal(w.live()[0].end.date, '2026-12-31'); assert.ok(D);
    assert.equal(w.S._buildBody('events', { id: 'k', title: 'Thẩm định hồ sơ tín dụng khách A', isConfidential: true, date: '2026-12-30', allDay: true }, 'events:k').summary.includes('khách A'), false);
});
test('v7.8: lịch cả ngày sang máy kia còn nguyên ngày đầu, ngày cuối', () => {
    const a = world(), b = world(); a.g.events.push({ id: 'cn', title: 'Đi Hải Phòng', date: '2026-12-30', to: '2027-01-01', allDay: true, time: '' });
    const s = JSON.parse(JSON.stringify(a.S.shareState())); b.S.applyShared(Object.entries(s.r).map(([k, x]) => [k, x.v]), []);
    const e = b.g.events[0]; assert.deepEqual([e.title, e.date, e.to, e.allDay, e.time], ['Đi Hải Phòng', '2026-12-30', '2027-01-01', true, '']);
});

// ---------- v7.9: mốc nhắc trên Google ----------
const far = n => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }, pops = e => e.reminders.overrides.map(o => o.minutes);
const viec = (id, o = {}) => ({ id, title: 'Gọi Lan', status: 'todo', dueDate: far(3), deadline: '10:00', subtasks: [], ...o });
test('lịch họp nhắc hai lần; mức riêng và giờ đi đường lên đúng mốc', () => {
    const w = world(), b = o => w.S._buildBody('events', { ...ev('a'), date: far(3), ...o }, 'events:a');
    assert.deepEqual(pops(b({})), [15, 0]); assert.deepEqual(pops(b({ remind: ['eve', 60] })), [780, 60, 0]); const x = b({ time: '14:00', travel: 40 }); assert.deepEqual(pops(x), [55, 40, 0]); assert.equal(x.summary, 'Họp a (đi lúc 13:20)');
    assert.equal(b({ isConfidential: true, travel: 40 }).summary.includes('Họp a'), false); assert.deepEqual(pops(w.S._buildBody('tasks', viec('t', { remind: [120] }), 'tasks:t')), [120, 0]);
});
test('việc có giờ: có thêm nhắc lại 30 phút sau; xong, bỏ giờ, xóa thì gỡ', async () => {
    const w = world(), t = viec('t'); w.g.tasks.push(t, viec('u', { deadline: '' })); w.S.onSave(); w.S.connect(); await w.idle();
    const again = () => w.live().filter(e => /Nhắc lại/.test(e.summary)); assert.equal(w.live().length, 3, 'việc không giờ thì không có nhắc lại'); assert.match(again()[0].start.dateTime, /T10:30/); assert.deepEqual(pops(again()[0]), [0]); assert.equal(w.log.filter(x => x.startsWith('DELETE')).length, 0, 'mục mới không gọi xóa thừa');
    t.deadline = '11:00'; w.S.onSave(); await w.S.flush(); assert.equal(again().length, 1); assert.match(again()[0].start.dateTime, /T11:30/);
    t.status = 'done'; w.S.onSave(); await w.S.flush(); assert.equal(w.live().length, 1, 'xong thì gỡ cả hai');
    t.status = 'todo'; w.S.onSave(); await w.S.flush(); assert.equal(again().length, 1, 'mở lại thì nhắc lại sống lại'); t.deadline = ''; w.S.onSave(); await w.S.flush(); assert.equal(again().length, 0); assert.equal(w.live().length, 2);
    t.deadline = '09:00'; w.S.onSave(); await w.S.flush(); assert.equal(again().length, 1); w.g.tasks.splice(0, 1); w.S.onSave(); await w.S.flush(); assert.equal(w.live().length, 1, 'xóa việc thì gỡ cả nhắc lại');
});
test('nhắc lại: tắt trong Cài đặt, việc Mật che tên, giờ đã qua thì thôi', () => {
    const w = world(), k = 'tasks:t'; assert.ok(!/Gọi Lan/.test(w.S._buildAgain(viec('t', { isConfidential: true }), k).summary)); assert.equal(w.S._buildAgain(viec('t', { dueDate: far(-1) }), k), null); w.g.settings.nagMin = 0; assert.equal(w.S._buildAgain(viec('t'), k), null);
});
test('máy kia đã ghi nhắc lại, máy này bỏ giờ: vẫn gỡ được', async () => {
    const w = world(), t = viec('t'); w.g.tasks.push(t); w.S.onSave(); w.S.connect(); await w.idle(); assert.equal(w.live().length, 2);
    delete t.gcal.again; t.deadline = ''; w.S.onSave(); await w.S.flush(); assert.equal(w.live().length, 1);
});
test('lên v7.9: lịch cũ trên Google được đẩy lại đúng một lần, lịch đã qua thì thôi', async () => {
    const w = world(); w.g.events.push({ ...ev('a'), date: far(3) }, { ...ev('b'), date: far(-3) }); w.S.onSave(); w.S.connect(); await w.idle(); w.S.meta.remindV = 0; w.log.length = 0;
    await w.S.flush(); await w.idle(); assert.equal(w.log.filter(x => x.startsWith('PUT')).length, 1); assert.deepEqual(pops(w.live().find(e => /Họp a/.test(e.summary))), [15, 0]); w.log.length = 0; await w.S.flush(); assert.equal(w.log.length, 0);
});

// ---------- v8.1: Google và mạng trục trặc ----------
const late = async (f, n = 300) => { for (let i = 0; i < n && !f(); i++) await wait(10); };
test('Google lỗi đúng lúc hỏi danh sách lịch: không tạo thêm lịch "Thư Ký" thứ hai', async () => {
    let k = 0; const w = world({ hook: (m, p) => p.startsWith('/users/me') && k++ < 1 ? [500, { error: { message: 'Backend Error' } }] : null });
    w.S.meta.calendarId = ''; w.g.events.push(ev('a')); w.S.onSave(); w.S.connect(); await late(() => w.S.state === 'error' || w.S.state === 'pending'); await w.S.flush(); await w.idle();
    assert.equal(Object.keys(w.cals).length, 1); assert.equal(w.live().length, 1);
});
test('việc bị Google từ chối rồi đánh dấu xong: hết báo lỗi', async () => {
    const w = world({ hook: m => m === 'POST' || m === 'PUT' ? [400, { error: { message: 'Bad' } }] : null }), t = viec('t'); w.g.tasks.push(t); w.S.onSave(); w.S.connect(); await late(() => w.S.state === 'error'); assert.equal(w.S.state, 'error');
    t.status = 'done'; w.S.onSave(); await w.S.flush(); await late(() => w.S.state === 'ok'); assert.equal(w.S.state, 'ok');
});
test('Sếp lỡ xóa lịch trên Google khi không có gì chờ gửi: tự tạo lại, đủ mục', async () => {
    const w = world(); w.g.events.push(ev('a'), ev('b')); w.S.onSave(); w.S.connect(); await w.idle(); await wait(30); delete w.cals.cal1; w.S.meta.calAt = 0;
    await w.S.flush(); await late(() => w.live().length === 2); assert.equal(Object.keys(w.cals).length, 1); assert.equal(w.live().length, 2);
});
test('mạng treo, không ai trả lời: tự bỏ chờ, có mạng thì gửi tiếp', async () => {
    let hang = true; const w = world({ hook: (m, p, b, g, o) => hang ? new Promise((ok, no) => o.signal.addEventListener('abort', () => no(new Error('hết giờ')))) : null }); w.g.AbortSignal = { timeout: () => AbortSignal.timeout(60) };
    w.g.events.push(ev('a')); w.S.onSave(); w.S.connect(); await wait(20); assert.equal(w.S.state, 'syncing'); await late(() => w.S.state !== 'syncing'); assert.notEqual(w.S.state, 'syncing'); assert.equal(w.S.pendingCount(), 1);
    hang = false; await w.S.flush(); await w.idle(); assert.equal(w.live().length, 1); assert.equal(w.S.state, 'ok');
});
test('một mục Google không cho gỡ: các mục khác vẫn lên, thử vài lần rồi thôi', async () => {
    const w = world({ hook: m => m === 'DELETE' ? [400, { error: { message: 'Bad' } }] : null }); w.g.events.push(ev('a')); w.S.onSave(); w.S.connect(); await w.idle();
    w.g.events.splice(0, 1, ev('b')); w.S.onSave(); await w.S.flush(); assert.ok(w.live().some(e => e.summary === 'Họp b')); for (let i = 0; i < 5; i++) await w.S.flush(); await w.idle(); assert.equal(w.S.state, 'ok'); assert.equal(w.S.pendingCount(), 0);
});
test('Google trả trang lỗi thoáng qua: thử lại một lần, sai khóa thì không', async () => {
    const g = { setTimeout, AbortSignal }; vm.createContext(g); vm.runInContext(read('js/glink.js'), g); let n = 0;
    g.fetch = async () => ({ status: 200, text: async () => n++ ? '{"s":404,"d":"{}"}' : '<html>Sorry, unable to open the file</html>' }); assert.equal(await g.ThuKyGLink.canWrite(L), true); assert.equal(n, 2);
    n = 0; g.fetch = async () => { n++; return { status: 200, text: async () => '{"e":"khoa"}' }; }; await assert.rejects(g.ThuKyGLink.canWrite(L)); assert.equal(n, 1);
});
test('hai lịch "Thư Ký" nhắc đôi: chỉ dọn mục trùng ở lịch cũ, mục riêng của lịch cũ giữ nguyên', async () => {
    const st = { via: [], write: true }, w = world({ hook: (m, p) => {
        if (m !== 'GET') return null; if (p.startsWith('/users/me')) return [200, { items: Object.keys(w.cals).map(id => ({ id, summary: 'Thư Ký' })) }];
        const c = p.match(/^\/calendars\/([^/]+)\/events\?/); return c && [200, { items: [...w.cals[c[1]].values()].map(e => ({ id: e.id, status: e.status })) }];
    } });
    const A = 'moi@group.calendar.google.com', B = 'cu@group.calendar.google.com'; w.cals[A] = w.cals.cal1; delete w.cals.cal1; w.S.meta.calendarId = A; bridged(w, st); w.S.meta.calAt = Date.now(); w.S.useLink(L);
    w.g.events.push(ev('a'), ev('b')); w.S.onSave(); await w.S.flush(); await w.idle(); assert.equal(w.cals[A].size, 2);
    w.cals[B] = new Map(w.cals[A]); w.cals[B].set('tkabc', { id: 'tkabc', summary: 'chỉ có ở lịch cũ' }); w.S.meta.calAt = 0; await w.S.flush(); await late(() => w.S.twins); assert.equal(w.S.twins, 2);
    w.g.settings.twinsAsk = Date.now() + 1e6; assert.equal(w.S.twins, 0, 'bấm Để sau'); w.g.settings.twinsAsk = 0; await w.S.tidyTwins();
    const con = c => [...w.cals[c].values()].filter(e => e.status !== 'cancelled').length; assert.equal(con(A), 2); assert.equal(con(B), 1); assert.equal(w.S.twins, 0);
});
test('lịch do đoạn mã tạo, phiên đăng nhập không thấy: không tưởng là bị xóa mà tạo lịch thứ hai', async () => {
    const st = { via: [], write: true }, w = world(); bridged(w, st); const thuong = w.g.fetch; let hong = false;
    w.g.fetch = async (u, o) => u === L.u ? hong ? { status: 200, text: async () => '<html>lỗi</html>' } : thuong(u, o) : { ok: false, status: 404, json: async () => ({ error: { message: 'Not Found' } }) };
    w.S.useLink(L); w.S.connect(true); w.g.events.push(ev('a')); w.S.onSave(); await w.S.flush(); await w.idle(); assert.equal(w.live().length, 1);
    st.write = false; w.S.meta.calAt = 0; w.g.events.push(ev('b')); w.S.onSave(); await w.S.flush(); await wait(60); assert.equal(Object.keys(w.cals).length, 1); assert.equal(w.S.pendingCount(), 1, 'mục được giữ lại');
    hong = true; w.S.meta.calAt = 0; await w.S.flush(); await w.S.flush(); assert.equal(Object.keys(w.cals).length, 1); assert.equal(w.S.pendingCount(), 1); assert.equal(w.S.meta.calendarId, 'cal1');
    hong = false; st.write = true; w.S.useLink(L); await w.idle(); assert.equal(w.live().length, 2); assert.equal(Object.keys(w.cals).length, 1); assert.equal(w.S.state, 'ok');
});
test('lịch mới chỉ gửi một lần: lưu lại mà không sửa gì thì giờ sửa giữ nguyên', async () => {
    const w = world(); w.g.events.push(ev('a')); w.S.onSave(); w.S.connect(); await w.idle(); const m = w.g.events[0].modifiedAt; w.log.length = 0;
    await wait(5); w.g.events.push(ev('b')); w.S.onSave(); assert.equal(w.g.events[0].modifiedAt, m); await w.S.flush(); await w.idle(); assert.equal(w.log.filter(x => x.startsWith('PUT')).length, 0);
});

// ---------- v8.7: hẹn nhắc lại, nhắc lặp ----------
test('hẹn nhắc lại lên Google: đúng giờ hẹn, việc không giờ và việc giao đều được, xong thì gỡ', async () => {
    const w = world(), t = viec('t', { deadline: '', snooze: `${far(1)}T08:30` }), d = { id: 'd', title: 'Mua quà Tết', assignee: 'Lan', dueDate: far(4), status: 'waiting', snooze: `${far(2)}T14:00` }; w.g.tasks.push(t); w.g.delegations.push(d); w.S.onSave(); w.S.connect(); await w.idle();
    const find = re => w.live().filter(e => re.test(e.summary)); assert.equal(w.live().length, 4); assert.match(find(/Nhắc lại: Gọi Lan/)[0].start.dateTime, new RegExp(`${far(1)}T08:30`)); assert.match(find(/Hỏi lại @Lan: Mua quà Tết/)[0].start.dateTime, new RegExp(`${far(2)}T14:00`));
    d.snooze = `${far(3)}T09:00`; w.S.onSave(); await w.S.flush(); assert.equal(find(/Hỏi lại/).length, 1); assert.match(find(/Hỏi lại/)[0].start.dateTime, new RegExp(`${far(3)}T09:00`)); delete d.snooze; w.S.onSave(); await w.S.flush(); assert.equal(find(/Hỏi lại/).length, 0);
    d.snooze = `${far(3)}T09:00`; w.S.onSave(); await w.S.flush(); d.status = 'done'; t.status = 'done'; w.S.onSave(); await w.S.flush(); assert.equal(w.live().length, 0);
});
test('nhắc lặp lên Google: một sự kiện, năm mốc cách đều; bảo thôi nhắc thì gỡ', () => {
    const w = world(), k = 'tasks:t', a = w.S._buildAgain(viec('t', { loop: 30 }), k); assert.match(a.start.dateTime, /T12:30/); assert.deepEqual(pops(a), [120, 90, 60, 30, 0]);
    assert.equal(w.S._buildAgain(viec('t', { loop: 30, quiet: true }), k), null); assert.ok(!/Gọi Lan/.test(w.S._buildAgain(viec('t', { loop: 30, isConfidential: true }), k).summary)); assert.equal(w.S._buildAgain(viec('t', { snooze: `${far(-1)}T08:00`, deadline: '' }), k), null);
});
