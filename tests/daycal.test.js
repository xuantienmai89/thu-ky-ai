// Lịch cả ngày và lịch được chia sẻ: js/daycal.js thuần, rồi js/gcal-sync.js thật đọc qua kết nối vĩnh viễn giả lập.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), vm = require('vm'), path = require('path');
process.env.TZ = 'Asia/Ho_Chi_Minh';
const D = require('../js/daycal.js'), read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const all = (id, a, b, x = {}) => ({ id, summary: id, start: { date: a }, end: { date: b }, ...x }), at = (id, a, b, x = {}) => ({ id, summary: id, start: { dateTime: a }, end: { dateTime: b }, ...x });

test('cả ngày: ngày cuối của Google không tính, lịch nhiều ngày, qua tháng', () => {
    const f = (g, c) => D.fromGoogle(g, c);
    assert.deepEqual([f(all('a', '2026-12-24', '2026-12-25')).date, f(all('a', '2026-12-24', '2026-12-25')).to], ['2026-12-24', '2026-12-24']);
    assert.equal(f(all('a', '2026-12-30', '2027-01-03')).to, '2027-01-02');
    assert.equal(f({ id: 'a', summary: 'x', start: { date: '2026-12-24' } }).to, '2026-12-24');
    assert.ok(f(all('a', '2026-12-24', '2026-12-25', { eventType: 'birthday' })), 'sinh nhật có hiện');
    for (const x of [{ status: 'cancelled' }, { eventType: 'workingLocation' }, { attendees: [{ self: true, responseStatus: 'declined' }] }]) assert.equal(f(all('a', '2026-12-24', '2026-12-25', x)), null);
    assert.equal(f(all('a', '2026-12-24', '2026-12-25', { htmlLink: 'javascript:alert(1)' })).link, '');
    assert.equal(f(all('', '2026-12-24', '2026-12-25', { summary: '', visibility: 'private' })).title, 'Bận (riêng tư)');
});
test('lịch có giờ: dưới 24 tiếng không tính cả ngày, kéo nhiều ngày thì các ngày sau có mặt', () => {
    assert.equal(D.fromGoogle(at('a', '2026-12-24T09:00:00+07:00', '2026-12-24T10:00:00+07:00')), null);
    assert.equal(D.fromGoogle(at('a', '2026-12-24T22:00:00+07:00', '2026-12-25T02:00:00+07:00')), null);
    const x = D.fromGoogle(at('a', '2026-12-24T09:00:00+07:00', '2026-12-27T00:00:00+07:00')); assert.deepEqual([x.date, x.to], ['2026-12-25', '2026-12-26']);
});
test('danh sách lịch: bỏ lịch chính, lịch của app, lịch chỉ cho xem bận; mức mặc định theo Google, Sếp chọn thì theo Sếp', () => {
    const l = D.tidy([{ id: 'toi', primary: true, accessRole: 'owner' }, { id: 'app', summary: 'x', accessRole: 'owner' }, { id: 'cu', summary: 'Thư Ký', accessRole: 'owner' }, { id: 'an', hidden: true, summary: 'an', accessRole: 'reader' }, { id: 'ban', summary: 'ban', accessRole: 'freeBusyReader', selected: true },
        { id: 'nha', summary: 'Gia đình', accessRole: 'owner', selected: true }, { id: 'lan@x.vn', summary: 'lan@x.vn', accessRole: 'reader', selected: true }, { id: 'tat', summary: 'Tắt', accessRole: 'reader' }], 'app');
    assert.deepEqual(l.map(c => c.name), ['Gia đình', 'lan', 'Tắt']); assert.deepEqual(l.map(c => D.modeOf(c)), ['own', 'look', 'off']);
    assert.deepEqual(D.active(l, { m: { nha: 'off', tat: 'own', 'lan@x.vn': 'bậy' } }).map(c => c.id + c.mode), ['lan@x.vnlook', 'tatown']);
});
test('gộp và viết thành câu: lịch của Sếp trước, trùng thì giữ một, mục Mật không đọc tên', () => {
    const lan = { id: 'l', name: 'Chị Lan', mode: 'look' }, l = D.join([D.fromGoogle(all('le', '2026-12-24', '2026-12-25', { summary: 'Nghỉ phép' }), lan), D.fromGoogle(all('ct', '2026-12-23', '2026-12-26', { summary: 'Đi công tác' })), D.fromGoogle(all('ct2', '2026-12-23', '2026-12-26', { summary: 'Đi công tác' }), lan), D.fromGoogle(all('m', '2026-12-24', '2026-12-25', { summary: 'Khám bệnh', visibility: 'private' }))]);
    assert.equal(l.length, 3); assert.equal(D.lineOf(l, '2026-12-24'), 'Đi công tác, đến 25/12; một mục Mật; Nghỉ phép (Chị Lan)'); assert.equal(D.lineOf(l, '2026-12-25'), 'Đi công tác'); assert.equal(D.lineOf(l, '2026-12-26'), '');
    assert.match(D.lineOf(l, '2026-12-24', { max: 1 }), /và 2 mục nữa$/); assert.match(D.lineOf(l, '2026-12-24', { show: true }), /Khám bệnh/);
});

