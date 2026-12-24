const test = require('node:test'), assert = require('node:assert'), S = require('../js/sched.js');
const NOW = { date: '2026-12-23', time: '09:10' }, c = { today: NOW.date, now: NOW.time, people: ['Lan', 'Minh', 'Hùng'] };   // thứ Tư
const E = (id, date, time, duration, title = id, x = {}) => ({ id, date, time, duration, title, ...x }), T = (id, dueDate, x = {}) => ({ id, title: 'Làm ' + id, dueDate, status: 'todo', priority: 'medium', deadline: '', createdAt: '', ...x });
const u = t => S.understand(t, c);
test('hiểu câu tìm giờ, xếp việc, dời loạt, giữ giờ, đếm họp', () => {
    let r = u('tìm giúp anh 3 khung giờ tuần sau gặp Minh 1 tiếng'); assert.deepEqual([r.do, r.n, r.from, r.to, r.minutes, r.title], ['find', 3, '2026-12-28', '2027-01-01', 60, 'Gặp Minh']);
    r = u('khi nào anh rảnh 2 tiếng'); assert.equal(r.do, 'find'); assert.equal(r.minutes, 120);
    r = u('tìm giờ trống chiều thứ sáu'); assert.deepEqual([r.from, r.to, r.part], ['2026-12-25', '2026-12-25', 'chiều']);
    assert.equal(u('sắp xếp việc tuần này vào lịch').do, 'plan'); assert.equal(u('sắp xếp lại ngày hôm nay').again, true); assert.equal(u('lên kế hoạch tuần sau').from, '2026-12-28');
    r = u('anh trễ 30 phút, dời các lịch sau lùi lại'); assert.deepEqual([r.do, r.by, r.ripple], ['shift', 30, true]); r = u('dời hết họp chiều nay sang mai'); assert.deepEqual([r.do, r.part, r.day], ['shift', 'chiều', '2026-12-24']);
    assert.equal(u('lùi tất cả lịch chiều nay 30 phút').by, 30); assert.equal(u('dời tất cả cuộc họp thứ sáu sang tuần sau').week, true); assert.equal(u('hủy hết họp chiều mai').do, 'cancel');
    r = u('giữ sáng thứ sáu hằng tuần không họp'); assert.deepEqual([r.do, r.rule.wd, r.rule.from, r.rule.to], ['guard', 5, '06:00', '12:00']); assert.equal(u('không họp trước 9 giờ').rule.to, '09:00'); assert.equal(u('bỏ giữ sáng thứ 6').do, 'unguard'); assert.equal(u('đang giữ giờ nào').do, 'guards');
    r = u('chặn 2 tiếng sáng mai làm tờ trình'); assert.deepEqual([r.do, r.from, r.part, r.minutes], ['block', '2026-12-24', 'sáng', 120]);
    assert.equal(u('tuần này anh họp bao nhiêu tiếng').do, 'stats'); assert.equal(u('tuần sau hôm nào rảnh nhất').most, 'free'); assert.equal(u('lịch nào trùng nhau tuần này').do, 'clash'); assert.equal(u('đổi giờ họp với Minh sang lúc nào rảnh').do, 'refind');
});
test('không giành câu của phần khác', () => {
    for (const t of ['đặt lịch họp với Minh 9 giờ sáng mai', 'đặt lịch họp với Minh mai', 'thêm việc xếp hồ sơ vào tủ', 'nhắc anh họp lúc 3 giờ', 'dời họp với Lan sang mai', 'mai có gì', 'tuần này có lịch gì', 'xếp hạng tín dụng của khách hàng', 'kế hoạch hôm nay', 'anh rảnh rồi', 'em có rảnh không', 'giữ xe bao nhiêu tiền', 'chuyển hết tiền sang tài khoản khác', 'bỏ hết việc hôm nay', 'dời hết việc hôm nay sang mai', 'hủy họp chiều nay', 'không họp nữa', 'giữ 500 triệu trong tài khoản', 'đặt lịch gặp Minh chiều mai', 'tìm khách hàng tiềm năng tuần này']) assert.equal(u(t), null, t);
});
test('giờ trống: tránh họp, giờ đi đường, giờ trưa, giờ đã giữ, cuối tuần, ngày nghỉ', () => {
    const ev = [E('a', '2026-12-24', '09:00', 120), E('b', '2026-12-24', '14:00', 60, 'b', { travel: 30 })], base = { events: ev, from: '2026-12-24', to: '2026-12-24', minutes: 60, now: NOW };
    const l = S.openSlots(base).map(x => x.time); assert.ok(!l.some(t => t >= '08:00' && t < '11:15'), l.join()); assert.ok(!l.includes('13:00'), 'phải chừa 30 phút đi đường trước 14:00'); assert.ok(!l.some(t => t > '11:00' && t < '13:00'), 'giờ trưa');
    assert.equal(S.openSlots({ ...base, guards: [{ wd: 4, from: '06:00', to: '23:00' }] }).length, 0); assert.equal(S.openSlots({ ...base, away: () => true }).length, 0);
    assert.ok(S.openSlots({ ...base, from: '2026-12-25', to: '2026-12-28' }).every(x => !['2026-12-26', '2026-12-27'].includes(x.date)), 'không xếp vào cuối tuần khi hỏi cả khoảng');
    assert.ok(S.openSlots({ ...base, from: NOW.date, to: NOW.date }).every(x => x.time > '09:10'), 'giờ đã qua');
});
test('chọn vài khung: khác ngày trước, có cả sáng lẫn chiều', () => {
    const p = S.pickSlots(S.openSlots({ events: [], from: '2026-12-28', to: '2027-01-01', minutes: 60, now: NOW }), 3); assert.equal(new Set(p.map(x => x.date)).size, 3); assert.ok(p.some(x => x.time < '12:00') && p.some(x => x.time > '12:00'));
});
test('xếp việc: đúng hạn trước, không chồng họp, tối đa 4 tiếng mỗi ngày, chia nhỏ việc dài', () => {
    const ev = [E('h1', '2026-12-23', '10:00', 60), E('h2', '2026-12-23', '14:00', 60), E('h3', '2026-12-23', '15:00', 90)];
    let r = S.place({ tasks: [T('gấp', '2026-12-23'), T('mai', '2026-12-24', { priority: 'high' }), T('kia', '2026-12-25')], events: ev, from: NOW.date, to: '2026-12-25', now: NOW });
    assert.equal(r.put.find(x => x.task.id === 'gấp').date, '2026-12-23', 'hạn hôm nay thì phải chen được vào hôm nay'); assert.deepEqual([r.late.length, r.left.length], [0, 0]);
    const all = [...ev, ...r.put.map(x => E(x.task.id, x.date, x.time, x.minutes))]; assert.equal(S.pairs(all, NOW.date, '2026-12-25').length, 0);
    r = S.place({ tasks: [T('dài', '2026-12-31', { minutes: 240 })], events: [], from: '2026-12-24', to: '2026-12-31', now: NOW }); assert.ok(r.put.length > 1 && r.put.reduce((s, x) => s + x.minutes, 0) >= 240);
    r = S.place({ tasks: Array.from({ length: 9 }, (_, i) => T('v' + i, '', { minutes: 60 })), events: [], from: '2026-12-24', to: '2026-12-25', now: NOW }); for (const d of ['2026-12-24', '2026-12-25']) assert.ok(r.put.filter(x => x.date === d).reduce((s, x) => s + x.minutes, 0) <= 240); assert.equal(r.left.length, 1);
    r = S.place({ tasks: [T('có giờ', '2026-12-24', { deadline: '15:00' }), T('xong', '2026-12-24', { status: 'done' })], events: [], from: '2026-12-24', to: '2026-12-25', now: NOW }); assert.ok(r.put.every(x => x.task.id !== 'xong'));
});
test('họp chen vào ô làm việc: ô tự dời, ô Sếp ghim thì giữ', () => {
    const b = E('w', '2026-12-24', '09:00', 60, 'Làm', { work: 't1' }), h = E('h', '2026-12-24', '09:30', 60); assert.deepEqual(S.crowded([b, h], NOW).map(x => x.id), ['w']); assert.equal(S.crowded([{ ...b, pin: true }, h], NOW).length, 0);
    const n = S.reseat(b, [b, h], NOW); assert.equal(n.date, '2026-12-24'); assert.equal(S.pairs([{ ...b, ...n }, h], '2026-12-24', '2026-12-24').length, 0);
});
test('trễ giờ: lùi dây chuyền vừa đủ, chỗ hở thì thôi', () => {
    const l = [E('a', '2026-12-23', '10:00', 60), E('b', '2026-12-23', '11:00', 30), E('c', '2026-12-23', '15:00', 60)], r = S.shiftBy(l, 30, true); assert.deepEqual(r.map(x => [x.e.id, x.time]), [['a', '10:30'], ['b', '11:30']]);
    assert.deepEqual(S.shiftBy(l, 30, false).map(x => x.time), ['10:30', '11:30', '15:30'], 'nói "lùi tất cả" thì lùi cả cuộc 15:00');
});
test('nghỉ giữa hai cuộc họp, giữ giờ hằng tuần, câu hỏi gần đây', () => {
    const S = require('../js/sched.js'), c = { today: '2026-12-23', now: '09:10', people: ['Lan', 'Minh'] }, q = t => S.understand(t, c);
    assert.deepEqual(q('thêm 15 phút nghỉ giữa các cuộc họp'), { do: 'rest', minutes: 15 }); assert.deepEqual(q('không cần nghỉ giữa các cuộc họp'), { do: 'rest', minutes: 0 });
    for (const t of ['chiều thứ sáu hàng tuần không họp', 'thứ sáu hàng tuần đừng xếp họp buổi chiều']) assert.deepEqual([q(t).rule.wd, q(t).rule.from, q(t).rule.text], [5, '12:00', 'mọi chiều thứ Sáu'], t);
    assert.equal(q('thứ hai tuần sau đừng để ai hẹn anh buổi sáng').rule.date, '2026-12-28'); assert.equal(q('ngày nào tuần sau rảnh cả ngày').most, 'free'); assert.equal(q('mai anh có thể gặp Minh lúc mấy giờ').do, 'find'); assert.equal(q('mai anh có mấy cuộc họp').do, 'stats');
    for (const t of ['thứ sáu này anh không họp với Lan', 'mỗi thứ hai không họp giao ban nữa', 'mai anh họp với Lan lúc mấy giờ']) assert.equal(q(t), null, t);
});
