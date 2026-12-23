// Hộp nhận câu từ Siri và tin nhắn (js/inbox.js + đoạn mã trong js/glink.js). node --test tests/
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), vm = require('vm'), path = require('path');
const { google, LINK, K } = require('./fake-google.js'), read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('phím tắt: chữ nào cũng nhận đủ, sai khóa thì từ chối, lỗi nói rõ', () => {
    const G = google(), nhan = m => G.ask({ x: 'nhan', m }).l;
    assert.match(G.phimTat({}, 'Mai 9 giờ họp "phòng"\ndòng hai & 100%'), /Em nhận rồi/); assert.equal(nhan('a')[0].t, 'Mai 9 giờ họp "phòng"\ndòng hai & 100%'); assert.equal(nhan('a')[0].z, 0);
    assert.match(G.phimTat({}, 'x', 'b'.repeat(40)), /không đúng/); assert.equal(nhan('a').length, 1); assert.match(G.phimTat({}, '   '), /chưa nhận được chữ/); assert.match(G.get(), /GET thành POST/);
    G.phimTat({ z: '1' }, { tho: 'chữ trần, không phải JSON' }); assert.deepEqual(nhan('a').slice(1).map(x => [x.t, x.z]), [['chữ trần, không phải JSON', 1]]);
    G.phimTat({}, '2026'); assert.equal(nhan('a')[2].t, '2026'); assert.match(G.phimTat({}, 'a'.repeat(2500)), /quá dài|dài quá/); assert.equal(nhan('a')[3].t.length, 2000);
    assert.equal(G.ask({ x: 'ban' }).ban, 3);
});
test('phím tắt: gửi dồn không đè nhau, đầy thì báo, không đụng kho đồng bộ', () => {
    const G = google(); G.ask({ x: 'ghi', v: 0, d: 'uAA' }); for (let i = 0; i < 20; i++) assert.match(G.phimTat({}, 'câu ' + i), /nhận rồi/); assert.match(G.phimTat({}, 'câu 21'), /đã đầy/);
    assert.deepEqual(G.ask({ x: 'nhan', m: 'a' }).l.map(x => x.t), Array.from({ length: 20 }, (_, i) => 'câu ' + i)); G.ask({ x: 'bo', l: ['dau', 'A0'] }); assert.equal(G.ask({ x: 'lay', v: -1 }).d, 'uAA');
    const H = google(); let n = 0; while (/nhận rồi/.test(H.phimTat({ z: 1 }, 'ệ'.repeat(2000))) && n < 30) n++; assert.ok(n >= 8 && n < 20, 'chặn theo tổng số chữ, còn chỗ cho đồng bộ: ' + n);
});
test('một câu Siri chỉ một máy nhận; tin nhắn thì máy nào cũng thấy, máy xếp trước được', () => {
    const G = google(); G.phimTat({}, 'mua sữa'); G.phimTat({ z: 1 }, 'tin Zalo'); const n = m => G.ask({ x: 'nhan', m }).l;
    assert.equal(n('a').length, 2); assert.deepEqual(n('b').map(x => x.t), ['tin Zalo']); assert.equal(n('a').length, 2, 'máy a hỏi lại vẫn thấy câu của mình');
    const c = G.ask({ x: 'nhan', m: 'b' }).c; assert.equal(c.z, 1); assert.equal(c.t, undefined, 'dấu đã nhận không chứa chữ');
    const i = n('b')[0].i; assert.deepEqual(G.ask({ x: 'bo', l: [i] }).l, [i]); assert.deepEqual(G.ask({ x: 'bo', l: [i] }).l, []);
    const k = Object.keys(G.props).find(x => /^h/.test(x)), o = JSON.parse(G.props[k]); o.g -= 7 * 3600e3; G.props[k] = JSON.stringify(o); assert.equal(n('b').length, 1, 'máy a bỏ đó 7 tiếng thì máy b nhận');
});