// ---------- Đọc thật qua cầu nối ----------
const dt = (n, h) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, h); }, dd = n => { const d = dt(n, 0); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const gio = (id, n, h, ten = id) => at(id, dt(n, h).toISOString(), dt(n, h + 1).toISOString(), { summary: ten });
function world() {
    const store = {}, box = { log: [], toasts: [], down: new Set(), list: [{ id: 'toi@x', primary: true, accessRole: 'owner', selected: true }, { id: 'app1', summary: 'Thư Ký', accessRole: 'owner', selected: true }, { id: 'nha', summary: 'Gia đình', accessRole: 'owner', selected: true }, { id: 'lan', summary: 'Chị Lan', accessRole: 'reader', selected: true }, { id: 'la', summary: 'Lạ', accessRole: 'reader' }],
        items: { primary: [gio('a', 1, 9, 'Họp tín dụng'), all('ct', dd(1), dd(3))], nha: [gio('b', 1, 15, 'Đón con')], lan: [gio('a', 1, 9, 'Họp tín dụng'), gio('c', 1, 9, 'họp TÍN dụng'), gio('d', 1, 10, 'Lan gặp khách'), all('np', dd(2), dd(3))], la: [gio('e', 1, 11)] } };
    const g = { console, setTimeout, clearTimeout, setInterval: () => 0, TextEncoder, crypto: globalThis.crypto, URL, URLSearchParams, Date, location: { origin: 'https://x', pathname: '/' }, navigator: {}, document: { getElementById: () => null, addEventListener() {}, head: { appendChild() {} }, createElement: () => ({}), hidden: false },
        localStorage: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } }, tasks: [], events: [], notes: [], delegations: [], contacts: [], settings: { gcalPush: true, readMainCal: true, gcalDigest: false }, persistLocal() {}, saveAllData() {}, showToast: t => box.toasts.push(t), addEventListener() {} };
    g.window = g; vm.createContext(g); ['js/core.js', 'js/daycal.js', 'js/remind.js', 'js/gcal-sync.js'].forEach(f => vm.runInContext(read(f), g));
    g.ThuKyGLink = { load: () => ({ u: 'u', k: 'k' }), save() {}, explain: e => e.message, call: async (l, m, p) => {
        box.log.push(m + ' ' + decodeURIComponent(p)); await new Promise(r => setTimeout(r, 1));
        if (p.startsWith('/users/me')) return box.down.has('list') ? { status: 403, text: '{}' } : { status: 200, text: JSON.stringify({ items: box.list }) };
        const id = decodeURIComponent(p.split('/')[2]); if (box.down.has(id)) return { status: 404, text: '{}' }; if (box.down.has('mang' + id)) throw Object.assign(new Error('mạng'), { code: 0 });
        return { status: 200, text: JSON.stringify({ items: box.items[id] || [] }) };
    } };
    g.ThuKySync.init(); g.ThuKySync.meta.calendarId = 'app1';
    return { g, box, S: g.ThuKySync, pull: () => g.ThuKySync.pullMain(true), ids: () => g.events.filter(e => e.gext).map(e => e.id + (e.gext.look ? '*' : '')).sort().join(), days: () => g.ThuKyDayCal.days.map(x => x.id + (x.look ? '*' : '')).join() };
}
test('đọc nhiều lịch: lịch Sếp tính là họp, lịch người khác chỉ hiện, buổi trùng giữ một, chỉ gọi GET', async () => {
    const w = world(); await w.pull(); assert.equal(w.ids(), 'ga,gb,gd*'); assert.equal(w.days(), 'gct,gnp*'); assert.ok(w.box.log.every(l => l.startsWith('GET'))); assert.ok(!w.box.log.some(l => /calendars\/(la|app1)\//.test(l)));
    const C = w.g.ThuKyCore, e = id => w.g.events.find(x => x.id === id); assert.deepEqual([C.isNews(e('ga'), {}), C.isNews(e('gb'), {}), C.isNews(e('gd'), { gd: false })], [false, false, true]);
    assert.ok(w.box.toasts.some(t => /Em đọc được 2 lịch/.test(t)) && w.box.toasts.some(t => /thêm 2 lịch: Gia đình, Chị Lan/.test(t))); const n = w.box.toasts.length; await w.pull(); assert.equal(w.box.toasts.length, n, 'không báo lại');
});
test('Sếp đổi lựa chọn: bỏ thì mất ngay, đổi mức thì tính lại; đổi giữa lúc đang tải vẫn ăn', async () => {
    const w = world(); await w.pull(); w.g.settings.calPick = { at: new Date().toISOString(), m: { nha: 'off', lan: 'own', la: 'look' } }; await w.pull(); assert.equal(w.ids(), 'ga,gd,ge*'); assert.equal(w.days(), 'gct,gnp');
    const p = w.pull(); w.g.settings.calPick = { at: new Date().toISOString(), m: { lan: 'off' } }; await Promise.all([p, w.pull()]); assert.equal(w.ids(), 'ga,gb'); assert.equal(w.days(), 'gct');
});
test('một lịch chia sẻ hỏng hoặc rớt mạng: giữ bản cũ của lịch đó, các lịch khác vẫn mới; bị gỡ hẳn thì bỏ', async () => {
    const w = world(); await w.pull(); w.box.items.primary = [gio('a', 1, 14, 'Họp tín dụng')];
    for (const x of ['lan', 'manglan', 'list']) { w.box.down = new Set([x]); await w.pull(); assert.equal(w.g.events.find(e => e.id === 'ga').time, '14:00'); assert.ok(w.ids().includes('gd*') && w.days().includes('gnp*'), x); }
    w.box.down = new Set(); w.box.list = w.box.list.filter(c => c.id !== 'lan'); await w.pull(); assert.equal(w.ids(), 'ga,gb'); assert.equal(w.days(), '');
});
