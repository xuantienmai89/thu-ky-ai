// Chuông nhắc: danh sách mốc nhắc, giấy thông hành ký sẵn, câu nói, và đúng đoạn mã Apps Script app đưa cho Sếp.
const test = require('node:test'), assert = require('node:assert'), B = require('../js/bell.js'), R = require('../js/remind.js'), { google } = require('./fake-google.js');
const T = (h, m, d = 23) => new Date(2026, 11, d, h, m).getTime(), D = '2026-12-23', hm = t => { const d = new Date(t); return `${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const plan = o => R.plan({ from: T(8, 0), to: T(23, 0, 28), ...o });

test('mốc nhắc ngoài app: cùng mã, cùng lời với lời nhắc trong app', () => {
    const e = { id: 'e1', title: 'Họp với Lan', date: D, time: '10:00', duration: 60, location: 'Phòng 3' }, t = { id: 't1', title: 'Gọi Hùng', status: 'todo', dueDate: D, deadline: '15:00', createdAt: '2026-12-20T00:00:00Z' };
    const l = plan({ events: [e], tasks: [t] }); assert.deepEqual(l.map(x => hm(x.at) + ' ' + x.text), ['23 09:45 Còn 15 phút: Họp với Lan — Phòng 3', '23 10:00 Đến giờ (10:00): Họp với Lan — Phòng 3', '23 14:00 Còn 60 phút: Gọi Hùng', '23 15:00 Đến giờ (15:00): Gọi Hùng', '23 15:30 Nhắc lại: Gọi Hùng hẹn 15:00, em chưa thấy báo xong']);
    for (const x of l) assert.ok(R.due({ events: [e], tasks: [t], now: x.at + 20e3 }).some(y => y.key === x.key && y.text.replace(/\d+ phút/, '') === x.text.replace(/\d+ phút/, '')), x.key);
    assert.deepEqual(plan({ events: [e], from: T(9, 45) }).map(x => hm(x.at)), ['23 10:00']);
});
test('mốc nhắc ngoài app: nhắc lặp, hẹn lại, việc xong, mục Mật', () => {
    const t = { id: 't', title: 'Ký hồ sơ', status: 'todo', dueDate: D, deadline: '20:00', loop: 30, createdAt: '2026-12-20T00:00:00Z' }; assert.deepEqual(plan({ tasks: [t], from: T(19, 30) }).map(x => hm(x.at)), ['23 20:00', '23 20:30', '23 21:00', '23 21:30', '23 22:00']);
    assert.deepEqual(plan({ tasks: [{ ...t, status: 'done' }] }), []); assert.deepEqual(plan({ delegations: [{ id: 'd', title: 'Tờ trình', assignee: 'Lan', status: 'waiting', dueDate: '2027-01-20', snooze: '2026-12-23T16:30' }] }).map(x => x.text), ['Đến lúc hỏi lại Lan: Tờ trình']);
    const s = JSON.stringify(plan({ events: [{ id: 'x', title: 'Thưởng Tết', isConfidential: true, date: D, time: '10:00', location: 'P9' }, { id: 'y', title: 'Lương', isConfidential: true, date: '2026-12-25', allDay: true }], tasks: [{ id: 'z', title: 'Giảm biên chế', isConfidential: true, status: 'todo', dueDate: D }], delegations: [{ id: 'w', title: 'Bí mật', assignee: 'Lan', isConfidential: true, status: 'waiting', dueDate: D }] })); assert.ok(!/Thưởng|Lương|biên chế|Bí mật|P9/.test(s), s); assert.match(s, /một lịch Mật/);
});
test('mốc nhắc ngoài app: cả ngày và việc không có giờ', () => {
    assert.deepEqual(plan({ events: [{ id: 'a', title: 'Hội nghị', date: '2026-12-25', allDay: true }] }).map(x => hm(x.at) + ' ' + x.text), ['24 20:00 Mai, cả ngày: Hội nghị']);
    const l = plan({ tasks: [{ id: 'a', title: 'Báo cáo', status: 'todo', dueDate: D }, { id: 'b', title: 'Nộp thuế', status: 'todo', dueDate: D }], delegations: [{ id: 'c', title: 'Tờ trình', assignee: 'Lan', status: 'waiting', dueDate: D }] }); assert.deepEqual(l.map(x => hm(x.at) + ' ' + x.text), ['23 08:30 Hôm nay đến hạn: Báo cáo, Nộp thuế. Cần hỏi lại Lan: Tờ trình']);
    assert.equal(plan({ tasks: Array.from({ length: 300 }, (_, i) => ({ id: 't' + i, title: 'V' + i, status: 'todo', dueDate: D, deadline: '15:00', createdAt: '2026-12-20T00:00:00Z' })) }).length, 200);
});
test('giấy thông hành: đủ 14 ngày, chữ ký đúng, lúc nào cũng có tờ còn hạn dưới 24 giờ', async () => {
    const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']), now = T(9, 0), l = await B.tokens(b => crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k.privateKey, b), { aud: 'https://web.push.apple.com', sub: 'https://xuantienmai89.github.io/thu-ky-ai/', now });
    for (const [exp, t] of [l[0], l.at(-1)]) { const [h, b, s] = t.split('.'); assert.deepEqual(JSON.parse(Buffer.from(h, 'base64url')), { typ: 'JWT', alg: 'ES256' }); assert.deepEqual(JSON.parse(Buffer.from(b, 'base64url')), { aud: 'https://web.push.apple.com', exp, sub: 'https://xuantienmai89.github.io/thu-ky-ai/' }); assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k.publicKey, Buffer.from(s, 'base64url'), new TextEncoder().encode(h + '.' + b))); }
    for (let m = 0; m < 14 * 1440; m += 7) { const s = now / 1000 + m * 60, v = l.filter(x => x[0] > s + 300 && x[0] - s < 86400)[0]; assert.ok(v, 'phút ' + m); }
    assert.ok(Buffer.byteLength(JSON.stringify({ e: 'https://web.push.apple.com/' + 'Q'.repeat(300), p: 'B'.repeat(87), n: 'chung', t: l })) < 9000, 'vừa một ô 9 KB');
});
test('gói lời nhắc cho máy kia: vừa một ô, mở ra đúng', async () => {
    const l = Array.from({ length: 200 }, (_, i) => ({ at: T(9, 0) + i * 6e5, key: `E|e${Math.sin(i)}|x|${i}`, text: 'Còn 15 phút: Họp ' + Math.cos(i).toString(36) })), s = await B.pack(l); assert.ok(s.length <= 8800 && s[0] === 'g');
    const back = JSON.parse(await new Response(new Blob([Buffer.from(s.slice(1), 'base64')]).stream().pipeThrough(new DecompressionStream('gzip'))).text()); assert.ok(back.length > 60); assert.deepEqual(back[0], [T(9, 0) / 6e4, l[0].key, l[0].text]); assert.equal((await B.pack([])).length > 1, true);
});
test('đoạn mã: canh giờ, gõ cửa đúng phút, không kèm nội dung, mỗi mốc một lần', () => {
    let now = T(9, 0) + 31e3; const G = google(); G.nay = () => now; const s = now / 1000, may = (e, n) => ({ e, p: 'KHOA-CONG-KHAI', n, t: [[s + 72000, 'jwt1'], [s + 144000, 'jwt2']] }), P = 'https://web.push.apple.com/abc';
    let r = G.ask({ x: 'chuong', d: 'dt1', n: 'chung', may: may(P, 'chung'), g: [T(9, 45), T(10, 0)].map(t => t / 6e4), b: 'jxx' }); assert.ok(r.ok && r.co); assert.equal(G.hen.length, 1); assert.equal(G.hen[0].n, 1); G.ask({ x: 'chuong', d: 'dt1', n: 'chung', may: may(P, 'chung') }); assert.equal(G.hen.length, 1, 'không đặt hai đồng hồ');
    for (let i = 0; i < 70; i++) { G.phut(); now += 6e4; }
    assert.deepEqual(G.go.map(x => hm(x.at)), ['23 09:44', '23 09:59']); assert.ok(G.go.every(x => Math.abs(x.at - [T(9, 45), T(10, 0)][G.go.indexOf(x)]) <= 30e3)); const g = G.go[0]; assert.equal(g.u, P); assert.equal(g.payload, ''); assert.equal(g.headers.Authorization, 'vapid t=jwt1, k=KHOA-CONG-KHAI'); assert.equal(g.headers.Urgency, 'high'); assert.ok(+g.headers.TTL > 0);
    r = G.ask({ x: 'chuong', d: 'dt1' }); assert.ok(now - r.r < 9e4 && /^201 /.test(r.s)); assert.equal(G.ask({ x: 'bao', d: 'dt1' }).b, 'jxx'); assert.equal(G.locked, 0);
    G.ask({ x: 'chuong', d: 'dt1', n: 'chung', g: [T(10, 0) / 6e4] }); G.phut(); assert.equal(G.go.length, 2, 'gửi lại mốc cũ thì không kêu nữa');
});
test('đoạn mã: hai máy, máy tắt, máy đã gỡ app, giấy hết hạn, đồng hồ ngưng lâu', () => {
    let now = T(9, 0); const G = google(); G.nay = () => now; const s = now / 1000, t = [[s + 72000, 'j1'], [s + 144000, 'j2']], m = (e, n) => ({ e: 'https://fcm.googleapis.com/' + e, p: 'k', n, t }), at = (...x) => x.map(y => y / 6e4), den = () => G.go.splice(0).map(x => x.u.split('/').pop()).sort().join();
    G.ask({ x: 'chuong', d: 'dt1', n: 'chung', may: m('dt', 'chung'), g: at(T(10, 0), T(11, 0), T(16, 0)) }); G.ask({ x: 'chuong', d: 'pc1', n: 'chung', may: m('pc', 'chung') }); G.ask({ x: 'chuong', d: 'le1', n: 'le1', may: m('le', 'le1'), g: at(T(10, 30)) });
    now = T(10, 0); G.phut(); assert.equal(den(), 'dt,pc', 'mốc chung: cả hai máy, máy lẻ không kêu'); now = T(10, 30); G.phut(); assert.equal(den(), 'le');
    G.ask({ x: 'chuong', d: 'pc1', may: null }); G.dich = () => 410; now = T(11, 0); G.phut(); assert.equal(den(), 'dt'); assert.ok(!G.ask({ x: 'chuong', d: 'dt1' }).co, 'địa chỉ chết thì bỏ, app sẽ đăng ký lại'); G.dich = () => 201;
    G.ask({ x: 'chuong', d: 'dt1', n: 'chung', may: m('dt', 'chung') }); now = T(21, 0); G.phut(); assert.equal(den(), '', 'mốc đã qua hơn 4 tiếng thì thôi'); now = T(21, 1); G.phut(); assert.equal(den(), '');
    now = T(9, 0) + 20 * 36e5; G.ask({ x: 'thu', d: 'dt1' }); assert.equal(G.go.splice(0)[0].headers.Authorization, 'vapid t=j2, k=k', 'tờ sắp hết hạn thì dùng tờ sau'); now = T(9, 0) + 3 * 864e5; assert.equal(G.ask({ x: 'thu', d: 'dt1' }).s, 0, 'hết giấy thì không gửi');
    G.ask({ x: 'chuong', d: 'dt1', may: null }); G.ask({ x: 'chuong', d: 'le1', may: null }); assert.equal(G.hen.length, 0, 'không còn máy nào thì tắt đồng hồ'); assert.deepEqual(G.ask({ x: 'chuong', d: '../x', may: null }), { loi: 'may' }); assert.deepEqual(G.ask({ x: 'thu', d: 'lama' }), { s: 0 });
    G.thieuQuyen = true; assert.match(G.ask({ x: 'chuong', d: 'dt1', may: null }).e, /permissions are not sufficient/); assert.equal(G.locked, 0);
});
test('câu nói về chuông', () => {
    const u = s => B.understand(fold(s));
    for (const s of ['nhắc lịch k thấy có cảnh báo nhỉ', 'Thư ký k nhắc lịch?', 'sao không thấy nhắc lịch', 'sao em không nhắc anh', 'chuông không kêu', 'không nghe tiếng chuông', 'sao ko thấy thông báo gì', 'điện thoại không thấy thông báo', 'tới giờ mà không thấy nhắc']) assert.ok(['why', 'open'].includes(u(s)) || /tới giờ/.test(s), s + ' → ' + u(s));
    for (const s of ['thử chuông', 'thử chuông đi em', 'kiểm tra nhắc lịch', 'bật thông báo', 'cài chuông nhắc', 'thử cảnh báo', 'bật thông báo khi khóa máy']) assert.equal(u(s), 'open', s);
    for (const s of ['tắt chuông', 'tắt chuông đi em', 'tắt tiếng chuông nhắc']) assert.equal(u(s), 'mute', s); for (const s of ['bật chuông', 'bật lại chuông nhắc', 'mở chuông lên']) assert.equal(u(s), 'unmute', s);
    for (const s of ['thông báo cho Lan mai không họp', 'nhắc anh gọi Lan', 'nhắc anh 3 giờ họp', 'không nhắc việc ký hồ sơ nữa', 'thôi nhắc', 'mai có lịch gì', 'soạn thông báo nghỉ Tết', 'nhắc lịch họp cho Minh', 'mở nhạc', 'báo cáo tuần này chưa có', 'Lan không báo lại', 'thử nhắc Lan nộp báo cáo', 'cài lịch họp 9 giờ mai', 'hôm nay không có lịch họp nào à', 'bật thông báo lúc 9 giờ họp với Lan']) assert.equal(u(s), '', s + ' → ' + u(s));
});
