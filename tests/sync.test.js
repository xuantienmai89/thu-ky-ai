// Chạy js/gcal-sync.js thật với một Google Calendar giả lập trong bộ nhớ.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), vm = require('vm'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const wait = ms => new Promise(r => setTimeout(r, ms));
function world({ hook, denyList = false } = {}) {
    const store = {}, cals = { cal1: new Map() }, log = []; let n = 1;
    const reply = (status, body) => ({ ok: status < 400, status, json: async () => body || {} });
    const g = {
        console, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, TextEncoder, crypto: globalThis.crypto, URL, Date,
        location: { origin: 'https://x', pathname: '/' }, navigator: {}, document: { getElementById: () => null, addEventListener() {}, head: { appendChild() {} }, createElement: () => ({}), hidden: false },
        localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
        tasks: [], events: [], notes: [], delegations: [], contacts: [], settings: { gcalPush: true }, persistLocal() {}, showToast() {}, openSettingsModal() {}, addEventListener() {}
    };
    g.window = g; g.google = { accounts: { oauth2: { initTokenClient: o => ({ requestAccessToken: () => o.callback({ access_token: 't', expires_in: 3600 }) }), hasGrantedAllScopes: () => true } } };
    g.fetch = async (url, o) => {
        const p = decodeURIComponent(String(url).split('/calendar/v3')[1]), body = o.body ? JSON.parse(o.body) : null;
        log.push(o.method + ' ' + p);
        await wait(5);
        if (hook) { const h = await hook(o.method, p, body, g); if (h) return reply(h[0], h[1]); }
        if (p.startsWith('/users/me')) return denyList ? reply(403, { error: { message: 'forbidden' } }) : reply(200, { items: Object.keys(cals).map(id => ({ id, summary: 'Thư Ký' })) });
        if (p === '/calendars') { const id = 'cal' + (++n); cals[id] = new Map(); return reply(200, { id }); }
        const m = p.match(/^\/calendars\/([^/]+)(?:\/events(?:\/(.+))?)?$/), cal = cals[m[1]];
        if (!cal) return reply(404); if (!p.includes('/events')) return reply(200, { id: m[1] });
        if (o.method === 'POST') { if (cal.has(body.id)) return reply(409); cal.set(body.id, body); return reply(200, body); }
        if (o.method === 'PUT') { if (!cal.has(m[2])) return reply(404); cal.set(m[2], body); return reply(200, body); }
        if (o.method === 'DELETE') { const e = cal.get(m[2]); if (!e || e.status === 'cancelled') return reply(410); cal.set(m[2], { ...e, status: 'cancelled' }); return reply(204); }
    };
    vm.createContext(g);
    vm.runInContext(read('js/core.js'), g); vm.runInContext(read('js/gcal-sync.js'), g);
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
    const ext = w.g.events.filter(e => e.gext); assert.deepEqual([...ext.map(e => e.id)], ['ga', 'ge']);
    assert.deepEqual([ext[0].title, ext[0].date, ext[0].time, ext[0].duration, ext[0].seriesId, ext[0].gext.link], ['Họp hội đồng', iso(day(1)), '09:00', 60, 'gr', 'https://www.google.com/calendar/event?eid=1']); assert.equal(ext[1].isConfidential, true); assert.equal(ext[1].gext.link, '');
    w.S.onSave(); await w.S.flush(); assert.equal(w.S.pendingCount(), 0); assert.equal(w.live().filter(e => /Lịch|hội đồng/.test(e.summary)).length, 0, 'không đẩy ngược'); assert.ok(w.log.filter(l => l.includes('primary')).every(l => l.startsWith('GET')));
    // Google đổi giờ và xóa: app theo đúng, không sinh lệnh xóa
    w.box.items = [gev('a', 1, 15)]; const saves = w.box.saves; await w.S.pullMain(true); assert.deepEqual([...w.g.events.filter(e => e.gext).map(e => e.id + e.time)], ['ga15:00']); assert.equal(w.S.meta.tombstones.length, 0); assert.equal(w.box.saves, saves + 1); await w.S.pullMain(true); assert.equal(w.box.saves, saves + 1, 'không đổi thì không ghi lại');
    w.S.toggleMain(false); assert.equal(w.g.events.filter(e => e.gext).length, 0); assert.equal(w.g.events.length, 1);
});
test('đọc lịch chính: Sếp không tick quyền thì thôi, phần nhắc vẫn chạy; ngắt kết nối thì bỏ hết', async () => {
    const w = mainWorld([gev('a', 1, 9)], { grant: 'khac' }); w.S.toggleMain(true); await wait(50); assert.equal(w.g.settings.readMainCal, false); assert.equal(w.g.events.length, 0); assert.ok(w.S.connected);
    const v = mainWorld([gev('a', 1, 9)]); v.S.toggleMain(true); await wait(60); assert.equal(v.g.events.length, 1); v.S.disconnect(); assert.equal(v.g.events.length, 0); assert.equal(v.S.meta.tombstones.length, 0);
});
