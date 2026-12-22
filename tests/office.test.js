const test = require('node:test'), assert = require('node:assert'), O = require('../js/office.js');
const D = '2026-12-22';   // thứ Ba
const T = (id, title, x = {}) => ({ id, title, status: 'todo', priority: 'medium', dueDate: '', rescheduleCount: 0, ...x });
const G = (id, title, assignee, dueDate, x = {}) => ({ id, title, assignee, dueDate, status: 'waiting', remindCount: 0, ...x });
const E = (id, title, time, x = {}) => ({ id, title, date: D, time, duration: 60, location: '', ...x });
const base = x => ({ events: [], tasks: [], delegations: [], notes: [], contacts: [], date: D, now: '08:00', top: [], ...x });

test('lời hứa quá hạn đứng đầu việc chính và là rủi ro số một', () => {
    const b = O.brief(base({ tasks: [T('a', 'Tập thể dục', { dueDate: '2026-12-10' }), T('b', 'Gửi bản thuyết trình', { dueDate: '2026-12-21', promisedTo: 'Lan' }), T('c', 'Mua hoa', { dueDate: D })], delegations: [G('d', 'Nộp số liệu', 'Hùng', '2026-12-01')], events: [E('e', 'Họp nhóm', '09:00'), E('f', 'Họp khác', '09:30')] }));
    assert.equal(b.top[0].id, 'b'); assert.equal(b.risk.kind, 'promise'); assert.match(b.risk.text, /Lan.*trễ 1 ngày/);
});
test('rủi ro theo thứ tự: trùng giờ, quá sức, người khác trễ, việc trễ, không có gì', () => {
    const late = { tasks: [T('a', 'X', { dueDate: '2026-12-20' })], delegations: [G('d', 'Nộp số liệu', 'Hùng', '2026-12-19', { remindCount: 2 })] };
    assert.equal(O.risk(base({ ...late, events: [E('e', 'A', '09:00'), E('f', 'B', '09:30')] })).kind, 'overlap');
    assert.equal(O.risk(base({ ...late, events: [E('e', 'A', '08:00', { duration: 400 })] })).kind, 'load');
    assert.match(O.risk(base(late)).text, /Hùng.*trễ 3 ngày, đã nhắc 2 lần/); assert.equal(O.risk(base({ tasks: late.tasks })).kind, 'task'); assert.equal(O.risk(base({})), null);
    assert.equal(O.risk(base({ now: '11:00', events: [E('e', 'A', '09:00'), E('f', 'B', '09:30')] })), null, 'họp đã qua thì không báo trùng');
});
test('mỗi lần giao ban chỉ hỏi một câu', () => {
    assert.equal(O.brief(base({ tasks: [T('a', 'Dọn kho', { rescheduleCount: 4 })], delegations: [G('d', 'Y', 'Hùng', '2026-12-01', { remindCount: 5 })] })).question.kind, 'stale');
    assert.equal(O.brief(base({ delegations: [G('d', 'Y', 'Hùng', '2026-12-01', { remindCount: 3 })] })).question.kind, 'stuck');
    assert.equal(O.brief(base({ tasks: [T('a', 'X', { dueDate: D })] })).question.kind, 'plan'); assert.equal(O.brief(base({ tasks: [T('a', 'X', { dueDate: D })], top: ['a'] })).question, null);
});
test('giao ban đọc dưới 1 phút, kể cả tên việc rất dài', () => {
    const long = 'Chuẩn bị toàn bộ tài liệu trình bày cho buổi họp tổng kết cuối năm của phòng và gửi trước cho mọi người đọc';
    const s = O.briefText(O.brief(base({ events: [E('e', long, '09:00')], tasks: [1, 2, 3, 4].map(i => T('t' + i, long + i, { dueDate: D, promisedTo: 'Lan', rescheduleCount: 3 })) })), { you: 'Sếp' });
    assert.ok(s.split(/\s+/).length <= 150, s.split(/\s+/).length + ' chữ'); assert.match(s, /^Chào buổi sáng Sếp\./);
});
test('việc Mật không lộ tên trong lời nói', () => {
    const s = O.briefText(O.brief(base({ events: [E('e', 'Gặp bí mật', '09:00', { isConfidential: true })], tasks: [T('a', 'Chuyện riêng', { dueDate: '2026-12-01', isConfidential: true, rescheduleCount: 3 })] })));
    assert.ok(!/bí mật|chuyện riêng/i.test(s), s); assert.match(s, /một việc Mật/);
});
test('ngày trống vẫn nói rõ', () => { assert.match(O.briefText(O.brief(base({}))), /không có cuộc họp nào trong Thư Ký.*Không có việc nào gấp/); assert.match(O.briefText(O.brief(base({ now: '15:00', events: [E('e', 'A', '09:00')] })), { now: '15:00' }), /buổi chiều.*đã xong/); });

