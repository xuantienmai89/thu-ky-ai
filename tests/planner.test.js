const test = require('node:test'), assert = require('node:assert'), P = require('../js/planner.js');
test('lặp: tuần, ngày làm việc, tháng thiếu ngày', () => {
    assert.equal(P.nextDate('2026-12-25', 'weekly'), '2027-01-01'); assert.equal(P.nextDate('2026-12-25', 'weekdays'), '2026-12-28');
    assert.equal(P.nextDate('2027-01-31', 'monthly', 31), '2027-02-28'); assert.equal(P.nextDate('2027-02-28', 'monthly', 31), '2027-03-31'); assert.equal(P.nextDate('2026-12-31', 'monthly', 31), '2027-01-31'); assert.equal(P.nextDate('2026-12-31', 'daily'), '2027-01-01');
});
const D = '2026-12-23', ev = (time, duration) => ({ date: D, time, duration });
test('giờ trống bỏ giờ họp và giờ trưa', () => {
    assert.deepEqual(P.freeSlots([ev('09:00', 60), ev('14:00', 90)], D).map(s => s.time + '/' + s.minutes), ['08:00/60', '10:00/120', '13:00/60', '15:30/120']);
    assert.deepEqual(P.freeSlots([ev('09:00', 60)], D, { now: '16:50' }).map(s => s.time + '/' + s.minutes), ['17:00/30']); assert.equal(P.freeSlots([], D, { now: '18:00' }).length, 0);
    assert.equal(P.freeSlots([ev('08:00', 600)], D).length, 0); assert.deepEqual(P.freeSlots([ev('17:00', 120)], D).at(-1), { time: '13:00', minutes: 240 });
});
test('quá tải: họp trùng giờ không cộng hai lần', () => {
    assert.equal(P.dayLoad([ev('09:00', 60), ev('09:30', 60)], [], D).meet, 90); assert.ok(P.dayLoad([ev('08:00', 180), ev('13:00', 150)], [], D).over); assert.ok(!P.dayLoad([ev('08:00', 60)], [{ status: 'todo', dueDate: D }], D).over);
});
test('gợi ý không đè lên họp và không trùng nhau', () => { const s = P.suggest([1, 2, 3].map(id => ({ id })), [ev('08:30', 60)], D); assert.deepEqual(s.map(x => x.time), ['08:00', '09:30', '10:00']); });
