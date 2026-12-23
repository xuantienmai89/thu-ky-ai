const test = require('node:test'), assert = require('node:assert'), S = require('../js/scout.js');
const date = '2026-12-23', now = '10:00', E = (title, d, time, x = {}) => ({ id: title + d + time, title, date: d, time, duration: 60, location: '', ...x });   // thứ Tư
const kinds = d => S.scan({ date, now, ...d }).map(x => x.kind).filter(k => k !== 'moon');
test('tên lịch mâu thuẫn với ngày giờ', () => {
    for (const e of [E('Họp thứ sáu với Lan', '2026-12-24', '09:00'), E('Ăn sáng với thầy', '2026-12-24', '19:00'), E('Ăn tối gia đình', '2026-12-24', '07:00'), E('Hội nghị ngày 25/12', '2026-12-24', '09:00')]) assert.ok(S.mismatch(e), e.title);
    for (const e of [E('Họp thứ năm với Lan', '2026-12-24', '09:00'), E('Ăn sáng với thầy', '2026-12-24', '07:00'), E('Thư tư vấn khách hàng', '2026-12-24', '09:00'), E('Họp lần thứ hai', '2026-12-24', '09:00'), E('Hoàn thành 3/4 dự án', '2026-12-24', '09:00'), E('Họp phiên thứ ba', '2026-12-24', '09:00')]) assert.equal(S.mismatch(e), '', e.title);
});
test('soi lịch: trùng, sát giờ khác chỗ, giờ lạ, Chủ nhật, thiếu nơi', () => {
    assert.deepEqual(kinds({ events: [E('A', '2026-12-24', '09:00'), E('B', '2026-12-24', '09:30')] }), ['clash']);
    const near = (a, b) => kinds({ events: [E('A', '2026-12-24', '09:00', { location: a }), E('B', '2026-12-24', '10:10', { location: b })] });
    assert.deepEqual(near('Hội sở', 'Cầu Giấy'), ['gap']); assert.deepEqual(near('Hội sở', 'hội sở'), []); assert.deepEqual(near('Hội sở', 'Zoom'), []); assert.deepEqual(near('', 'Cầu Giấy'), []);
    assert.deepEqual(kinds({ events: [E('Họp tổ', '2026-12-25', '03:00')] }), ['odd']); assert.deepEqual(kinds({ events: [E('Ra sân bay', '2026-12-25', '04:00')] }), []);
    assert.deepEqual(kinds({ events: [E('Họp tổ', '2026-12-27', '09:00')] }), ['sunday']); assert.deepEqual(kinds({ events: [E('Gặp Lan', '2026-12-24', '09:00')] }), ['place']);
    assert.deepEqual(kinds({ events: [E('Ăn sáng', '2026-12-23', '08:00'), E('Ăn sáng', '2026-12-20', '19:00')] }), []);   // đã qua thì thôi
});
test('việc giao im ắng, lời hứa, việc để lâu, rằm', () => {
    const d = { id: 'd', title: 'Báo cáo', assignee: 'Hùng', assignedDate: '2026-12-15', dueDate: '2026-12-25', status: 'waiting', remindCount: 0 };
    assert.deepEqual(kinds({ delegations: [d] }), ['quiet']); assert.deepEqual(kinds({ delegations: [{ ...d, remindCount: 1 }] }), []); assert.deepEqual(kinds({ delegations: [{ ...d, status: 'done' }] }), []);
    assert.deepEqual(kinds({ tasks: [{ id: 't', title: 'Gửi tài liệu', promisedTo: 'Lan', dueDate: '2026-12-24', status: 'todo' }] }), ['promise']); assert.deepEqual(kinds({ tasks: [{ id: 't', title: 'Dọn tủ', dueDate: '', createdAt: '2026-12-01T00:00:00Z' }] }), ['stale']);
    assert.match(S.scan({ date: '2026-12-22' })[0].text, /rằm tháng 11/); assert.equal(S.scan({ date: '2026-12-22', mute: ['moon'] }).length, 0);
});
test('không lộ tên mục Mật, bỏ qua rồi thì thôi, sửa giờ thì soi lại', () => {
    const e = E('Ăn sáng bí mật', '2026-12-24', '19:00', { isConfidential: true }), x = S.scan({ date, now, events: [e] })[0]; assert.ok(!/bí mật/.test(x.text));
    assert.ok(!S.scan({ date, now, events: [e], skip: { [x.key]: 1 } }).some(y => y.kind === 'wrong')); assert.ok(S.scan({ date, now, events: [{ ...e, time: '20:00' }], skip: { [x.key]: 1 } }).some(y => y.kind === 'wrong'));
});
test('câu nói', () => {
    for (const [t, d, k] of [['đừng báo rằm nữa', 'mute', 'moon'], ['đừng nhắc anh lịch chủ nhật nữa nhé', 'mute', 'sunday'], ['báo lại rằm mùng một', 'unmute', 'moon'], ['đừng tự báo nữa', 'off'], ['tự báo lại đi', 'on'], ['có gì cần để mắt không', 'list'], ['soi lịch giúp anh', 'list'], ['đừng báo tin cuối ngày nữa', 'mute', 'evening']]) { const c = S.command(t); assert.ok(c, t); assert.equal(c.do, d, t); assert.equal(c.kind, k, t); }
    for (const t of ['đừng nhắc anh nữa', 'nhắc lại anh gọi Lan', 'nhắc anh mua hoa', 'hôm nay có gì', 'báo Lan gửi tài liệu', 'đừng quên gọi mẹ', 'kiểm tra email']) assert.equal(S.command(t), null, t);
    for (const k in S.KINDS) { assert.equal(S.command(`đừng báo ${S.KINDS[k][0]} nữa`)?.kind, k, k); assert.equal(S.command(`báo lại ${S.KINDS[k][0]}`)?.kind, k, k); }
    assert.equal(S.jobIn('Tìm hiểu quy trình mở thẻ rồi báo anh nhé'), 'Tìm hiểu quy trình mở thẻ'); assert.equal(S.jobIn('em soạn bài phát biểu tất niên xong để vào sổ tay'), 'soạn bài phát biểu tất niên');
    for (const t of ['soạn tin cho Lan rồi gửi', 'tìm hiểu lãi suất', 'viết ghi chú rồi báo Hùng']) assert.equal(S.jobIn(t), '', t);
});
test('tin cuối ngày', () => {
    const t = S.eveningText({ date, tasks: [{ title: 'A', status: 'done', completedAt: '2026-12-23T03:00:00Z' }, { title: 'B', status: 'todo', dueDate: date }], events: [E('Họp', '2026-12-24', '09:00')] });
    assert.match(t, /xong 1 việc: "A"/); assert.match(t, /Còn dở 1 việc: "B"/); assert.match(t, /Mai có 1 lịch, sớm nhất 09:00/); assert.equal(S.eveningText({ date }), '');
});
test('làm ngầm: việc nào tra mạng, việc nào hỏi dữ liệu trong app', () => {
    for (const t of ['tra giá vàng hôm nay rồi báo anh', 'tìm quán ăn ngon ở Cầu Giấy rồi báo anh nhé', 'tìm hiểu lịch nghỉ Tết 2027 rồi báo anh', 'tìm hiểu lịch sử ngân hàng rồi báo anh', 'so sánh lãi suất các ngân hàng xong báo anh']) assert.ok(S.needsWeb(S.jobIn(t)), t);
    for (const t of ['tổng hợp việc tuần này rồi báo anh', 'phân tích lịch tuần sau rồi báo anh', 'tìm ghi chú về Lan rồi báo anh', 'liệt kê các việc quá hạn rồi báo anh', 'tổng hợp cuộc họp hôm qua rồi báo anh']) assert.equal(S.jobIn(t), '', t);
    assert.equal(S.needsWeb('soạn bài phát biểu tất niên'), false); assert.equal(S.needsWeb('soạn bài về quy định mới nhất của thẻ'), true); assert.equal(S.needsWeb('viết lời chúc giáng sinh'), false);
});
