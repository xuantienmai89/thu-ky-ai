const test = require('node:test'), assert = require('node:assert'), { due, facts, leads, clean, trip, leaveAt, words, say, span } = require('../js/remind.js');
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

// ---------- v7.9 ----------
const meet = { id: 'e2', title: 'Họp chi nhánh', date: D, time: '14:00', duration: 60 };
test('mốc nhắc: mức chung, mức riêng, tối hôm trước, giờ đi đường, cả ngày', () => {
    assert.deepEqual(leads(meet, 15), [15, 0]); assert.deepEqual(leads({ ...meet, remind: [60] }, 15), [60, 0]); assert.deepEqual(leads({ ...meet, remind: ['eve', 30] }), [1080, 30, 0], '14:00 thì 20:00 hôm trước là 18 tiếng');
    assert.deepEqual(leads({ ...meet, travel: 40 }), [55, 40, 0]); assert.deepEqual(leads({ ...meet, travel: 40, remind: [120] }), [120, 40, 0]); assert.equal(leaveAt({ ...meet, travel: 40 }), '13:20'); assert.equal(leaveAt({ ...meet, time: '00:20', travel: 40 }), '23:40');
    assert.deepEqual(leads({ allDay: true, date: D }), [240]); assert.deepEqual(leads({ allDay: true, date: D, remind: [2880] }), [2400, 240], '8:00 hai ngày trước, rồi 20:00 tối hôm trước'); assert.deepEqual(leads({ allDay: true, date: D, remind: [30] }), [240]);
    assert.ok(leads({ ...meet, travel: 40, remind: ['eve', 1440, 60] }).length <= 5);
});
test('dọn giá trị lạ', () => {
    assert.deepEqual(clean(60), [60]); assert.deepEqual(clean(-1), ['eve']); assert.deepEqual(clean([30, 30, '15', 'x', 99999]), [30, 15]); for (const v of [0, null, undefined, '', 'abc', [], -5]) assert.equal(clean(v), null);
    assert.equal(trip(3), 0); assert.equal(trip('40'), 40); assert.equal(trip(5000), 0); assert.equal(span(90), '1 tiếng 30 phút'); assert.equal(span(2880), '2 ngày');
});
test('trong app: mức riêng thay mức chung, xa thì nhắc giờ phải đi', () => {
    const f = (o, h, m) => due({ events: [{ ...meet, ...o }], now: now(h, m) }).map(x => x.text)[0];
    assert.equal(f({ remind: [60] }, 13, 0), 'Còn 60 phút: Họp chi nhánh'); assert.equal(f({ remind: [60] }, 12, 59), undefined); assert.equal(f({ remind: [60] }, 14, 0), 'Đến giờ (14:00): Họp chi nhánh');
    assert.equal(f({ travel: 40 }, 13, 5), 'Còn 15 phút nữa phải đi: Họp chi nhánh lúc 14:00 (đi mất 40 phút)'); assert.equal(f({ travel: 40, location: 'Thủ Đức' }, 13, 20), 'Đến giờ đi: Họp chi nhánh lúc 14:00 — Thủ Đức (đi mất 40 phút)'); assert.match(f({ travel: 40 }, 13, 45), /Còn 15 phút: Họp chi nhánh \(đi mất/);
    assert.equal(f({ date: '2026-12-24', remind: ['eve'] }, 20, 0), 'Mai 14:00: Họp chi nhánh'); assert.equal(f({ date: '2026-12-24', remind: ['eve'] }, 21, 30), undefined, 'mốc xa không lặp lại mỗi lần mở app'); assert.equal(f({ remind: [180] }, 11, 0), 'Còn 3 tiếng: Họp chi nhánh');
    const keys = [[13, 5], [13, 20], [14, 0]].map(([h, m]) => due({ events: [{ ...meet, travel: 40 }], now: now(h, m) })[0].key); assert.equal(new Set(keys).size, 3);
});
test('việc quá giờ chưa xong: nhắc lại đúng một lần, tắt được', () => {
    const f = (o, h, m, nag) => due({ tasks: [{ ...call, ...o }], now: now(h, m), ...(nag === undefined ? {} : { nag }) });
    assert.equal(f({}, 11, 49).length, 0); assert.match(f({}, 11, 50)[0].text, /Nhắc lại: Gọi Lan hẹn 11:20/); assert.equal(f({}, 11, 50)[0].nag, true); assert.equal(f({}, 12, 0).length, 0); assert.equal(f({ status: 'done' }, 11, 50).length, 0); assert.equal(f({}, 11, 50, 0).length, 0); assert.equal(f({}, 12, 20, 60).length, 1);
    assert.ok(!/Gọi Lan/.test(f({ isConfidential: true }, 11, 50)[0].text)); assert.equal(due({ events: [lunch], now: now(12, 30) }).length, 0, 'lịch họp thì không');
});
test('lời Orion nói lại, mốc đã qua thì nói thật', () => {
    assert.equal(words({ ...meet, remind: [60] }), 'nhắc trước 1 tiếng'); assert.equal(words({ ...meet, remind: ['eve'], travel: 40 }), 'nhắc từ 20:00 tối hôm trước; đi mất 40 phút, đi lúc 13:20'); assert.equal(words(meet), '');
    assert.equal(say({ ...meet, remind: [60] }, now(8, 0)), 'Em nhắc trước 1 tiếng và lúc tới giờ ạ.'); assert.match(say({ ...meet, remind: [60] }, now(13, 30)), /đã qua, nên em chỉ nhắc lúc tới giờ/); assert.equal(say({ ...meet, travel: 40 }, now(8, 0)), 'Đi mất 40 phút nên em nhắc Sếp đi lúc 13:20 ạ.'); assert.match(say({ ...meet, travel: 40 }, now(13, 30)), /cần đi ngay/); assert.equal(say(meet, now(8, 0)), '');
    assert.match(facts({}), /nhắc lại một lần/); assert.ok(!/nhắc lại một lần/.test(facts({ nag: 0 })));
});
