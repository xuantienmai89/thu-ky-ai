/*!
 * Orion — Lịch âm Việt Nam (v5.4), tính ngay trên máy theo thuật toán của Hồ Ngọc Đức, múi giờ +7.
 *  Không dùng lịch "chinese" có sẵn của trình duyệt: lịch đó tính theo giờ Bắc Kinh, có năm lệch Tết (ví dụ 1985, 2007, 2030).
 */
(function (root) {
    'use strict';
    const TZ = 7, PI = Math.PI, INT = Math.floor, SYN = 29.530588853;
    const CAN = ['Giáp', 'Ất', 'Bính', 'Đinh', 'Mậu', 'Kỷ', 'Canh', 'Tân', 'Nhâm', 'Quý'], CHI = ['Tý', 'Sửu', 'Dần', 'Mão', 'Thìn', 'Tỵ', 'Ngọ', 'Mùi', 'Thân', 'Dậu', 'Tuất', 'Hợi'];
    /** Số ngày Julius của một ngày dương */
    const jdn = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / 864e5) + 2440588;
    /** Ngày (giờ Việt Nam) có điểm sóc thứ k */
    function newMoon(k) {
        const T = k / 1236.85, T2 = T * T, T3 = T2 * T, r = PI / 180, s = x => Math.sin(x * r);
        const jd = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3 + 0.00033 * s(166.56 + 132.87 * T - 0.009173 * T2);
        const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3, N = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3, F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
        const c = (0.1734 - 0.000393 * T) * s(M) + 0.0021 * s(2 * M) - 0.4068 * s(N) + 0.0161 * s(2 * N) - 0.0004 * s(3 * N) + 0.0104 * s(2 * F) - 0.0051 * s(M + N) - 0.0074 * s(M - N)
            + 0.0004 * s(2 * F + M) - 0.0004 * s(2 * F - M) - 0.0006 * s(2 * F + N) + 0.001 * s(2 * F - N) + 0.0005 * s(2 * N + M);
        const dt = T < -11 ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3 : -0.000278 + 0.000265 * T + 0.000262 * T2;
        return INT(jd + c - dt + 0.5 + TZ / 24);
    }
    /** Cung hoàng đạo của mặt trời (0–11) lúc đầu ngày */
    function sun(day) {
        const T = (day - 2451545.5 - TZ / 24) / 36525, T2 = T * T, r = PI / 180, M = 357.5291 + 35999.0503 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
        const L = (280.46645 + 36000.76983 * T + 0.0003032 * T2 + (1.9146 - 0.004817 * T - 0.000014 * T2) * Math.sin(r * M) + (0.019993 - 0.000101 * T) * Math.sin(2 * r * M) + 0.00029 * Math.sin(3 * r * M)) * r;
        return INT((L - 2 * PI * INT(L / (2 * PI))) / PI * 6);
    }
    /** Ngày đầu tháng 11 âm (tháng chứa Đông chí) */
    function month11(y) { const k = INT((jdn(y, 12, 31) - 2415021) / SYN), nm = newMoon(k); return sun(nm) >= 9 ? newMoon(k - 1) : nm; }
    function leapOffset(a11) { const k = INT((a11 - 2415021.076998695) / SYN + 0.5); let i = 1, arc = sun(newMoon(k + 1)), last; do { last = arc; i++; arc = sun(newMoon(k + i)); } while (arc !== last && i < 14); return i - 1; }

    /** 'YYYY-MM-DD' → { day, month, year, leap, yearName, dayName } */
    function of(iso) {
        const [y, m, d] = iso.split('-').map(Number), n = jdn(y, m, d), k = INT((n - 2415021.076998695) / SYN);
        let i = k + 1, start = newMoon(i); while (start > n) start = newMoon(--i);
        let a = month11(y), b = a, year;
        if (a >= start) { year = y; a = month11(y - 1); } else { year = y + 1; b = month11(y + 1); }
        const diff = INT((start - a) / 29); let month = diff + 11, leap = false;
        if (b - a > 365) { const lo = leapOffset(a); if (diff >= lo) { month = diff + 10; leap = diff === lo; } }
        if (month > 12) month -= 12;
        if (month >= 11 && diff < 4) year--;
        return { day: n - start + 1, month, year, leap, yearName: `${CAN[(year + 6) % 10]} ${CHI[(year + 8) % 12]}`, dayName: `${CAN[(n + 9) % 10]} ${CHI[(n + 1) % 12]}` };
    }
    /** "15/11 âm", tháng nhuận thì "15/6 nhuận âm" */
    const short = iso => { const l = of(iso); return `${l.day}/${l.month}${l.leap ? ' nhuận' : ''} âm`; };
    /** "Âm lịch: Rằm tháng 11 năm Bính Ngọ" */
    function long(iso) {
        const l = of(iso), mon = `tháng ${l.month === 1 ? 'Giêng' : l.month === 12 ? 'Chạp' : l.month}${l.leap ? ' nhuận' : ''}`;
        const day = l.day === 15 ? 'Rằm' : l.day <= 10 ? `Mùng ${l.day}` : `${l.day}`;
        return `Âm lịch: ${day} ${mon} năm ${l.yearName}`;
    }
    const api = { of, short, long };
    if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ThuKyLunar = api;
})(typeof window !== 'undefined' ? window : globalThis);