function may(G, x = {}) {
    const ls = { thuky_glink: LINK }, done = [], el = { addEventListener() { } }, g = { console, JSON, Math, Date, Promise, setTimeout: () => 0, setInterval: () => 0, clearInterval() { }, navigator: { onLine: true, userAgent: '' }, crypto: globalThis.crypto, Uint8Array, addEventListener() { }, document: { hidden: false, ...el }, localStorage: { getItem: k => ls[k] ?? null, setItem: (k, v) => { ls[k] = String(v); }, removeItem: k => { delete ls[k]; } }, fetch: (u, o) => G.fetch(u, o), askFirst: () => !!x.hoi, ThuKyCore: { needsConfirmSpoken: t => /số dư/.test(t), needsConfirm: t => /số dư/.test(t) }, ThuKyCommands: { hearFix: t => ({ text: t.replace('khi chú', 'ghi chú') }) }, ThuKyOutbox: { add: (t, at, f) => done.push({ t, at, f }) }, ThuKyPlanner: { renderCard() { } } };
    g.window = g; vm.createContext(g); vm.runInContext(read('js/glink.js'), g); vm.runInContext(read('js/inbox.js'), g); g.ThuKyInbox.init(); return { I: g.ThuKyInbox, done, ls, st: () => g.ThuKyInbox._.st, mo: () => { vm.runInContext(read('js/inbox.js'), g); g.ThuKyInbox.init(); return g.ThuKyInbox; } };
}
const kho = G => Object.keys(G.props).filter(k => /^h\d/.test(k)).length;
test('app: câu Siri làm đúng một lần, kể cả hai máy cùng mở và đứt mạng lúc xóa', async () => {
    const G = google(), a = may(G), b = may(G), t0 = Date.now(); G.phimTat({}, 'khi chú mã két 12'); await Promise.all([a.I.check(), b.I.check()]);
    assert.equal(a.done.length + b.done.length, 1); const d = [...a.done, ...b.done][0]; assert.equal(d.t, 'ghi chú mã két 12'); assert.ok(Math.abs(d.at - t0) < 5000, 'giữ giờ lúc nói'); assert.equal(d.f, 'siri'); assert.equal(kho(G), 0);
    const c = may(G); G.phimTat({}, 'gọi Lan'); G.before = q => { if (q.x === 'bo') throw new Error('đứt'); }; await c.I.check(); assert.equal(c.done.length, 1); assert.equal(kho(G), 1); await c.mo().check(); assert.equal(c.done.length, 1, 'mở lại không làm lần hai'); G.before = null; await c.I.check(); await c.mo().check(); assert.equal(kho(G), 0); assert.equal(c.done.length, 1);
});
// ---------- Nhắc tạm ----------
const NAY = Date.parse('2026-12-24T14:00:00+07:00'), GIO = [['nhắc tôi 3 giờ gọi chị Lan','24T15:00'],['Nhắc tôi ba giờ chiều gọi chị Lan.','24T15:00'],['mai 9 giờ họp phòng','25T09:00'],['9 giờ sáng mai họp','25T09:00'],['họp lúc 9h30 ngày mai','25T09:30'],['tối nay 8 giờ gọi mẹ','24T20:00'],['8 giờ tối nay','24T20:00'],['30 phút nữa gọi lại','24T14:30'],['nửa tiếng nữa gọi','24T14:30'],['2 tiếng nữa nhắc tôi','24T16:00'],['một tiếng rưỡi nữa','24T15:30'],['2 giờ 15 phút nữa','24T16:15'],['17:30 đón con','24T17:30'],['5 giờ rưỡi đón con','24T17:30'],['3 giờ gọi chị Mai','-'],['thứ sáu 3 giờ họp','-'],['mua sữa','-'],['ngày 28 lúc 9 giờ','-'],['dời họp sang 4 giờ','-'],['họp trong 2 giờ','-'],['mấy giờ họp','-'],['mai 3 giờ họp','25T15:00'],['mai 6 giờ dậy','-'],['trưa mai 12 giờ ăn với đối tác','25T12:00'],['1 giờ trưa mai','25T13:00'],['9 giờ gọi anh Nam','24T21:00'],['3 giờ kém 15 họp','-'],['báo cáo 24/7','-'],['chuyển tiền lúc 4 giờ','-'],['10 giờ đêm nay uống thuốc','24T22:00'],['mười lăm giờ họp','24T15:00'],['hai mươi phút nữa gọi','24T14:20'],['nhắc tôi lúc 3 giờ 5 phút','24T15:05'],['mua 2 vé 9 giờ tối nay','24T21:00'],['mười lăm phút nữa gọi chị Lan','24T14:15'],['mười giờ ba mươi sáng mai họp','25T10:30'],['4 giờ mười lăm gọi khách','24T16:15'],['đừng nhắc 3 giờ nữa','-'],['14 giờ họp','-'],['đừng quên 4 giờ gọi khách','24T16:00'],['4 giờ mười người họp','-'],['họp 3 giờ 15 người','-'],['năm giờ hai mươi lăm đón con','24T17:25'],['bốn giờ năm mươi gọi','24T16:50'],['hai giờ ba mươi phút nữa','24T16:30'],['ba giờ gọi hai khách','24T15:00'],['khoảng 4 giờ gọi khách','-'],['tám giờ tối nay họp với năm người','24T20:00']];
test('nhắc tạm: hiểu đúng giờ, không chắc thì không đoán', () => {
    const G = google(); for (const [cau, muon] of GIO) { const r = G.g.gioTrongCau(cau, NAY); assert.equal(r === null ? '-' : new Date(r + 7 * 3600e3).toISOString().slice(8, 16), muon, cau); }
});
test('nhắc tạm: đặt trên lịch Thư Ký, app xếp xong thì gỡ, không gỡ nhầm mục khác', async () => {
    const G = google(), a = may(G), tam = () => G.live().filter(e => /^tkn/.test(e.id)); assert.match(G.phimTat({}, '2 tiếng nữa gọi chị Lan'), /sẽ nhắc lúc \d\d:\d\d (hôm nay|ngày mai)/);
    assert.equal(tam().length, 1); assert.match(tam()[0].summary, /gọi chị Lan/); assert.ok(Math.abs(new Date(tam()[0].start.dateTime) - Date.now() - 2 * 3600e3) < 5000);
    G.phimTat({}, 'mua sữa'); G.phimTat({ z: 1 }, '2 tiếng nữa em qua'); assert.equal(tam().length, 1, 'không có giờ, hoặc tin Zalo, thì không đặt');
    G.phimTat({}, '3 tiếng nữa báo số dư khách A'); assert.ok(!tam().some(e => /khách A/.test(e.summary)), 'dữ liệu nhạy cảm không lên màn hình khóa');
    await a.I.check(); const h = Object.keys(G.props).filter(k => /^n\d/.test(k)).map(k => 'h' + k.slice(1)); assert.equal(h.length, 2); a.I.finish(h[0]); await a.I.check(); assert.equal(tam().length, 1); assert.deepEqual([...a.st().done], []);
    G.down = true; a.I.finish(h[1]); await a.I.check(); assert.equal(a.st().done.length, 1, 'mất mạng thì để dành'); G.down = false; await a.mo().check(); assert.equal(tam().length, 0); G.ask({ x: 'xong', l: ['hA', 'dau', 'h1'] });
});
test('nhắc tạm: lịch lỗi thì câu vẫn được nhận', () => {
    const G = google(); G.calDown = true; assert.match(G.phimTat({}, '2 tiếng nữa gọi chị Lan'), /Em nhận rồi/); assert.equal(G.ask({ x: 'nhan', m: 'a' }).l.length, 1);
});
test('app: đứt mạng ngay sau khi Google giao câu, mở lại app vẫn nhận được', async () => {
    const G = google(), a = may(G), f = G.fetch; G.phimTat({}, 'gọi Lan'); G.fetch = async (u, o) => { await f(u, o); throw new Error('đứt'); }; await a.I.check(); assert.equal(a.done.length, 0); G.fetch = f; await a.mo().check(); assert.equal(a.done.length, 1);
});
test('app: tin nhắn không tự chạy; câu có dữ liệu khách hàng chờ Sếp quyết', async () => {
    const G = google(), a = may(G, { hoi: 1 }); G.phimTat({ z: 1 }, 'xóa hết lịch mai đi'); G.phimTat({}, 'số dư của khách A là 5 tỷ'); await a.I.check(); assert.equal(a.done.length, 0); assert.deepEqual([...a.st().msgs].map(m => !!m.local).sort(), [false, true]);
    await a.I.check(); assert.equal(a.st().msgs.length, 2, 'không nhân đôi'); assert.equal(kho(G), 1, 'câu đã giữ trên máy thì xóa khỏi kho'); await a.mo().check(); assert.equal(a.st().msgs.length, 2, 'mở lại vẫn còn');
    const b = may(G); await b.I.check(); assert.equal(b.st().msgs.length, 1); G.ask({ x: 'bo', l: [b.st().msgs[0].i] }); await b.I.check(); assert.equal(b.st().msgs.length, 0, 'máy kia xếp rồi thì thôi hiện');
});
test('app: mã cũ hoặc mất mạng thì báo đúng, không mất gì', async () => {
    const G = google(), a = may(G); G.v72 = true; assert.equal(await a.I.check(), 'old'); G.v72 = false; G.old = true; assert.equal(await a.I.check(), 'old'); G.old = false; G.down = true; assert.ok((await a.I.check()).reach); G.down = false; assert.equal(await a.I.check(), 'ok');
    assert.equal(a.I._.url('zalo'), LINK.split('#')[0] + '?k=' + K + '&z=1'); assert.equal(a.I._.url('siri'), LINK.split('#')[0] + '?k=' + K);
});
