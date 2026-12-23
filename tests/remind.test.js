const test = require('node:test'), assert = require('node:assert'), { due, facts } = require('../js/remind.js');
const now = (h, m) => new Date(2026, 11, 23, h, m).getTime(), D = '2026-12-23';
const lunch = { id: 'e1', title: 'Ăn trưa', date: D, time: '12:00', duration: 60 }, call = { id: 't1', title: 'Gọi Lan', status: 'todo', dueDate: D, deadline: '11:20', createdAt: '2026-12-22T01:00:00Z' };
const T = (h, m, o) => due({ events: [lunch], tasks: [call], now: now(h, m), ...o }).map(x => x.text);
test('lịch họp: đúng mức nhắc đã chọn, không lẫn với thời lượng', () => {
    assert.deepEqual(T(11, 20, { tasks: [] }), []); assert.deepEqual(T(11, 45, { tasks: [] }), ['Còn 15 phút: Ăn trưa']); assert.deepEqual(T(11, 0, { tasks: [], lead: 60 }), ['Còn 60 phút: Ăn trưa']);
    assert.deepEqual(T(12, 0, { tasks: [] }), ['Đến giờ (12:00): Ăn trưa']); assert.deepEqual(T(12, 11, { tasks: [] }), []);
});
test('việc có giờ: nhắc trước và đúng giờ, hai lần khác nhau', () => {
    const at = (h, m) => due({ tasks: [call], now: now(h, m) }); assert.equal(at(10, 19).length, 0); assert.match(at(10, 20)[0].text, /Còn 60 phút/); assert.match(at(11, 20)[0].text, /Đến giờ \(11:20\): Gọi Lan/);
    assert.notEqual(at(10, 20)[0].key, at(11, 20)[0].key); assert.equal(at(10, 20)[0].key, at(10, 50)[0].key);
});
test('việc xong, không giờ, hoặc vừa tạo sát giờ', () => {
    const f = (o, h, m) => due({ tasks: [{ ...call, ...o }], now: now(h, m) }).length;
    assert.equal(f({ status: 'done' }, 11, 20), 0); assert.equal(f({ deadline: 'trong tuần' }, 11, 20), 0);
    const fresh = { createdAt: new Date(now(11, 0)).toISOString() }; assert.equal(f(fresh, 11, 1), 0); assert.equal(f(fresh, 11, 20), 1);
});
test('mục Mật không lộ tên', () => { const x = due({ events: [{ ...lunch, isConfidential: true, location: 'Phòng 9' }], now: now(11, 50) })[0].text; assert.ok(!/Ăn trưa|Phòng/.test(x)); });
test('nói đúng tình trạng Google', () => { assert.match(facts({ push: false }), /CHƯA kết nối/); assert.match(facts({ push: true, connected: false, waiting: 3 }), /3 mục CHƯA đẩy/); assert.match(facts({ push: true, connected: true }), /lo nhắc khi app đóng/); });
