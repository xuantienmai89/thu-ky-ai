const test = require('node:test'), assert = require('node:assert'), N = require('../js/nudge.js'), R = require('../js/remind.js'), L = require('../js/local.js');
const c = { today: '2026-12-23', now: '09:10', people: ['Nguyễn Thị Lan', 'Minh', 'Hùng'], recent: false }, r = { ...c, recent: true }, u = (t, x = c) => N.understand(t, x), s = (t, x) => { const a = u(t, x); return a && a.do === 'snooze' ? `${a.date.slice(8)} ${a.time} ${a.what}`.trim() : a && a.do; };
test('hẹn nhắc lại, không cần nhắc tên việc', () => {
    for (const [t, want] of [['10 phút nữa nhắc lại', '23 09:20'], ['nhắc lại sau 10 phút', '23 09:20'], ['để chiều nhắc lại', '23 14:00'], ['mai nhắc lại', '24 08:30'], ['lát nữa nhắc lại', '23 09:40'], ['chiều nhắc lại việc gọi khách', '23 14:00 gọi khách'], ['nhắc lại anh việc ký hồ sơ lúc 3 giờ', '23 15:00 ký hồ sơ'], ['sáng mai nhắc lại việc nộp báo cáo', '24 08:30 nộp báo cáo'], ['mai nhắc anh lại nhé', '24 08:30']]) assert.equal(s(t), want, t);
});
test('vừa nhắc xong thì trả lời cụt cũng hiểu; không có lời nhắc thì để yên', () => {
    for (const [t, want] of [['10 phút nữa', '23 09:20'], ['30 phút nữa nhé', '23 09:40'], ['để chiều', '23 14:00'], ['lát nữa', '23 09:40'], ['chưa', '23 09:20'], ['thêm 15 phút', '23 09:25'], ['xong rồi', 'done'], ['anh làm rồi', 'done'], ['gọi rồi em', 'done']]) { assert.equal(s(t, r), want, t); assert.equal(u(t), null, 'không có lời nhắc: ' + t); }
});
test('nhắc lặp, thôi nhắc, hẹn hỏi người khác', () => {
    let a = u('mỗi 30 phút nhắc anh ký hồ sơ đến khi xong'); assert.deepEqual([a.do, a.every, a.what], ['loop', 30, 'ký hồ sơ']); a = u('cứ 2 tiếng nhắc anh uống nước'); assert.deepEqual([a.every, a.what], [120, 'uống nước']); a = u('nhắc anh uống thuốc 2 tiếng một lần'); assert.deepEqual([a.every, a.what], [120, 'uống thuốc']);
    assert.equal(u('cứ 15 phút nhắc anh một lần tới khi gọi xong cho Lan').what, 'gọi cho Lan'); assert.equal(u('cứ 2 phút nhắc anh uống nước'), null, 'dày quá');
    assert.equal(u('đừng nhắc anh uống nước nữa').what, 'uống nước'); assert.equal(u('thôi nhắc việc này').do, 'stop');
    a = u('thứ sáu nhắc Lan nộp báo cáo'); assert.deepEqual([a.do, a.who, a.what, a.date, a.time], ['follow', 'Nguyễn Thị Lan', 'nộp báo cáo', '2026-12-25', '08:30']); assert.equal(u('nhắc Minh mai gửi hồ sơ').date, '2026-12-24');
    assert.equal(N.followAsk('thứ sáu nhắc Lan nộp báo cáo', { ...c, people: ['Nguyễn Thị Lan', 'Trần Lan'] }), null, 'hai người tên Lan: không đoán');
});
test('hỏi hạn, hỏi việc gấp, hỏi còn nhắc gì', () => {
    const d = t => { const a = u(t); return a && [a.do, a.from || a.date, a.to]; };
    assert.deepEqual(d('việc nào sắp đến hạn'), ['due', '2026-12-23', '2026-12-30']); assert.deepEqual(d('tuần này có hạn gì'), ['due', '2026-12-23', '2026-12-27']); assert.deepEqual(d('tuần sau có việc nào đến hạn'), ['due', '2026-12-28', '2027-01-03']); assert.deepEqual(d('ngày mai có gì gấp'), ['due', '2026-12-24', '2026-12-24']);
    assert.deepEqual(d('hôm nay còn nhắc gì nữa').slice(0, 2), ['list', '2026-12-23']); assert.deepEqual(d('mai em nhắc anh những gì').slice(0, 2), ['list', '2026-12-24']);
});
test('không giành câu của phần khác', () => {
    for (const t of ['nhắc anh 3 giờ gọi Lan', 'nhắc Lan', 'nhắc lại nội dung họp hôm qua', 'nhắc anh trước 10 phút', 'mai 9h họp với Lan', 'việc nào quá hạn', '10 phút nữa nhắc anh tắt bếp', 'mỗi sáng thứ hai nhắc anh gửi báo cáo tuần', 'giao Lan làm báo cáo thứ sáu nộp', 'khách hàng nào nợ đến hạn tháng này', 'em nhắc lại giúp anh câu vừa rồi', 'lùi họp 30 phút', 'để chiều họp với Lan', 'hạn mức tín dụng của khách A là gì', 'soạn tin nhắc Lan nộp báo cáo thứ sáu']) assert.equal(u(t), null, t);
});
test('từ chỉ buổi quen dùng ở công sở', () => {
    const l = t => { const a = L.understand(t, c)?.act; return a && `${(a.dueDate || a.date).slice(8)} ${a.deadline || a.time || ''}`.trim() + ' ' + a.title; };
    for (const [t, want] of [['nhắc anh đầu giờ chiều gọi Lan', '23 13:30 Gọi Lan'], ['cuối giờ nhắc anh gửi mail', '23 16:45 Gửi mail'], ['trưa nhắc anh gọi Lan', '23 12:00 Gọi Lan'], ['lát nữa nhắc anh gọi Lan', '23 09:40 Gọi Lan'], ['nhắc anh sau 1 tuần xem lại hồ sơ', '30 Xem lại hồ sơ'], ['đầu giờ sáng mai họp với Lan', '24 08:00 Họp với Lan'], ['cuối ngày mai nhắc anh khóa sổ', '24 16:45 Khóa sổ']]) assert.equal(l(t), want, t);
    assert.equal(L.understand('nhắc anh làm báo cáo cuối ngày', c).act.title, 'Làm báo cáo cuối ngày', '"báo cáo cuối ngày" là tên việc');
});
// ---------- Mốc nhắc ----------
const at = (h, m, d = 23) => new Date(2026, 11, d, h, m).getTime(), t = (o = {}) => ({ id: 't', title: 'Ký hồ sơ', status: 'todo', dueDate: '2026-12-23', deadline: '09:00', createdAt: '2026-12-22T01:00:00Z', ...o }), fire = (o, h, m) => R.due({ tasks: [t(o)], now: at(h, m) }).map(x => x.text);
test('nhắc lại đúng giờ đã hẹn, và không nhắc trùng kiểu cũ', () => {
    assert.deepEqual(fire({}, 9, 30), ['Nhắc lại: Ký hồ sơ hẹn 09:00, em chưa thấy báo xong']); assert.deepEqual(fire({ snooze: '2026-12-23T09:40' }, 9, 30), []); assert.deepEqual(fire({ snooze: '2026-12-23T09:40' }, 9, 40), ['Sếp hẹn em nhắc lại: Ký hồ sơ']); assert.deepEqual(fire({ snooze: '2026-12-23T09:40', status: 'done' }, 9, 40), []);
    assert.deepEqual(fire({ deadline: '', snooze: '2026-12-23T14:00' }, 14, 1), ['Sếp hẹn em nhắc lại: Ký hồ sơ']); assert.ok(!/Ký/.test(fire({ snooze: '2026-12-23T09:40', isConfidential: true }, 9, 40)[0]));
    const d = R.due({ delegations: [{ id: 'd', title: 'Làm tờ trình', assignee: 'Lan', status: 'waiting', snooze: '2026-12-23T14:00' }], now: at(14, 0) }); assert.equal(d[0].text, 'Đến lúc hỏi lại Lan: Làm tờ trình');
});
test('nhắc lặp: đều đặn, tối đa tới 22:00, dừng khi xong hoặc bảo thôi', () => {
    assert.deepEqual(fire({ loop: 30 }, 9, 30), ['Nhắc lần 2: Ký hồ sơ, em chưa thấy báo xong']); assert.deepEqual(fire({ loop: 30 }, 10, 0), ['Nhắc lần 3: Ký hồ sơ, em chưa thấy báo xong']); assert.deepEqual(fire({ loop: 30, quiet: true }, 9, 30), []); assert.deepEqual(fire({ loop: 30, status: 'done' }, 9, 30), []);
    const l = R.repeats('T', t({ loop: 60 })); assert.equal(l.length, 13); assert.equal(new Date(l.at(-1).at).getHours(), 22); assert.equal(R.repeats('T', t({ loop: 2 })).length, 0);
});
test('mở app sau lúc vắng: mỗi việc kể một lần, việc xong thì thôi', () => {
    const m = R.missed({ tasks: [t({ loop: 30 }), t({ id: 'b', deadline: '08:00', status: 'done' }), t({ id: 'c', deadline: 'trong tuần' })], from: at(7, 0), to: at(11, 0) }); assert.equal(m.length, 1); assert.deepEqual([m[0].time, m[0].rec.id], ['11:00', 't']);
});
test('danh sách sẽ nhắc trong ngày: đúng thứ tự, có cả việc giao', () => {
    const l = R.upcoming({ events: [{ id: 'e', title: 'Họp', date: '2026-12-23', time: '10:00' }], tasks: [t({ deadline: '15:00' })], delegations: [{ id: 'd', title: 'Làm tờ trình', assignee: 'Lan', status: 'waiting', snooze: '2026-12-23T14:00' }], from: at(9, 10), to: at(23, 59), lead: 15 });
    assert.deepEqual(l.map(x => x.time), ['09:45', '10:00', '14:00', '14:00', '15:00', '15:30']); assert.ok(l.some(x => /hỏi lại Lan/.test(x.text)));
});
test('tìm việc theo tên: đủ mọi chữ, bỏ việc xong và lịch đã qua', () => {
    const d = { tasks: [{ id: 1, title: 'Gọi khách Hải Phát', status: 'todo' }, { id: 2, title: 'Gọi khách', status: 'done' }], delegations: [{ id: 3, title: 'Tờ trình Hải Phát', assignee: 'Lan', status: 'waiting' }], events: [{ id: 4, title: 'Họp Hải Phát', date: '2026-12-22', time: '09:00' }], now: '2026-12-23T09:10' };
    assert.deepEqual(N.match('gọi khách', d).map(x => x.r.id), [1]); assert.deepEqual(N.match('hải phát', d).map(x => x.r.id), [1, 3]); assert.deepEqual(N.match('việc này', d), []);
});
test('nhắc trước hạn, nhắc người khác, báo khi họ xong', () => {
    assert.deepEqual(u('nhắc anh trước hạn 3 ngày việc nộp báo cáo'), { do: 'before', lead: 4320, what: 'nộp báo cáo' }); assert.deepEqual(u('nhắc trước hạn nộp báo cáo 1 tuần'), { do: 'before', lead: 10080, what: 'nộp báo cáo' }); assert.equal(u('nhắc Lan nộp báo cáo').do, 'urge'); assert.equal(u('nhắc anh khi nào Lan nộp báo cáo').do, 'watch'); assert.equal(u('chiều mai hỏi lại Lan vụ khách mới').do, 'follow');
    for (const t of ['nhắc anh gọi Lan trước 5 giờ', 'trước hạn 3 ngày thì làm gì', 'nhắc Lan', 'có tin gì quan trọng không', 'nên nhắc nợ khách thế nào cho khéo']) assert.equal(u(t), null, t);
});