const MIN = '**Kết luận:**\n- Chọn phương án hai\n- Lan gửi báo giá trước thứ Sáu\n\n**Nội dung chính**\n- Bàn về ngân sách\n**Vấn đề còn mở**\n- Chưa rõ địa điểm';
const N = (id, title, date, x = {}) => ({ id, title, content: MIN, tags: 'Biên bản', meeting: { title, date, eventId: 'old' + id }, ...x });
test('lấy đúng phần Kết luận trong biên bản, nhiều kiểu trình bày', () => {
    assert.deepEqual(O.conclusion(MIN), ['Chọn phương án hai', 'Lan gửi báo giá trước thứ Sáu']);
    assert.deepEqual(O.conclusion('## 1. Kết luận\n1. A\n2. B\n## Nội dung chính\nC'), ['A', 'B']); assert.deepEqual(O.conclusion('Kết luận: làm luôn trong tuần\nVấn đề còn mở\n- X'), ['làm luôn trong tuần']);
    assert.deepEqual(O.conclusion('đọc nguyên văn dòng một\ndòng hai\ndòng ba\ndòng bốn'), ['đọc nguyên văn dòng một', 'dòng hai', 'dòng ba']); assert.deepEqual(O.conclusion(''), []);
});
test('hỏi "họp hôm thứ hai chốt gì" tìm đúng biên bản', () => {
    const ns = [N('1', 'Họp dự án thư viện', '2026-12-21'), N('2', 'Họp nhóm', '2026-12-21'), N('3', 'Họp dự án thư viện', '2026-12-14')];
    assert.deepEqual(O.findMinutes('họp dự án thư viện hôm thứ hai chốt gì, xong tới đâu', ns, D).map(n => n.id), ['1']); assert.deepEqual(O.findMinutes('họp hôm thứ hai chốt gì', ns, D).map(n => n.id).sort(), ['1', '2']);
    assert.deepEqual(O.findMinutes('họp thư viện chốt gì', ns, D).map(n => n.id), ['1', '3']); assert.deepEqual(O.findMinutes('họp vừa rồi chốt gì', ns, D).length, 1);
    assert.deepEqual(O.findMinutes('họp Fed hôm thứ hai kết luận gì', ns, D), [], 'chuyện ngoài thì để AI trả lời'); assert.deepEqual(O.findMinutes('kết luận cuộc họp là gì', ns, D), []);
});
test('hiểu ngày đã qua', () => {
    assert.equal(O.pastDate('họp hôm qua', D), '2026-12-21'); assert.equal(O.pastDate('họp thứ hai', D), '2026-12-21'); assert.equal(O.pastDate('họp thứ sáu', D), '2026-12-18'); assert.equal(O.pastDate('họp thứ ba tuần trước', D), '2026-12-15'); assert.equal(O.pastDate('họp thứ sáu tuần trước', D), '2026-12-18');
    assert.equal(O.pastDate('họp 5/12', D), '2026-12-05'); assert.equal(O.pastDate('họp 30/12', D), '2025-12-30'); assert.equal(O.pastDate('họp nhóm', D), '');
});
test('tiến độ kết luận họp đếm cả việc của Sếp lẫn việc giao', () => {
    const n = N('1', 'Họp nhóm', '2026-12-21'), p = O.progress(n, [T('a', 'Gửi thư mời', { sourceId: '1', status: 'done' }), T('z', 'Khác')], [G('d', 'Gửi báo giá', 'Lan', '2026-12-20', { sourceId: '1' }), G('g', 'Đặt phòng', 'Hùng', '2026-12-30', { sourceId: '1' })], D);
    assert.deepEqual([p.total, p.done, p.late.length], [3, 1, 1]); const s = O.minutesText(n, p); assert.match(s, /Sinh ra 3 việc, xong 1, trễ 1/); assert.match(s, /Lan: Gửi báo giá, hạn 20\/12 \(trễ\)/);
});
test('phiếu trước họp gom đúng người, không lặp mục', () => {
    const ev = E('e9', 'Họp với Lan về báo giá', '14:00'), n = N('1', 'Họp với Lan về báo giá', '2026-12-15');
    const b = O.meetingBrief(ev, base({ contacts: [{ name: 'Lan' }, { name: 'Hùng' }, { name: 'An' }], notes: [n, N('2', 'Họp nhóm', '2026-12-20')], events: [ev, E('e1', 'Cà phê với Lan', '09:00', { date: '2026-12-10' })],
        delegations: [G('d', 'Gửi báo giá', 'Lan', '2026-12-18', { sourceId: '1' }), G('d2', 'Gửi mẫu', 'Lan', '2026-12-25'), G('d3', 'Việc của Hùng', 'Hùng', '2026-12-01')], tasks: [T('a', 'Gửi hợp đồng mẫu', { promisedTo: 'Lan', dueDate: D })] }));
    assert.deepEqual(b.people, ['Lan']); assert.equal(b.prev.id, '1'); assert.deepEqual(b.left.map(x => x.r.id), ['d']); assert.deepEqual(b.owe.map(x => x.id), ['d2']); assert.deepEqual(b.mine.map(x => x.id), ['a']); assert.equal(b.last.id, 'e1');
    assert.equal(b.decide.length, 2); const s = O.meetingText(ev, b, D); assert.match(s, /Lần trước ngày 15\/12 chốt: Chọn phương án hai/); assert.match(s, /Cần chốt: hạn mới cho Gửi báo giá của Lan; trả lời Lan/);
});
test('họp chưa có gì liên quan thì nói thẳng', () => { const ev = E('e', 'Gặp đối tác mới', '14:00'), b = O.meetingBrief(ev, base({})); assert.ok(b.empty); assert.match(O.meetingText(ev, b, D), /chưa có biên bản hay việc nào liên quan/); });
test('biên bản Mật không bị đọc ra trong phiếu', () => { const ev = E('e', 'Họp nhóm', '14:00'), b = O.meetingBrief(ev, base({ notes: [N('1', 'Họp nhóm', '2026-12-15', { isConfidential: true })] })); assert.ok(!/phương án hai/.test(O.meetingText(ev, b, D))); });
