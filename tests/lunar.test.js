const test = require('node:test'), assert = require('node:assert'), { of, short, long } = require('../js/lunar.js');
const TET = ['1985-01-21', '2007-02-17', '2008-02-07', '2020-01-25', '2021-02-12', '2022-02-01', '2023-01-22', '2024-02-10', '2025-01-29', '2026-02-17', '2027-02-06', '2028-01-26', '2029-02-13', '2030-02-02'];
for (const d of TET) test('mùng 1 Tết ' + d, () => { const l = of(d); assert.deepEqual([l.day, l.month, l.year, l.leap], [1, 1, +d.slice(0, 4), false]); });
test('năm và ngày can chi', () => { assert.equal(of('2026-12-23').yearName, 'Bính Ngọ'); assert.equal(of('2026-02-16').yearName, 'Ất Tỵ'); assert.equal(of('2000-01-01').dayName, 'Mậu Ngọ'); });
test('tháng nhuận', () => { assert.equal(short('2025-07-25'), '1/6 nhuận âm'); assert.equal(of('2023-03-22').leap, true); assert.equal(of('2020-05-23').month, 4); assert.equal(of('2020-05-23').leap, true); assert.equal(of('2025-08-23').leap, false); });
test('chữ hiển thị', () => { assert.equal(long('2026-12-23'), 'Âm lịch: Rằm tháng 11 năm Bính Ngọ'); assert.equal(long('2026-02-17'), 'Âm lịch: Mùng 1 tháng Giêng năm Bính Ngọ'); });
test('100 năm: ngày nối nhau liền mạch, khớp lịch có sẵn của Node trừ vài tháng lệch múi giờ', () => {
    const f = new Intl.DateTimeFormat('en-u-ca-chinese', { day: 'numeric', timeZone: 'UTC' }); let prev = null, off = 0, n = 0;
    for (let t = Date.UTC(1970, 0, 1); t < Date.UTC(2070, 0, 1); t += 864e5) {
        const l = of(new Date(t).toISOString().slice(0, 10)); assert.ok(l.day >= 1 && l.day <= 30 && l.month >= 1 && l.month <= 12);
        if (prev) assert.ok(l.day === prev.day + 1 && l.month === prev.month && l.leap === prev.leap || l.day === 1 && prev.day >= 29 && (l.month === prev.month % 12 + 1 || l.leap && l.month === prev.month), new Date(t).toISOString());
        const g = +f.formatToParts(t).find(x => x.type === 'day').value; if (g !== l.day) off++; n++; prev = l;
    }
    assert.ok(off / n < 0.06, `lệch ${off}/${n}`); console.log('lệch', off, '/', n);
});
