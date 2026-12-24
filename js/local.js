/*!
 * Orion — Hiểu và làm ngay trên máy (v5.1)
 *  - Các lệnh thường ngày (thêm, dời, xong, xóa, giao, hứa, ghi chú) và câu hỏi về lịch, việc: không chờ mạng, không gọi AI.
 *  - Nguyên tắc: chỉ nhận khi hiểu TRỌN câu. Còn thừa một chữ không rõ, có hai ý, hay ngày giờ mơ hồ thì trả null để AI lo.
 *  - Nghe na ná (chỉ với chữ do bộ nghe chép ra): sửa tên người đứng đúng chỗ, khớp câu lệnh gần giống, chưa chắc thì hỏi lại.
 */
(function (root) {
    'use strict';
    const Core = root.ThuKyCore || (typeof require !== 'undefined' ? require('./core.js') : null);
    const fold = Core.fold, nfc = t => String(t ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
    const pad2 = n => String(n).padStart(2, '0');
    const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
    const iso = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
    const mins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
    const hhmm = m => `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
    const B = '(?<![\\p{L}\\p{N}])', E = '(?![\\p{L}\\p{N}])';
    const rx = (s, f = 'iu') => new RegExp(s, f);
    const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
    const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    // ---------- Số viết bằng chữ, chỉ đổi khi đứng cạnh giờ, phút, ngày, tháng ----------
    const ONE = { không: 0, một: 1, mốt: 1, hai: 2, ba: 3, bốn: 4, tư: 4, năm: 5, lăm: 5, nhăm: 5, sáu: 6, bảy: 7, bẩy: 7, tám: 8, chín: 9 };
    const NW = '(?:một|mốt|hai|ba|bốn|tư|năm|lăm|nhăm|sáu|bảy|bẩy|tám|chín|mười|mươi|linh|lẻ)', NS = `${NW}(?: ${NW})*`;
    function num(t) {
        const w = t.toLowerCase().split(' ').filter(x => x !== 'linh' && x !== 'lẻ'); let v = 0;
        for (const x of w) { if (x === 'mười') v = v ? NaN : 10; else if (x === 'mươi') v = (v || 1) * 10; else if (x in ONE) v = v && v % 10 ? (v < 10 && /^(?:lăm|nhăm|mốt|tư)$/.test(x) ? v * 10 + ONE[x] : NaN) : v + ONE[x]; else return NaN; }   // "bốn lăm" = 45, "ba mốt" = 31
        return v;
    }
    const N1 = rx(`${B}(${NS})(?=\\s*(?:giờ|phút|tiếng)${E})`, 'giu'), N2 = rx(`(giờ(?: kém)?) (?:không )?(${NS})${E}`, 'giu'), N3 = rx(`${B}(ngày|tháng) (${NS})${E}`, 'giu');
    const N4 = rx(`${B}(${NS})(?= (?:ngày|hôm|tuần) nữa${E})`, 'giu'), N5 = rx(`(?<!(?:giờ|tiếng|triệu|tỷ|nghìn|ngàn|gấp) )${B}(\\d{1,2}|${NS}) rưỡi(?! (?:triệu|tỷ|nghìn|ngàn|ký|cân))${E}`, 'giu'), N6 = rx(`${B}(${NS})(?= (?:sáng|trưa|chiều|tối) (?:nay|mai)${E})`, 'giu');
    // "đầu giờ chiều" là 13:30, "cuối giờ" là 16:45, "lát nữa" là nửa tiếng nữa
    const OPEN_ = rx(`${B}(?:vào |lúc )?đầu giờ(?: (?:buổi )?(sáng|chiều))?( nay)?${E}(?! (?:học|mở|làm))`, 'giu'), CLOSE_ = rx(`(?<!(?:báo cáo|tổng kết|giao ban|số liệu|tin|chốt|khép|kết quỹ|quỹ) )${B}(?:vào |lúc )?(?:cuối giờ(?: (?:làm|chiều))?|cuối buổi chiều|cuối (?:ngày|chiều)(?= (?:nay|hôm|mai|thứ|nhắc)|$))( nay)?${E}`, 'giu'), SOON_ = rx(`${B}(?:một |1 )?(?:lát|tí|chút|xíu|lúc)(?: xíu)? nữa${E}`, 'giu');
    const OFF_ = rx(`${B}(?:lúc |khi )?(?:hết giờ làm(?: việc)?|tan (?:làm|sở|ca)|đi làm về)( nay)?${E}(?=,? (?:thì |nhớ )?nhắc|$)`, 'giu');
    const dayparts = s => s.replace(OFF_, (m, n) => '17 giờ 30' + (n ? ' hôm nay' : '')).replace(OPEN_, (m, p, n) => (/^chiều$/iu.test(p || '') ? '13 giờ 30' : '8 giờ sáng') + (n ? ' hôm nay' : '')).replace(CLOSE_, (m, n) => '16 giờ 45' + (n ? ' hôm nay' : '')).replace(SOON_, '30 phút nữa');
    function digits(s) {
        s = dayparts(s);
        s = s.replace(rx(`${B}(ngày|${PERIOD.slice(1, -1)}) mốt${E}(?! tháng)`, 'giu'), '$1 kia');   // "ngày mốt" là ngày kia, không phải ngày 1
        const v = (m, x) => { const n = num(x); return Number.isNaN(n) ? m : String(n); };
        s = s.replace(rx(`${B}(thứ (?:hai|ba|tư|năm|sáu|bảy|bẩy)) (${NS})(?=\\s*(?:giờ|rưỡi)${E})`, 'giu'), (m, d, x) => { const n = num(x); return n > 0 && n < 25 ? `${d} ${n}` : m; });   // "thứ hai mười giờ"
        return s.replace(rx(`${B}(${NS})(?= (?:đến|tới) (?:\\d{1,2}|${NS}) giờ${E})`, 'giu'), v).replace(N5, (m, x) => { const n = /^\d/.test(x) ? +x : num(x); return n > 0 && n < 24 ? `${n} giờ rưỡi` : m; })
            .replace(N1, v).replace(N2, (m, a, x) => { const n = num(x); return n < 60 ? `${a} ${n}` : m; }).replace(N3, (m, a, x) => { const n = num(x); return n > 0 && n < 32 ? `${a} ${n}` : m; }).replace(N4, v).replace(/(?<=từ )(\d{1,2})(?= (?:đến|tới) \d{1,2} (?:giờ|h)(?!\p{L}))/giu, '$1 giờ');
    }

    // ---------- Ngày giờ ----------
    // "nợ quá hạn thứ sáu", "vay ngắn hạn": "hạn" ở đây thuộc tên việc, không phải lời báo hạn chót
    const NOHAN = '(?<!(?:quá|đến|tới|đáo|gia|ngắn|trung|dài|kỳ|thời|hết|có|giới|vô|triển|trễ|đúng|sắp|còn) )';
    const LEAD = '(?:(?:vào lúc|vào|lúc|hồi|khoảng|tầm|' + NOHAN + '(?:hạn chót là|hạn chót|hạn là|hạn)|trước|chậm nhất là|chậm nhất|từ|đến hết|trong) )*';
    const PERIOD = '(sáng|trưa|chiều|tối|đêm)';
    const DUR = rx(`${B}(?:trong |kéo dài |dài )(?:vòng |khoảng )?(\\d{1,3}) (tiếng|giờ|phút)( rưỡi)?${E}`), SOON = rx(`${B}(?:sau |trong )?(\\d{1,3}) (tiếng|giờ|phút)( rưỡi)? nữa${E}`);
    const T = `(\\d{1,2}) ?(?:giờ|h|:)(?! ?\\p{L}*\\d*(?:tiếng))(?: ?(?:(kém) (\\d{1,2})|(rưỡi)|(\\d{1,2})(?: ?(?:phút|p))?))?(?: ${PERIOD})?`;
    const RANGE = rx(`${B}${LEAD}${T}(?: (?:đến|tới|-) ?|-)${T}${E}`), TIME = rx(`${B}${LEAD}${T}${E}`);
    const WD = { 'hai': 1, '2': 1, 'ba': 2, '3': 2, 'tư': 3, '4': 3, 'năm': 4, '5': 4, 'sáu': 5, '6': 5, 'bảy': 6, 'bẩy': 6, '7': 6 };
    const NOTDAY = '(?<!(?:lần|bài|người|cái|số|đợt|kỳ|vòng|phần|chương|tập|lớp|con|bản|phiên) )';
    const D_NOW = rx(`${B}${LEAD}(?:${PERIOD} nay|(?:${PERIOD} )?(?:ngày )?hôm nay)${E}`);
    const D_NEXT = rx(`${B}${LEAD}(?:${PERIOD} )?ngày (mai|kia|mốt)${E}`), D_MAI = rx(`(?<!(?:với|cho|của|gặp|chị|cô|bạn|em|bé|thứ|nhắc|nhờ|giao) )${B}${LEAD}mai${E}`, 'u');
    const D_WEEK = rx(`${NOTDAY}${B}${LEAD}(?:${PERIOD} )?(?:thứ (hai|ba|tư|năm|sáu|bảy|bẩy|[2-7])|(chủ nhật))(?: (tuần này|tuần sau|tuần tới|này|tới|sau))?${E}`);
    const D_FULL = rx(`${B}${LEAD}(?:${PERIOD} )?(?:ngày )?(\\d{1,2})(?: ?[/-] ?| tháng )(\\d{1,2})(?:(?: ?[/-] ?| năm )(\\d{4}))?${E}`), D_DAY = rx(`${B}${LEAD}(?:${PERIOD} )?ngày (\\d{1,2})${E}(?! nữa)`), D_IN = rx(`${B}${LEAD}(\\d{1,2}) (ngày|hôm|tuần) nữa${E}`);
    const VAGUE = rx(`${B}(?:mỗi|hằng|hàng (?:ngày|tuần|tháng|năm)|mọi|cuối tuần|đầu tuần|giữa tuần|cuối tháng|đầu tháng|giữa tháng|cuối năm|tháng (?:sau|tới|này)|tuần (?:sau|tới|này|trước)|năm sau|âm lịch|mùng|mồng|rằm|tết|hôm qua|hôm kia|hôm trước|lúc nào|khi nào|sớm hơn|muộn hơn|kiểu gì|trong \\d+ (?:ngày|tuần|tháng))${E}`), PAST = rx(`${B}(?:${PERIOD} (?:qua|hôm qua|hôm kia)|hôm qua|hôm kia|(?:tuần|tháng) trước)${E}`);

    /** Lấy ngày, giờ, thời lượng ra khỏi câu. bad = có mà không chắc. */
    function when(text, ctx) {
        let s = digits(nfc(text)).replace(rx(`${B}${PERIOD} nay${E}`, 'giu'), '$1 hôm nay').replace(rx(`${B}${PERIOD} (mai|kia|mốt)${E}`, 'gu'), '$1 ngày $2'), r = { date: '', time: '', part: '', dur: 0, bad: PAST.test(s) || /(?<!\p{L})(?:cả|nguyên|suốt) (?:ngày|buổi|sáng|chiều|tuần)(?!\p{L})/iu.test(s) || /(?<!\p{L})trong \d+ (?:ngày|tuần|tháng)(?! nữa)/iu.test(s) };
        // "ăn sáng ngày mai": "sáng" là bữa ăn, đừng cắt thành "Ăn"; vẫn dùng làm buổi nếu Sếp không nói buổi nào khác
        const meal = s.match(rx(`${B}(?:ăn|bữa|cơm) ${PERIOD}${E}`)); s = s.replace(rx(`${B}(ăn|bữa|cơm) ${PERIOD}${E}`, 'giu'), '$1ǀ$2');
        const cut = (re, fn) => { const m = s.match(re); if (!m) return false; if (fn(m) === false) { r.bad = true; return false; } s = nfc(s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length)); return true; };
        const setDate = d => { if (r.date && r.date !== d) return false; r.date = d; };
        if (!/(?<!\p{L})(?:âm|tết)(?!\p{L})/iu.test(s)) s = s.replace(rx(`${B}(?:ngày )?(?:mùng|mồng) (\\d{1,2}|${NS})(?= (?:tháng|/) ?\\d)`, 'giu'), (m, x) => { const n = /^\d/.test(x) ? +x : num(x); return n > 0 && n < 11 ? `ngày ${n}` : m; });   // "mùng 3 tháng 1"; "mùng 3 Tết" thì là lịch âm, không đoán
        const setPart = p => { if (p) r.part = r.part || p.toLowerCase(); };
        const clock = (h, back, backN, half, mi, p) => {
            h = +h; mi = half ? 30 : +(mi || 0); if (h > 23 || mi > 59) return null;
            if (back) { mi = 60 - backN; h = (h + 23) % 24; if (mi <= 0 || mi > 59) return null; }
            return { h, mi, p: (p || '').toLowerCase() };
        };
        s = s.replace(rx(`${B}(họp|gặp|hẹn|lịch) (\\d{1,3} (?:tiếng|phút)(?: rưỡi)?)(?! nữa)${E}`), '$1 trong $2');   // "họp 2 tiếng với Lan"
        cut(DUR, m => { r.dur = (m[2] === 'phút' ? +m[1] : +m[1] * 60) + (m[3] ? 30 : 0); if (r.dur < 5 || r.dur > 720) return false; });
        s = s.replace(rx(`${B}sau (\\d{1,3}) (tiếng|phút)( rưỡi)?(?! nữa)${E}`), '$1 $2$3 nữa');   // "nhắc anh sau 2 tiếng uống thuốc"
        s = s.replace(rx(`${B}sau (\\d{1,2}|${NS}) (ngày|tuần)(?! (?:nữa|tới|này|nghỉ|làm))${E}`, 'iu'), (m, x, u) => { const n = /^\d/.test(x) ? +x : num(x); return n > 0 ? `${n} ${u} nữa` : m; });   // "xem lại sau 1 tuần"
        cut(SOON, m => { const t = mins(ctx.now) + (m[2] === 'phút' ? +m[1] : +m[1] * 60) + (m[3] ? 30 : 0); r.date = addDays(ctx.today, Math.floor(t / 1440)); r.time = hhmm(t % 1440); });
        // Sau giờ còn con số chưa hiểu ("7 giờ ba bảy", "7 giờ 24/12", "7 giờ 5 người"): không đoán, để hỏi hoặc để AI lo
        const odd = (m, t) => { const x = t.slice(m.index + m[0].length); return /^\s*(?:[/:.,-]\s*\d|tháng \d)/iu.test(x) || !m[4] && !m[6] && rx(`^\\s+(?:không )?(?:\\d|${NW}${E})`).test(x) && !/^\s+\d{1,2}\s*(?:[/-]\s*\d|tháng)/iu.test(x) || !!m[5] && !/phút|p$/iu.test(m[0]) && rx(`^\\s+(?:người|bạn|khách|anh em|chị em|suất|mâm|bàn)${E}`).test(x); };
        let a = null, b = null;
        if (!r.time && !cut(RANGE, m => { a = clock(...m.slice(1, 7)); b = clock(...m.slice(7, 13)); return !!(a && b); })) cut(TIME, m => { a = clock(...m.slice(1, 7)); return !!a && !odd(m, s); });
        if (!r.time && !a && rx(`(?:\\d|${B}${NW}) (?:giờ|rưỡi)${E}`).test(s)) r.bad = true;   // còn giờ chưa hiểu, đừng để lọt vào tên
        if (a && TIME.test(s)) r.bad = true;   // còn giờ thứ hai chưa hiểu
        for (const [re, fn] of [
            [D_FULL, m => { setPart(m[1]); const y = +(m[4] || ctx.today.slice(0, 4)); let d = `${y}-${pad2(m[3])}-${pad2(m[2])}`; if (!Core.validISODate(d)) return false; if (!m[4] && d < ctx.today) d = `${y + 1}${d.slice(4)}`; return setDate(d); }],
            [D_IN, m => setDate(addDays(ctx.today, +m[1] * (m[2] === 'tuần' ? 7 : 1)))],
            [D_DAY, m => { setPart(m[1]); const n = +m[2], t = parse(ctx.today); for (let i = 0; i < 3; i++) { const d = new Date(t.getFullYear(), t.getMonth() + i, n); if (d.getDate() === n && iso(d) >= ctx.today) return setDate(iso(d)); } return false; }],
            [D_NOW, m => { setPart(m[1] || m[2]); return setDate(ctx.today); }],
            [D_NEXT, m => { setPart(m[1]); return setDate(addDays(ctx.today, m[2].toLowerCase() === 'mai' ? 1 : 2)); }],
            [D_MAI, () => setDate(addDays(ctx.today, 1))],
            [D_WEEK, m => {
                setPart(m[1]); const wd = m[3] ? 7 : WD[m[2].toLowerCase()], q = (m[4] || '').toLowerCase(), cur = parse(ctx.today).getDay() || 7, near = (wd - cur + 7) % 7;
                if (q === 'sau') return false;
                let n = q === 'tuần sau' || q === 'tuần tới' ? wd - cur + 7 : q === 'tuần này' || q === 'này' ? wd - cur : q === 'tới' ? near || 7 : near;
                if (n < 0) return false;
                r.sameDay = !q && n === 0; return setDate(addDays(ctx.today, n));
            }]]) while (cut(re, fn)) ;
        if (!r.part && r.date) cut(rx(`(?<!(?:ăn|bữa|cơm|đồ|quán) )${B}(?:buổi )?${PERIOD}$`), m => setPart(m[1]));
        if (meal) r.meal = meal[1].toLowerCase();
        if (a) {
            const fix = (x, p) => {   // 1–5 giờ không nói buổi: hiểu là chiều
                let h = x.h; p = x.p || p; if (/^(chiều|tối)$/.test(p) && h < 12) h += 12; else if (p === 'trưa' && h < 10) h += 12; else if (p === 'đêm') { if (h === 12) h = 0; else if (h >= 6 && h < 12) h += 12; } else if (!p && h >= 1 && h <= 5) h += 12;
                return h * 60 + x.mi;
            };
            const t = fix(a, r.part || b?.p || r.meal || ''); r.time = hhmm(t); r.saidPart = !!(a.p || r.part);
            if (b) { let e = fix(b, b.p || a.p || r.part || r.meal); if (e <= t && !b.p && e + 720 > t && e + 720 < 1440) e += 720; if (e <= t) r.bad = true; else r.dur = e - t; }
            if (r.sameDay && t <= mins(ctx.now)) r.date = addDays(r.date, 7);
            if (r.part === 'đêm' || a.p === 'đêm') if (t < 300 && r.date === ctx.today) r.date = addDays(r.date, 1);   // 12 giờ đêm nay = 0 giờ ngày mai
        }
        if (VAGUE.test(s)) r.bad = true;
        r.rest = s.replace(rx(`${B}(?:vào|lúc|hồi|khoảng|tầm|${NOHAN}hạn|trước|từ|(?<!(?:\\d|cuối|hàng|hằng|mỗi|trong|cả|theo|đầu|nửa) )ngày)$`), '').replace(/ǀ/g, ' ').trim();
        return r;
    }
    const PART = { sáng: '09:00', trưa: '12:00', chiều: '14:00', tối: '20:00', đêm: '22:00' };
    const PART_END = { sáng: '11:30', trưa: '13:30', chiều: '17:30', tối: '21:30', đêm: '23:30' };
    /** Giờ nhắc khi Sếp chỉ nói buổi. Buổi đó của hôm nay đang trôi qua: lùi ít nhất nửa tiếng nữa, hết buổi thì để trống giờ */
    function partTime(w, ctx) {
        const t = w.date && PART[w.part]; if (!t || w.date !== ctx.today || t > ctx.now) return t || '';
        const n = Math.ceil((mins(ctx.now) + 30) / 30) * 30; return n <= mins(PART_END[w.part]) ? hhmm(n) : '';
    }
    const inPart = (t, p) => !p || (p === 'sáng' ? t < '12:00' : p === 'trưa' ? t >= '11:00' && t < '14:00' : p === 'chiều' ? t >= '12:00' && t < '18:00' : t >= '18:00');

    // ---------- Cả ngày, nhiều ngày, việc lặp, cuối tháng (v7.8) ----------
    const WDAY = '(?:thứ (?:hai|ba|tư|năm|sáu|bảy|bẩy|[2-7])|chủ nhật)', PT = `(?:(?:ngày )?\\d{1,2}(?:(?: ?/ ?| tháng )\\d{1,2}(?:(?: ?/ ?| năm )\\d{4})?)?|hôm nay|ngày (?:mai|kia|mốt)|mai|${WDAY}(?: tuần (?:này|sau|tới))?)`;
    const R_SPAN = rx(`${B}(từ )?(${PT})( (?:đến|tới|-) (?:hết )?|-)(${PT})${E}(?! ?(?:giờ|h|:|phút|tiếng|triệu|tỷ|tỉ|nghìn|ngàn|người|khách|tuổi|km|trang|điểm|%))`), NUMD = /^(?:ngày )?(\d{1,2})(?:(?: ?\/ ?| tháng )(\d{1,2})(?:(?: ?\/ ?| năm )(\d{4}))?)?$/iu;
    const ALLDAY = '(?:trong |kéo dài )?(?:cả|nguyên|suốt|trọn) ngày', NDAYS = rx(`(?<!(?:hạn|trong|sau|trước|hơn|dưới|trên|gần|mỗi|từ|đến) )${B}(\\d{1,2}|${NS}) ngày(?: (?:\\d{1,2}|${NS}) đêm)?(?! (?:nữa|trước|sau|tới|\\d))${E}`);
    const gap = (a, b) => Math.round((parse(b) - parse(a)) / 864e5), LONGEST = 60;
    const mkDate = (y, mo, d) => { const s = `${y}-${pad2(mo)}-${pad2(d)}`; return Core.validISODate(s) ? s : ''; };
    /** Ngày d gần nhất không trước from */
    const nextDay = (d, from) => { const f = parse(from); for (let i = 0; i < 4; i++) { const x = new Date(f.getFullYear(), f.getMonth() + i, d); if (x.getDate() === d && iso(x) >= from) return iso(x); } return ''; };
    /** "từ 26 đến 28/12", "từ mai đến thứ sáu" → {date, to}, hoặc null nếu không rõ */
    function ends(A, Z, ctx) {
        const a = A.match(NUMD), z = Z.match(NUMD), y0 = +ctx.today.slice(0, 4); let from, to;
        if (a && z) {
            if (z[2]) { to = mkDate(z[3] || y0, z[2], z[1]); if (to && !z[3] && to < ctx.today) to = mkDate(y0 + 1, z[2], z[1]); }
            else if (a[2]) { from = mkDate(a[3] || y0, a[2], a[1]); to = from && nextDay(+z[1], from); if (to && !a[3] && to < ctx.today) { from = mkDate(y0 + 1, a[2], a[1]); to = from && nextDay(+z[1], from); } }
            else to = nextDay(+z[1], ctx.today);
            if (to && !from) { const y = +to.slice(0, 4), mo = +to.slice(5, 7); from = a[2] ? mkDate(a[3] || y, a[2], a[1]) : mkDate(y, mo, a[1]); if (!(from && from <= to)) from = a[2] ? (a[3] ? '' : mkDate(y - 1, a[2], a[1])) : mkDate(mo === 1 ? y - 1 : y, mo === 1 ? 12 : mo - 1, a[1]); }
        } else {
            const q = Z.match(/ tuần (?:này|sau|tới)$/iu), wd = rx(`^${WDAY}$`); from = when(wd.test(A) && q ? A + q[0] : A.replace(/^mai$/iu, 'ngày mai'), ctx).date; if (!from) return null;
            if (z && !z[2]) to = nextDay(+z[1], from); else to = when(Z, ctx).date;
            if (to && to < from && wd.test(Z)) while (to < from) to = addDays(to, 7);
        }
        return from && to && to >= from && to >= ctx.today && gap(from, to) <= LONGEST ? { date: from, to } : null;
    }
    /** Câu nói cả ngày hay nhiều ngày. null = không phải; bad = phải mà chưa rõ; date rỗng = "cả ngày" nhưng chưa nói ngày nào */
    function span(text, ctx) {
        let s = digits(nfc(text)), m = s.match(R_SPAN), r = null; const cutOut = x => nfc(s.slice(0, x.index) + ' ' + s.slice(x.index + x[0].length));
        if (m) {
            const a = m[2].match(NUMD), z = m[4].match(NUMD), sure = x => x && (x[2] || /^ngày/iu.test(x[0])), dash = m[3] === '-';
            if (dash && !(z && z[2] && a) || !m[1] && !(a && z) && !(rx(`^${WDAY}`).test(m[2])) || a && z && !sure(a) && !sure(z) && !(m[1] && +z[1] > 24)) m = null;   // "họp từ 8 đến 10": có thể là giờ
        }
        if (m) { r = ends(m[2], m[4], ctx); if (!r) return { bad: true }; s = cutOut(m).replace(rx(`${B}${ALLDAY}${E}`), ' '); }
        const n = nfc(s).match(NDAYS); s = nfc(s);
        if (n) {
            const k = /^\d/.test(n[1]) ? +n[1] : num(n[1]); if (!(k >= 1 && k <= LONGEST)) return r ? { bad: true } : null;
            if (r) { if (gap(r.date, r.to) + 1 !== k) return { bad: true }; s = cutOut(n); }
            else { const w = when(cutOut(n), ctx); if (w.time || w.dur || w.part || !w.date) return null; return w.bad ? { bad: true } : { date: w.date, to: addDays(w.date, k - 1), rest: w.rest }; }
        }
        const all = rx(`${B}${ALLDAY}${E}`).test(s); if (!r && !all) return null;
        s = nfc(s.replace(rx(`${B}(?:cả|nguyên|suốt|trọn) ngày(?= (?:mai|kia|mốt|\\d))`), 'ngày').replace(rx(`${B}${ALLDAY}${E}`), ' '));
        const w = when(r ? s.replace(/(?<=nghỉ )tết(?!\p{L})/iu, 'ǂ') : s, ctx); if (w.bad || w.time || w.dur || w.part || r && w.date) return { bad: true };
        return r ? { ...r, rest: w.rest.replace('ǂ', 'Tết') } : { date: w.date, to: w.date, rest: w.rest };
    }
    const MYSELF = /^(?:anh|tôi|mình|sếp) (?:(?:sẽ|phải|có) )*(?=\p{Ll})/iu;
    // Việc vốn đã là cả ngày, không cần nói "cả ngày"
    const NATURAL = rx(`^(?:nghỉ (?:phép|lễ|mát|ốm|tết|bù|dưỡng|làm|việc)|nghỉ$|(?:đi )?công tác|(?:đi )?du lịch|về quê)${E}`), LEFT = rx(`${B}(?:từ|đến|tới|hết|trong vòng|kéo dài|trừ|\\d+ (?:ngày|đêm|tuần|tháng|hôm))${E}`);
    /** Phần còn lại của câu đặt lịch → lịch cả ngày. slot = mới thiếu ngày */
    function wholeEvent(body, ctx) {
        let r = span(body, ctx); if (r?.bad) return null;
        if (!r) { const w = when(body, ctx); if (w.bad || !w.date || w.time || w.dur || w.part || !NATURAL.test(w.rest.replace(MYSELF, ''))) return null; r = { date: w.date, to: w.date, rest: w.rest }; }
        const title = tidyTitle(r.rest.replace(MYSELF, '').replace(/^lịch /iu, '')); if (!title || /^(?:Họp|Hẹn|Gặp|Đi|Lịch|Có|Bận)$/.test(title) || /^(?:Với|Cho|Để|Trước|Sau) /.test(title) || LEFT.test(title) || /(?<!\p{L})lịch(?!\p{L})/iu.test(title) || wordsN(title) > 14) return null;
        const act = { type: 'create_event', title, date: r.date, time: '', allDay: true, to: r.to, duration: 60, location: '' };
        return r.date ? { do: 'add', act } : { do: 'slot', act, part: '' };
    }
    const EV = '(?:mỗi|hằng|hàng|mọi)', PD = `(?:buổi )?(${PERIOD.slice(1, -1)})`;
    const EVERY = [
        ['weekdays', rx(`${B}(?:vào )?(?:${PD} )?(?:từ )?thứ (?:hai|2) (?:đến|tới) thứ (?:sáu|6) ${EV} tuần${E}`), m => `${m[1] || ''} hôm nay`],
        ['weekdays', rx(`${B}(?:vào )?(?:${PD} )?(?:${EV}|các) ngày (?:làm việc|trong tuần|thường)${E}`), m => `${m[1] || ''} hôm nay`],
        ['weekly', rx(`${B}(?:vào )?${EV} (?:${PD} )?(${WDAY})(?: ${EV} tuần)?${E}`), m => `${m[1] || ''} ${m[2]}`], ['weekly', rx(`${B}(?:vào )?(?:${PD} )?(${WDAY}) ${EV} tuần${E}`), m => `${m[1] || ''} ${m[2]}`], ['weekly', rx(`${B}${EV} tuần,? (?:vào )?(?:${PD} )?(${WDAY})${E}`), m => `${m[1] || ''} ${m[2]}`],
        ['monthly', rx(`${B}(?:vào )?(?:${PD} )?(?:ngày|mùng|mồng) (\\d{1,2}) ${EV} tháng${E}`), m => `${m[1] || ''} ngày ${m[2]}`], ['monthly', rx(`${B}${EV} tháng,? (?:vào )?(?:${PD} )?(?:ngày|mùng|mồng) (\\d{1,2})${E}`), m => `${m[1] || ''} ngày ${m[2]}`],
        ['daily', rx(`${B}(?:vào )?(?:${PD} )?${EV} ngày${E}`), m => `${m[1] || ''} hôm nay`], ['daily', rx(`${B}(?:vào )?${EV} ${PD}${E}`), m => `${m[1]} hôm nay`]];
    /** "mỗi sáng thứ hai gửi báo cáo" → {rule, date của lần đầu, time, rest}. null nếu không lặp hoặc chưa rõ */
    function every(text, ctx) {
        const s = digits(nfc(text)); let rule, t;
        for (const [k, re, put] of EVERY) { const m = s.match(re); if (m) { rule = k; t = nfc(`${s.slice(0, m.index)} ${put(m)} ${s.slice(m.index + m[0].length)}`); break; } }
        if (!rule) return null;
        const w = when(t, ctx); if (w.bad || !w.date || LEFT.test(w.rest)) return null;
        const time = w.time || PART[w.part] || '', gone = d => d === ctx.today && !!time && time <= ctx.now; let d = w.date;
        if (rule === 'weekly' && gone(d)) d = addDays(d, 7); else if (rule === 'monthly' && gone(d)) d = nextDay(+d.slice(8), addDays(d, 1));
        else if (rule === 'daily' && gone(d)) d = addDays(d, 1); else if (rule === 'weekdays') while (gone(d) || [0, 6].includes(parse(d).getDay())) d = addDays(d, 1);
        return { rule, date: d, time, said: !!w.time, part: w.part, dur: w.dur, rest: w.rest };
    }
    /** "cuối tháng nộp báo cáo": đổi thành ngày làm việc cuối cùng của tháng. "báo cáo cuối tháng" là tên việc thì để nguyên */
    function monthEnd(text, ctx) {
        return nfc(text).replace(rx(`${B}((?:vào|trước|hạn|chậm nhất là|chậm nhất|sang|đến) )?cuối (?:tháng(?: (này|sau|tới|\\d{1,2}))?|(năm)(?: nay)?)${E}(?! ?(?:[/:-]|giờ|h(?!\\p{L})|rưỡi))`), (m, lead, q, yr, at, all) => {
            if (!lead && /(?<!\p{L})(?:báo cáo|số liệu|tổng kết|sao kê|đối chiếu|sổ|kiểm kê|lương|họp|giao ban|số dư|dư nợ|kỳ|đến)$/iu.test(all.slice(0, at).trim())) return m;
            const y = +ctx.today.slice(0, 4), mo = +ctx.today.slice(5, 7), k = yr ? 12 : /^\d/.test(q || '') ? +q : /^(?:sau|tới)$/iu.test(q || '') ? mo + 1 : mo; if (k < 1 || k > 13 || +q > 12) return m;
            const last = new Date(/^\d/.test(q || '') && k < mo ? y + 1 : y, k, 0), d = new Date(last); while ([0, 6].includes(d.getDay())) d.setDate(d.getDate() - 1);
            const x = iso(d) >= ctx.today ? d : last; return `${lead || ''}ngày ${x.getDate()}/${x.getMonth() + 1}/${x.getFullYear()}`;
        });
    }

    // ---------- Câu ----------
    const HEAD = rx(`^(?:(?:em ơi|orion ơi|thư ký ơi|này em|này|ê|à|ờ|ừ|ừm|orion|vậy|thế)[, ]+)+`), PLEASE = rx(`^(?:(?:em |em hãy |hãy |làm ơn |nhờ em |giúp (?:anh|tôi|mình) |cho (?:anh|tôi|mình) |(?:anh|tôi|mình) (?:muốn|cần) |bây giờ |giờ ))+(?=(?:đặt|tạo|thêm|lên|xếp|ghi|dời|đổi|chuyển|hoãn|lùi|đẩy|xóa|xoá|hủy|huỷ|bỏ|đánh|giao|nhắc|xem|tìm|hoàn)${E})`);
    const TAIL = rx(` (?:(?:giúp|giùm|dùm|hộ|cho) (?:anh|tôi|mình|sếp)(?: với)?|nhé em|nha em|đi em|em nhé|em nha|đi nhé|luôn nhé|luôn đi|nhé|nha|ạ|luôn)$`);
    function trim(t) {
        let s = nfc(t).replace(/[.!…]+$/u, '').trim(); s = s.replace(HEAD, '').replace(PLEASE, '');
        for (let i = 0; i < 3; i++) s = s.replace(TAIL, '');
        if (s.split(' ').length > 3) s = s.replace(/(?<! (?:chuyến|chiều|lượt|đường|đám|bước|đồ)) đi$/iu, '');
        return s;
    }
    const MANY = rx(`(?:${B}(?:sau đó|đồng thời|nếu|trừ khi|trừ|hoặc|hay là|nhưng|thay vì|chứ không|ngoài ra|còn)${E}|(?:rồi|và|,) (?:đặt|thêm|tạo|nhắc|dời|xóa|hủy|giao|ghi|đánh dấu|nhờ|gửi|soạn|báo|nhắn)${E})`);
    const ASKING = rx(`(?:\\?|${B}(?:gì|nào|sao|mấy|bao nhiêu|bao giờ|ai|được không|hay chưa|chưa)${E}|(?:^| )không$)`);
    const HON = '(?:(?:anh|chị|em|cô|chú|bác|bạn|sếp|ông|bà|thầy) )?';
    /** Tên đã biết đứng ngay đầu chuỗi → {name, rest} */
    function personAt(s, people) {
        const t = s.replace(/^@/, ''), h = t.match(rx(`^${HON}`))[0];
        for (const base of [t, t.slice(h.length)]) for (const n of [...people].sort((a, b) => b.length - a.length)) if (rx(`^${esc(nfc(n))}${E}`).test(base)) return { name: n, rest: base.slice(nfc(n).length).trim() };
        return null;
    }
    function personEnd(s, people) { for (const n of [...people].sort((a, b) => b.length - a.length)) { const m = s.match(rx(`^(.+) (?:cho|với) ${HON}@?${esc(nfc(n))}$`)); if (m) return { name: n, rest: m[1] }; } return null; }
    // Người chưa có trong danh bạ: tên là 1-4 chữ đứng ngay trước một động từ làm việc ("giao lan làm báo cáo")
    const VERB = `(?:làm|soạn|viết|nộp|gửi|gọi|chuẩn bị|kiểm tra|rà soát|soát|xem|in|liên hệ|đặt|mua|hoàn thiện|hoàn thành|hoàn tất|cập nhật|lập|tổng hợp|báo cáo|trình|ký|lấy|đón|tiếp khách|theo dõi|xử lý|thu hồi|thu thập|thẩm định|định giá|đôn đốc|phụ trách|nhắc|tìm|sửa|trả lời|chốt|phối hợp|thống kê|khảo sát|mang|chuyển|nhận|xác minh|đối chiếu|bổ sung|giải quyết|sắp xếp|tổ chức|đăng ký|đàm phán|thuyết trình|họp|gặp|dịch|photo|scan)`;
    const NOTNAME = new Set('anh em tôi mình sếp ai chị cô chú bác bạn ông bà họ nó tớ người mọi các những một hai mấy cả việc sơ báo cáo liệu ban phòng tổ nhóm đội bộ phận nhánh khách hàng ngân viên lại luôn nốt nhanh gấp tiếp hết phải cần đi cho với của và để đang đã sẽ không chưa trước sau này kia đó nào hợp đồng tiền giấy tờ con lo giúp ấy hiểm hành vệ mật xe nhiệm vụ dịch'.split(' '));
    function stranger(s) {
        const t = s.replace(/^@/, ''), b = t.slice(t.match(rx(`^${HON}`))[0].length), m = b.match(rx(`^((?:\\p{L}+ ){1,4}?)(?:(?:phải|cần|đi|lo) )?(?=${VERB}${E})`)); if (!m || rx(`^${VERB}${E}`).test(b)) return null;
        const w = m[1].trim().split(' '); if (w.some((x, i) => NOTNAME.has(x.toLowerCase()) && !(i && i === w.length - 1 && /^anh$/iu.test(x))) || /^lưu /u.test(b)) return null;   // "Tuấn Anh" là tên, "giao lưu" thì không
        return { name: w.map(cap).join(' '), rest: b.slice(m[0].length).trim() };
    }
    /** Giao cho ai? Tên đủ, hoặc tên gọi trùng đúng một người ("Lan" → "Nguyễn Thị Lan"), hoặc người mới. Nhiều người khớp thì trả options để hỏi. */
    function assignee(s, people) {
        const p = personAt(s, people), x = stranger(s), low = v => nfc(v).toLowerCase();
        if (p && !(x && wordsN(x.name) === wordsN(p.name) + 1 && low(x.name).startsWith(low(p.name) + ' ') && (/^\p{Lu}/u.test(p.rest) || /^(?:anh|chi|hương|phương|linh|trang) /iu.test(p.rest)))) return p;
        if (!x) return null;
        const n = low(x.name), end = people.filter(q => low(q).endsWith(' ' + n)), near_ = people.filter(q => low(q).startsWith(n + ' ') && !end.includes(q));
        if (end.length === 1 && !near_.length) return { name: end[0], rest: x.rest };
        return end.length + near_.length ? { ...x, options: [...end, ...near_].slice(0, 3) } : { ...x, isNew: true };
    }
    /** "…thứ sáu nộp", "…mai phải xong": chữ cuối chỉ nói hạn, không phải tên việc */
    function dropDue(s, ctx) {
        const t = s.replace(/,? (?:(?:là|phải|cần|thì) )*(?:nộp|xong|hoàn thành|hoàn tất)$/iu, ''); if (t === s) return s;
        const w = when(t, ctx), last = v => fold(v).split(/[^a-z0-9]+/).filter(Boolean).pop(); return (w.date || w.time) && !w.bad && last(t) !== last(w.rest) ? t : s;
    }
    const tidyTitle = s => cap(s.replace(/^(?:là|rằng|việc|:|-)\s+/iu, '').replace(/^[\s,:;.-]+|[\s,:;-]+$/g, ''));
    const DANGLE = /(?:^| )(?:với|cho|của|về|ở|tại|là|và|để|bằng|từ|đến|gửi|cùng)$/iu;   // cụt: bộ nghe rơi mất chữ sau
    const wordsN = s => s.split(' ').filter(Boolean).length;

    const R_EVENT = rx(`^(?:(?:đặt|tạo|thêm|lên|xếp|ghi) (?:thêm )?(?:cho (?:anh|tôi|mình) )?(?:một |1 )?(?:cái )?(?:lịch|cuộc|buổi)(?: (?:lịch|cuộc|buổi))?|đặt(?= (?:họp|hẹn|cà phê|gặp)${E})) (.+)$`);
    const R_TASK = rx(`^(?:(?:thêm|tạo|ghi|lưu) (?:thêm )?(?:cho (?:anh|tôi|mình) )?(?:một |1 )?(?:việc|công việc|đầu việc)(?: cần làm)?(?: là|:)?|nhắc (?:việc )?(?:anh|tôi|mình|sếp)(?: (?:là|về việc|về|nhớ|phải|cần))*) (.+)$`);
    const R_GIVE = rx(`^(?:giao(?: việc)?(?: cho)?|phân công(?: cho)?|nhờ) (.+)$`), R_VOW = rx(`^(?:(?:anh|tôi|mình|sếp|tớ) )?(?:(?:vừa|mới|đã|có|trót) )*hứa (.+)$`);
    const R_NOTE = rx(`^(?:(?:lưu|thêm|tạo|viết) )?ghi chú(?: (?:nhanh|lại|là|rằng)|:)* (?!(?:về|cho|của|này|đó|nào|cuộc|vào|vô)${E})(.+)$`);
    const R_MOVE = rx(`^(?:dời|đổi|chuyển|hoãn|lùi|đẩy) (.+?) (?:sang|qua|đến|tới|vào|về|lên|xuống|thành) (.+)$`), R_SHIFT = rx(`^(?:dời|lùi|đẩy|hoãn) (.+?) (?:thêm |lại |muộn hơn |muộn )?(\\d{1,2}|${NS}) (phút|tiếng|ngày|tuần)( rưỡi)?(?: nữa)?$`);
    const R_DONE1 = rx(`^(?:đánh dấu )?(?:đã )?(?:làm xong|xong|hoàn thành|hoàn tất) (.+)$`), R_DONE2 = rx(`^(?:đánh dấu )?(.+?) (?:(?:đã|làm|thì|là|anh) )*(?:xong|hoàn thành|hoàn tất)(?: rồi)?$`);
    const R_DEL = rx(`^(?:xóa|xoá|hủy|huỷ|bỏ) (?:cái )?((?:công )?việc|lịch|cuộc|buổi|ghi chú|lời hứa) (.+)$`);
    const ALLOF = rx(`^(?:hết|tất cả|toàn bộ|mọi)(?: (?:các|những))?(?: việc)?(?: của (?:anh|tôi))?$`);

    /** Bóc chữ chỉ loại mục: "cuộc họp với Lan" → {kinds:['E'], q:'họp với Lan'} */
    function kindOf(s) {
        let m;
        if ((m = s.match(rx(`^(?:giờ |ngày )?(?:cái )?(?:lịch|cuộc|buổi)(?: (.+))?$`)))) return { kinds: ['E'], q: m[1] || '' };
        if ((m = s.match(rx(`^(?:giờ |lịch )?(họp|hẹn)${E}(.*)$`)))) return { kinds: ['E'], q: (m[1] + m[2]).trim() };
        if ((m = s.match(rx(`^(?:hạn )?(?:cái )?(?:công )?việc (.+)$`)))) return { kinds: ['T', 'D'], q: m[1] };
        if ((m = s.match(rx(`^lời hứa(?: (.+))?$`)))) return { kinds: ['T'], q: m[1] || '', vow: true };
        return { kinds: ['E', 'T', 'D'], q: s };
    }

    /**
     * Hiểu câu. ctx = {today, now, people}. Trả về null nếu không chắc.
     * {do:'add', act} | {do:'edit', type, kinds, q, at, patch|shift} | {do:'all', type, date, to} | {do:'ask', q, ...}
     */
    function understand(text, ctx) {
        let raw = trim(text); if (!raw || wordsN(raw) > 26) return null;
        if (/^Mai (?=\d|\p{Ll})/u.test(raw) && !(ctx.people || []).some(p => /(?:^| )mai$/iu.test(p))) raw = 'm' + raw.slice(1);   // bàn phím tự viết hoa đầu câu; danh bạ có người tên Mai thì để AI lo
        const q = question(raw, ctx); if (q) return q;
        if (ASKING.test(raw)) return null;
        const pre = raw.match(rx(`^(?:báo|nhắc|gọi)(?: cho)? (?:anh|tôi|mình|sếp) trước ((?:cuộc |buổi |lịch )?(?:họp|gặp|hẹn|giao ban)${E}.*?) (\\d{1,3} (?:phút|tiếng))$`)); if (pre) raw = `nhắc anh trước ${pre[2]} ${pre[1]}`;   // "báo anh trước cuộc họp với Minh 30 phút"
        const pr = pickRemind(raw), pw = pr && withRemind(pr, ctx); if (pw !== undefined && pr) return pw;
        raw = raw.replace(rx(`^(?:nhớ|hãy|nhờ em) (?=nhắc (?:anh|tôi|mình|sếp)${E})`), '');
        let m = raw.match(rx(`^(.+?),? (?:nhớ |hãy |thì )?nhắc (?:anh|tôi|mình|sếp) (.+)$`)); const ev = m && every(m[1], ctx); if (ev && !ev.rest) raw = `nhắc anh ${m[2]} ${m[1]}`;   // "mỗi thứ hai nhắc anh gửi báo cáo tuần"
        m = raw.match(rx(`^((?:cuộc |buổi |lịch )?(?:họp|gặp|hẹn|giao ban)${E}.*?) (dời|lùi|đẩy|hoãn|chuyển|đổi) ((?:sang|qua|đến|tới|vào|lên|xuống|thêm|lại|\\d).*)$`)); if (m && !rx(`${B}(?:thì|bị|được|đã|vừa|nếu|khi|có|phải|nên)$`).test(m[1])) raw = `${m[2]} ${m[1]} ${m[3]}`;   // "cuộc họp với Minh lùi 1 tiếng"
        m = raw.match(rx(`^((?:ngày )?mai|(?:sáng|trưa|chiều|tối) (?:nay|mai)|hôm nay),? nhớ (?!(?:nhắc|là|rằng|ra|lại|không|gì|hết|mãi|nhà|quá|quê|em|con)${E})(.+)$`)); if (m) raw = `nhắc anh ${m[2]} ${m[1]}`;   // "ngày mai nhớ hỏi Lan báo cáo"
        if (MANY.test(raw)) return null;
        const cmd = command(raw, ctx), r = cmd || !/(?:cho|giúp|hộ) (?:anh|tôi|mình|sếp)(?!\p{L})/iu.test(nfc(text)) && bare(raw, ctx) || null, part = r && r.do !== 'all' && (r.act ? r.act.title : r.q);
        return part && DANGLE.test(part) || r?.do === 'edit' && / (?:và|rồi) /iu.test(r.q) ? null : r;
    }
    // Câu không có chữ "đặt lịch", "thêm việc" nhưng đã đủ ý: "mai 9h họp với Lan", "mai nhớ nộp tiền điện", "10 phút nữa nhắc anh tắt bếp"
    const MEET = rx(`^(?:(?:anh|tôi|mình) )?(?:có )?(?:lịch |cuộc |buổi )?((?:họp|gặp|hẹn|tiếp khách|phỏng vấn|đi gặp|đi khám|khám|ăn (?:sáng|trưa|tối) với|cà phê với)${E}.*)$`);
    const STORY = rx(`${B}(?:chuyển|dời|đổi|hoãn|hủy|huỷ|lùi|xong|rồi|bị|được|vẫn|đã|vừa|mới|không|chưa|đừng|thì|nên|vì|mà|muốn|phải|nhắc|báo|tóm tắt|chuẩn bị|soạn|viết|gửi|hay|và|kết luận|chốt|quyết định|nói|bảo|trễ|muộn|sớm)${E}`);
    const DUTY = rx(`^(?:nộp|gửi|gọi|trình|ký|lấy|mua|đóng|trả|thanh toán|chốt|hoàn thiện|hoàn thành|rà soát|kiểm tra|làm|chuẩn bị|đón|uống thuốc|tập|lập|tổng hợp|cập nhật|đối chiếu|đôn đốc) .+|^uống thuốc$`), TOLD = rx(`${B}(?:rồi|xong|bị|được|vẫn|đã|đang|vừa|mới|không|chưa|đừng|thì|nên|vì|mà|hay|và|nói|bảo|là|cho (?:anh|tôi|mình|em)|giúp)${E}`);
    const AWAY = rx(`^(?:(?:anh|tôi|mình|sếp) )?(?:(?:sẽ|phải|có) )*((?:đi|công tác|nghỉ|du lịch|về quê|tập huấn|học|trực|tiếp|đón|dự|tham dự|tham gia|hội nghị|hội thảo|họp|khảo sát|làm việc (?:tại|ở|với)|thanh tra)${E}.*)$`);
    function bare(raw, ctx) {
        if (wordsN(raw) > 18) return null; let m;
        const ev = every(raw, ctx);
        if (ev) {   // "mỗi sáng thứ hai gửi báo cáo tuần", "thứ hai hằng tuần 8 giờ họp giao ban"
            if (TOLD.test(ev.rest)) return null; const r = command(`${DUTY.test(ev.rest) ? 'nhắc anh' : MEET.test(ev.rest) ? 'đặt lịch' : '?'} ${raw}`, ctx);
            if (r?.act) r.act.title = cap(r.act.title.replace(/^(?:anh|tôi|mình) (?:có )?/iu, '')); return r && { ...r, bare: true };
        }
        const sp = span(raw, ctx);
        if (sp ? !sp.bad && sp.date : NATURAL.test(when(raw, ctx).rest.replace(MYSELF, ''))) {   // "đi Hải Phòng từ 26 đến 28", "mai tiếp đoàn kiểm tra cả ngày"
            const r = wholeEvent(raw, ctx), t = r?.do === 'add' && r.act.title.match(AWAY); return t && !TOLD.test(r.act.title) ? { ...r, bare: true, act: { ...r.act, title: cap(t[1]) } } : null;
        }
        const due = monthEnd(raw, ctx), dw = when(due, ctx);   // "cuối tháng nộp báo cáo": mở đầu bằng ngày, rồi tới việc phải làm
        if (!dw.bad && dw.date && !dw.dur && DUTY.test(dw.rest) && !TOLD.test(dw.rest) && !due.toLowerCase().startsWith(dw.rest.toLowerCase().split(' ').slice(0, 2).join(' '))) { const r = command('nhắc anh ' + raw, ctx); return r?.do === 'add' ? { ...r, bare: true } : null; }
        if ((m = raw.match(rx(`^(.+?),? (nhắc (?:anh|tôi|mình|sếp) .+)$`))) && !raw.match(R_TASK)) {
            const p = m[1].match(rx(`^(?:buổi )?(sáng|trưa|chiều|tối)$`)), pt = p && p[1].toLowerCase(); if (p) m[1] = pt === 'sáng' ? 'sáng mai' : PART[pt] > ctx.now ? pt + ' nay' : m[1];   // "trưa nhắc anh gọi Lan"
            const w = when(m[1], ctx); return !w.bad && !w.rest && (w.date || w.time) ? command(`${m[2]} ${m[1]}`, ctx) : null; }
        if ((m = raw.match(rx(`^(?:(.+?) )?(?:(?:anh|tôi|mình) )?(?:phải )?nhớ (?:phải )?(${VERB}${E}.+)$`)))) {
            const a = m[1] ? when(m[1], ctx) : null, t = `${m[2]}${m[1] ? ' ' + m[1] : ''}`, w = when(t, ctx); return !w.bad && (w.date || w.time) && !(a && a.rest) ? command('nhắc anh ' + t, ctx) : null;
        }
        const w = when(raw, ctx);
        // "14h họp thử", "7h tối họp online": không nói ngày mà giờ rõ là chiều tối và còn chưa tới thì là hôm nay. "7h họp" còn mơ hồ nên để AI hỏi
        if (!w.bad && !w.date && w.time > ctx.now && (rx(`${B}(?:1[3-9]|2[0-3])(?: ?(?:h|g|giờ)|:\\d)`).test(raw) || w.saidPart)) w.date = ctx.today;
        if (w.bad || !w.date || !w.time || STORY.test(w.rest) || !(m = w.rest.match(MEET)) || w.date === ctx.today && w.time <= ctx.now) return null;
        const r = command('đặt lịch ' + raw, ctx); if (r?.do !== 'add') return null;
        const title = tidyTitle(m[1].replace(/^(.+?) (?:ở|tại) .+$/iu, '$1')); return { ...r, bare: true, act: { ...r.act, title: /^(?:Họp|Hẹn|Gặp|Khám|Đi gặp)$/.test(title) ? r.act.title : title } };
    }
    /** Câu trả lời cho "ngày nào, mấy giờ ạ?": "7 giờ", "bảy rưỡi", "tám", "sáng mai". Có ý khác thì trả null. */
    function slotFill(text, part, ctx) {
        let s = trim(text).replace(/^(?:dạ|là|thì|chắc|lúc|vào lúc|vào|khoảng|tầm) /iu, ''); if (rx(`^(?:\\d{1,2}|${NS})$`).test(s)) s += ' giờ';
        const said = rx(`${B}${PERIOD}${E}`).test(s), w = when(said || !part ? s : `${s} ${part}`, ctx);
        return (w.time || w.date) && !w.bad && !w.rest.replace(rx(`^(?:${PERIOD})?$`), '') ? { date: w.date, time: w.time, dur: w.dur, part: w.part } : null;
    }
    /** "đặt lịch cho anh 7 giờ mai ăn sáng": bỏ "cho anh". "cho anh Hùng…" là người khác thì giữ, để AI lo */
    const FOR_ME = rx(`^cho (?:anh|tôi|mình|sếp) (?=\\d|(?:${NW}|lúc|vào|khoảng|tầm|ngày|buổi|sáng|trưa|chiều|tối|đêm|mai|hôm|thứ|chủ nhật|họp|hẹn|gặp|ăn|uống|đi|cà phê|khám|đón|tiễn|tiếp|bay|làm|thăm|học|tập|xem|đánh|chơi|dự|ký|gọi|về)${E})`);
    function forMe(s, people) { const r = s.replace(FOR_ME, ''); return r === s || /^\p{Lu}/u.test(r) || personAt(s.slice(4), people) ? s : r; }

    // ---------- Soát lại mục AI trả về ----------
    /** AI đôi khi ghi cả đoạn suy luận vào tên: lấy đúng phần tên. Tên bình thường thì giữ nguyên. */
    const LABEL = /(?<![\p{L}\p{N}])(?:title|date|time|duration|dueDate|location|deadline|type)["']?\s*[:=]/iu;
    function cleanTitle(t) {
        const s = nfc(t); if (!LABEL.test(s) && !/(?<!\p{L})Sếp (?:chỉ |vừa )?nói\s*:/iu.test(s) && !(s.length > 90 && /→|->|=>/.test(s))) return s;
        const all = [...s.matchAll(/title["']?\s*[:=]\s*["'“]?(.+?)["'”]?(?=\s*[.,;]\s*["']?(?:date|time|duration|dueDate|location|deadline|type)["']?\s*[:=]|\s*[.;]?\s*$)/giu)], last = all.length && all[all.length - 1][1].trim();
        if (last && last.length <= 90 && !LABEL.test(last)) return tidyTitle(last);
        const head = s.split(/ \/ |[(?;:\n]|→|->|=>|\. /)[0].trim(); return LABEL.test(head) || head.length > 90 ? '' : tidyTitle(head);
    }
    /** Lịch AI trả về thiếu ngày hoặc giờ: lấy từ chính câu Sếp nói, rồi mới tới chỗ AI lỡ ghi trong tên */
    function repairEvent(act, text, ctx) {
        const has = { date: Core.validISODate(String(act.date || '').slice(0, 10)), time: !!Core.parseTime(act.time) }, a = { ...act, title: cleanTitle(act.title) };
        if (has.date && has.time) return a;
        const w = when(trim(text), ctx), said = !w.bad, raw = String(act.title || ''), d = raw.match(/date["']?\s*[:=]\s*["']?(\d{4}-\d{2}-\d{2})/iu), t = raw.match(/time["']?\s*[:=]\s*["']?(\d{1,2}:\d{2})/iu);
        if (!has.date) a.date = said && w.date || (d && Core.validISODate(d[1]) && d[1] >= ctx.today ? d[1] : '');
        if (!has.time) a.time = said && w.time || (t && Core.parseTime(t[1])) || '';
        return a;
    }
    /** Các giờ được nói tới trong câu, tính theo vòng 12 tiếng (7:45 sáng và tối coi như một). Bỏ qua thời lượng như "1 giờ". */
    function clocks(t) {
        return [...digits(nfc(t)).matchAll(rx(`(${B}(?:lúc|vào|thành|sang|tới|đến|là) )?(?<![\\p{L}\\p{N}:/.])${T}${E}`, 'giu'))].filter(m => m[1] || m[4] !== undefined || m[5] || m[6] || m[7]).map(m => { let v = m[2] * 60 + (m[5] ? 30 : +(m[6] || 0)); if (m[3]) v = m[2] * 60 - m[4]; return ((v % 720) + 720) % 720; });
    }
    const near12 = (m, base) => { const b = Core.parseTime(base) ? mins(Core.parseTime(base)) : 540; return hhmm(Math.abs(m - b) <= Math.abs(m + 720 - b) ? m : m + 720); };
    /** AI nhét giờ vào tên, hoặc nói một giờ mà điền giờ khác: lấy giờ mà cả Sếp và AI cùng nói. base = giờ đang có của lịch */
    function repairTime(act, base, text, reply, ctx) {
        const a = { ...act }, now = Core.parseTime(a.time) || '', cur = now || Core.parseTime(base) || '', said = clocks(text);
        if (a.title) {
            const w = when(a.title, ctx), ti = w.time && mins(w.time) % 720;
            if (w.time && !w.bad && !w.date && !w.dur && tidyTitle(w.rest)) {
                if (!now || mins(now) % 720 !== ti && said.includes(ti)) a.time = near12(ti, cur);
                if (mins(Core.parseTime(a.time)) % 720 === ti) a.title = tidyTitle(w.rest);
            }
        }
        const have = Core.parseTime(a.time) || cur, both = [...new Set(clocks(reply).filter(x => said.includes(x)))];
        if (have && both.length && !both.includes(mins(have) % 720) || !have && both.length) { const left = both.filter(x => !cur || x !== mins(cur) % 720); if (left.length === 1) a.time = near12(left[0], cur); }
        return a;
    }
    const asking = t => ASKING.test(trim(t));
    /** Câu này nói mục ở đúng ngày iso không? true / false, null = không nhắc ngày nào. Bỏ qua câu nói về lúc nhắc. */
    const SAY_DAY = [
        [rx(`${B}(\\d{4})-(\\d{2})-(\\d{2})${E}`, 'giu'), (m, d) => m[0] === d], [rx(`(?<![\\p{L}\\p{N}/-])(\\d{1,2})(?: ?/ ?| tháng )(\\d{1,2})${E}`, 'giu'), (m, d) => +m[1] === +d.slice(8) && +m[2] === +d.slice(5, 7)],
        [rx(`${B}ngày (\\d{1,2})${E}(?! ?(?:/|-|tháng|nữa))`, 'giu'), (m, d) => +m[1] === +d.slice(8)], [rx(`${B}(?:hôm nay|(?:sáng|trưa|chiều|tối|đêm) nay)${E}`, 'giu'), (m, d, c) => d === c.today],
        [rx(`${B}(?:ngày|sáng|trưa|chiều|tối) mai${E}`, 'giu'), (m, d, c) => d === addDays(c.today, 1)], [rx(`${B}(?:ngày|sáng|trưa|chiều|tối) (?:kia|mốt)${E}`, 'giu'), (m, d, c) => d === addDays(c.today, 2)],
        [rx(`${NOTDAY}${B}(?:thứ (hai|ba|tư|năm|sáu|bảy|bẩy|[2-7])|chủ nhật)${E}`, 'giu'), (m, d) => (m[1] ? WD[m[1].toLowerCase()] : 0) === parse(d).getDay()]];
    function saysDay(t, iso, ctx) {
        const s = digits(nfc(String(t ?? '').replace(/[.!?;\n]+(?=\s|$)/g, ' ¦ '))).split('¦').filter(x => !rx(`${B}nhắc${E}`).test(x)).join(' ¦ '), hit = [];
        SAY_DAY.forEach(([re, ok]) => { for (const m of s.matchAll(re)) hit.push(!!iso && ok(m, iso, ctx)); });
        return hit.length ? hit.includes(true) : null;
    }
    /** Ngày giờ của việc, việc giao, lịch: AI bỏ trống hoặc điền khác thì lấy điều mà cả Sếp và AI cùng nói. rec = mục đang có, null = tạo mới */
    function repairDue(act, rec, text, reply, ctx) {
        const a = { ...act }, k = rec ? rec.k : a.type === 'create_event' ? 'E' : a.type === 'create_task' ? 'T' : 'D', f = k === 'E' ? 'date' : 'dueDate', w = when(trim(text), ctx);
        const iso = v => Core.validISODate(String(v || '').slice(0, 10)) ? String(v).slice(0, 10) : '', cur = iso(a.dueDate || a.date) || iso(rec?.[f]);
        if (w.date && !w.bad && cur !== w.date && saysDay(reply, w.date, ctx) && !(cur && saysDay(reply, cur, ctx))) { a[f] = w.date; if (f === 'dueDate') delete a.date; }
        if (k === 'E') return a;
        const both = [...new Set(clocks(reply).filter(x => clocks(text).includes(x)))], had = Core.timeInText(k === 'T' ? a.deadline || a.time || rec?.deadline : a.content || rec?.note);
        if (both.length === 1 && (!had || mins(had) % 720 !== both[0])) {
            const t = w.time && !w.bad && mins(w.time) % 720 === both[0] ? w.time : near12(both[0], both[0] >= 60 && both[0] < 360 ? '15:00' : '');
            if (k === 'T') { a.deadline = t; if (!iso(a.dueDate || a.date) && !rec) a.dueDate = t > ctx.now ? ctx.today : addDays(ctx.today, 1); } else if (!rec) a.content = [had ? '' : a.content, `Trước ${t}`].filter(Boolean).join('; ');
        }
        return a;
    }
    /** Sếp chữa giờ của lịch vừa đặt: "không, 7 giờ 45 cơ", "sửa lại thành 8 giờ", "không phải 7 giờ mà là 7 giờ 45" */
    function amend(text, time, ctx) {
        let s = trim(text).replace(/,/g, ' ').replace(/\s+/g, ' '); const f = rx(`${B}(?:không|nhầm|sai|sửa|đổi|dời|phải là|ý (?:anh|tôi)|(?:anh|tôi) (?:nói|bảo)|thành|cơ|chứ|mà|đúng)${E}`); if (!f.test(s) || ASKING.test(s)) return null;
        const m = s.match(rx('^(?:không phải|không) .+? mà (?:là )?(.+)$')); if (m) s = m[1];
        const lead = rx('^(?:không phải(?: là)?|không|nhầm(?: giờ)?(?: rồi)?|sai(?: giờ)?(?: rồi)?|ý (?:anh|tôi) là|(?:anh|tôi) (?:nói|bảo|đặt)(?: là)?|sửa(?: lại)?|đổi(?: lại)?|dời(?: lại)?|phải là|là|thành|sang|lịch(?: đó| này)?|cho (?:anh|tôi)|giúp (?:anh|tôi)|em(?: ơi)?|à|ừ) '), tail = / (?:cơ mà|cơ|chứ|mà|mới đúng|nhé|nha|em|ạ)$/iu;
        for (let i = 0; i < 8; i++) s = s.replace(lead, '').replace(tail, '');
        return slotFill(s, time < '11:00' ? 'sáng' : time < '14:00' ? 'trưa' : time < '18:00' ? 'chiều' : 'tối', ctx);
    }
    function command(raw, ctx) {
        const people = ctx.people || []; let m, give = null;
        const vow = body => {
            let p, title; const s = body.replace(/^sẽ /iu, '');
            if ((m = s.match(/^(?:với|cùng) (.+)$/iu)) && (p = personAt(m[1], people) || (x => x && !x.options ? x : null)(assignee(m[1], people)))) title = p.rest.replace(/^(?:(?:là|sẽ|rằng) )+/iu, '');
            else if ((p = personEnd(s, people))) title = /^(?:gọi|gặp|đón|thăm|mời|ghé|đi)$/iu.test(p.rest.split(' ')[0]) ? s : p.rest;
            else { const w = s.split(' '); for (let i = 1; i <= 2 && !p; i++) { p = personAt(w.slice(i).join(' ').replace(/^cho /iu, ''), people); if (p) title = p.rest ? `${w.slice(0, i).join(' ')} ${p.rest}` : (/^(?:gọi|gặp|đón|thăm|mời)/iu.test(s) ? s : ''); } }
            if (!p || !title || !title.trim() || /^(?:và|cùng|với|,)(?: |$)/iu.test(title)) return null;
            return { title, promisedTo: p.name };
        };
        if ((m = raw.match(R_VOW)) || ((m = raw.match(R_TASK)) && (m = m[1].match(R_VOW)))) {
            const w = when(monthEnd(m[1], ctx), ctx); if (w.bad || w.dur) return null;
            const v = vow(w.rest); if (!v) return null;
            return { do: 'add', act: { type: 'create_task', title: tidyTitle(v.title), promisedTo: v.promisedTo, dueDate: w.date || (w.time ? ctx.today : ''), deadline: w.time || partTime(w, ctx), category: 'Cá nhân' } };
        }
        if ((m = raw.match(R_EVENT))) {
            const body = forMe(m[1], people), ev = every(body, ctx), whole = !ev && wholeEvent(body, ctx); if (whole) return whole;
            const w = ev ? { ...ev, time: ev.said ? ev.time : '' } : when(body, ctx); if (w.bad || !w.time && w.dur) return null;
            if (w.time && !w.date && w.time > ctx.now) w.date = ctx.today;
            const late = !!w.time && w.date === ctx.today && w.time < ctx.now; if (late) w.time = '';   // giờ đã qua: hỏi lại
            let title = w.rest, location = ''; const l = title.match(/^(.+?) (?:ở|tại) (.+)$/iu); if (l) { title = l[1]; location = cap(l[2]); }
            title = tidyTitle(title); if (l && /^(?:Họp|Hẹn|Gặp)$/.test(title)) title += ' ở ' + l[2];   // "họp ở Thủ Đức"
            if (!title || /^(?:Họp|Hẹn|Gặp)?$/.test(title) || /^(?:Với|Cho|Để)(?: |$)/.test(title) || /(?<!\p{L})từ \d+ (?:đến|tới) \d+$/iu.test(title)) { if (!/^(?:Với) /.test(title)) return null; title = 'Hẹn ' + title.charAt(0).toLowerCase() + title.slice(1); }
            const act = { type: 'create_event', title, date: w.date, time: w.time, duration: w.dur || 60, location, ...(ev ? { repeat: ev.rule } : {}) };
            return w.time && w.date ? { do: 'add', act } : { do: 'slot', act, part: w.part || w.meal || '', late };   // chỉ thiếu ngày hoặc giờ: hỏi lại ngay, không cần AI
        }
        if ((m = raw.match(R_TASK)) && !(give = m[1].match(R_GIVE))) {
            const ev = every(m[1], ctx); if (!ev && span(m[1], ctx)) return null;   // việc kéo dài nhiều ngày: để AI hỏi là việc hay lịch
            const w = ev || when(dropDue(monthEnd(m[1], ctx), ctx), ctx); if (w.bad || w.date === ctx.today && w.time && w.time < ctx.now) return null;
            if (w.time && !w.date) { w.date = w.time > ctx.now ? ctx.today : addDays(ctx.today, 1); }
            const title = tidyTitle(w.rest); if (!title || wordsN(title) < 2 && title.length < 4 || /^(?:Trước|Sau|Khi|Lúc|Cho|Với|Để|Nếu) /.test(title)) return null;
            return { do: 'add', act: { type: 'create_task', title, dueDate: w.date, deadline: w.time || partTime(w, ctx), category: 'Cá nhân', ...(ev ? { repeat: ev.rule } : {}) } };
        }
        if ((m = give || raw.match(R_GIVE))) {
            if (span(m[1], ctx)) return null; const w = when(dropDue(monthEnd(m[1], ctx), ctx), ctx); if (w.bad || w.dur) return null;
            const p = assignee(w.rest, people) || (rx(`^${VERB}${E}`).test(w.rest) ? personEnd(w.rest, people) : null); if (!p || /^(?:và|cùng|với|,)(?: |$)/iu.test(p.rest)) return null;
            const title = tidyTitle(p.rest); if (wordsN(title) < 2) return null;
            const act = { type: 'create_delegation', assignee: p.name, title, dueDate: w.date || (w.time ? ctx.today : ''), content: w.time ? `Trước ${w.time}` : w.part ? `Buổi ${w.part}` : '' };
            return p.options ? { do: 'who', act, options: p.options } : { do: 'add', act, ...(p.isNew ? { isNew: true } : {}) };
        }
        if ((m = raw.match(R_NOTE))) { const c = cap(m[1]); if (wordsN(c) < 2) return null; return { do: 'add', act: { type: 'create_note', title: c.length > 60 ? c.slice(0, 57).replace(/ \S*$/, '') + '…' : c, content: c } }; }
        if (/^(?:đổi tên|chuyển (?:khoản|tiền|cho|phát))/iu.test(raw)) return null;
        if ((m = raw.match(R_SHIFT)) && !/ (?:sang|qua|đến|tới|vào)$/iu.test(m[1])) {
            const n = /^\d/.test(m[2]) ? +m[2] : num(m[2]), a = when(m[1], ctx), k = kindOf(a.rest); if (!(n > 0) || a.bad) return null;
            const day = /ngày|tuần/iu.test(m[3]); if (day && m[4]) return null;
            return { do: 'edit', type: 'update', ...k, at: { date: a.date, time: a.time, part: a.part }, shift: day ? { days: n * (/tuần/iu.test(m[3]) ? 7 : 1) } : { minutes: n * (/tiếng/iu.test(m[3]) ? 60 : 1) + (m[4] ? 30 : 0) } };
        }
        if ((m = raw.match(R_MOVE))) {
            const sp = span(m[2], ctx); if (sp && !sp.bad && sp.date && !sp.rest) { const a = when(m[1], ctx); return a.bad || !a.rest || ALLOF.test(a.rest) ? null : { do: 'edit', type: 'update', kinds: ['E'], q: kindOf(a.rest).q, at: { date: a.date, time: a.time, part: a.part }, patch: { date: sp.date, to: sp.to, time: '' } }; }
            if (/^tuần (?:sau|tới)$/iu.test(m[2])) { const a = when(m[1], ctx); return a.bad || !a.rest || ALLOF.test(a.rest) ? null : { do: 'edit', type: 'update', ...kindOf(a.rest), at: { date: a.date, time: a.time, part: a.part }, patch: { week: true, time: '' } }; }
            const to = when(monthEnd(m[2], ctx), ctx); if (to.bad || to.rest || to.dur || (!to.date && !to.time)) return null;
            const a = when(m[1], ctx); if (a.bad) return null;
            if (ALLOF.test(a.rest)) return a.date && to.date && !to.time && !a.time ? { do: 'all', type: 'update', date: a.date, to: to.date } : null;
            const k = kindOf(a.rest);
            return { do: 'edit', type: 'update', ...k, at: { date: a.date, time: a.time, part: a.part }, patch: { date: to.date, time: to.time || (to.part && !to.time ? 'part:' + to.part : ''), saidPart: !!to.saidPart } };
        }
        if ((m = raw.match(R_DEL))) {
            const a = when(m[2], ctx); if (a.bad) return null; const t = m[1].toLowerCase();
            return { do: 'edit', type: 'delete', kinds: /việc/.test(t) ? ['T', 'D'] : t === 'ghi chú' ? ['N'] : t === 'lời hứa' ? ['T'] : ['E'], ...(t === 'lời hứa' ? { vow: true } : {}), q: a.rest.replace(/^với /iu, ''), at: { date: a.date, time: a.time, part: a.part } };
        }
        if ((m = raw.match(/^(?:bảo|kêu|dặn) (.+)$/iu)) && (x => x && !(x.isNew && wordsN(x.name) > 1))(assignee(when(m[1], ctx).rest, people))) return command(`giao ${m[1]}`, ctx);   // "bảo Lan mai nộp báo cáo"
        if (!/(?:gần|sắp|suýt|chưa) xong/iu.test(raw) && (m = raw.match(R_DONE1) || raw.match(R_DONE2))) {
            const a = when(m[1].replace(/(?:^| )rồi$/iu, ''), ctx); if (a.bad || !a.rest) return null;
            if (ALLOF.test(a.rest)) return a.date ? { do: 'all', type: 'complete', date: a.date } : null;
            const k = kindOf(a.rest); if (k.kinds[0] === 'E' && k.kinds.length === 1) return null;
            return { do: 'edit', type: 'complete', kinds: k.kinds.filter(x => x !== 'E'), q: k.q, ...(k.vow ? { vow: true } : {}), at: { date: a.date } };
        }
        return told(raw, ctx);
    }
    /** "Lan đã nộp báo cáo", "anh gửi hồ sơ rồi": báo việc đã xong mà không nói chữ "xong" */
    const R_TOLD = [rx(`^(?:(.+?) )?(?:đã|vừa|mới|vừa mới) (?=${VERB}${E})(.+?)(?: rồi)?$`), rx(`^(?:(.+?) )?(?=${VERB}${E})(.+?) rồi$`)];
    function told(raw, ctx) {
        for (const re of R_TOLD) {
            const m = raw.match(re); if (!m) continue; const v = m[2].match(rx(`^${VERB}${E}`))[0].toLowerCase(), a = when(m[2].slice(v.length), ctx); if (a.bad || a.time || !a.rest) return null;
            const out = { do: 'edit', type: 'complete', q: a.rest, verb: v, at: { date: a.date } }; if (!m[1] || /^(?:anh|tôi|mình|sếp)$/iu.test(m[1])) return { ...out, kinds: ['T'] };
            const low = x => nfc(x).toLowerCase(), who = low(m[1].replace(/^@/, '')), n = low(m[1].replace(rx(`^${HON}`), '')), hit = (ctx.people || []).filter(p => low(p) === who || low(p) === n), like = hit.length ? hit : (ctx.people || []).filter(p => low(p).endsWith(' ' + n) || low(p).startsWith(n + ' '));
            return like.length === 1 ? { ...out, kinds: ['D'], who: like[0] } : null;
        }
        return null;
    }
    const SENT = /^(?:nộp|gửi|trình|chuyển|hoàn thành|hoàn thiện|hoàn tất)$/, MADE = /^(?:nộp|gửi|trình|chuyển|làm|soạn|lập|viết|hoàn thành|hoàn thiện|hoàn tất|chuẩn bị|tổng hợp)$/;
    /** Việc tên này có xong khi người ta báo đã làm động từ v không? Nộp rồi thì coi như làm rồi; mới soạn thì chưa phải đã nộp */
    function settles(v, title) { const t = nfc(title).toLowerCase().match(rx(`^${VERB}${E}`))?.[0]; return !t || t === 'báo cáo' ? MADE.test(v) : t === v || SENT.test(v) && MADE.test(t); }

    // ---------- Mức nhắc riêng và giờ đi đường ----------
    const AMT = `(?:nửa tiếng|(?:\\d{1,3}|${NS}) (?:phút|p|ph|tiếng|giờ đồng hồ|ngày|hôm|tuần)(?: rưỡi| (?:\\d{1,2}|${NS}) phút)?)`, AMTH = `(?:${AMT}|[1-6] ?(?:h|giờ))`, ABOUT = '(?:(?:khoảng|tầm|chừng|cỡ|độ|cả|gần) )?';
    function amount(t) {
        const s = nfc(t).toLowerCase(); if (s === 'nửa tiếng') return 30;
        const m = s.match(rx(`^(\\d{1,3}|${NS}) ?(phút|ph|p|tiếng|giờ đồng hồ|giờ|h|ngày|hôm|tuần)(?: (rưỡi)| (\\d{1,2}|${NS}) phút)?$`)); if (!m) return 0;
        const n = x => /^\d/.test(x) ? +x : num(x), u = /^p/.test(m[2]) ? 1 : /^(?:tiếng|giờ|h)/.test(m[2]) ? 60 : m[2] === 'tuần' ? 10080 : 1440; if (m[3] && u !== 60) return 0;
        return n(m[1]) * u + (m[3] ? 30 : 0) + (m[4] ? n(m[4]) : 0) || 0;
    }
    const ME = '(?: (?:cho )?(?:anh|tôi|mình|sếp))?', EVES = '(?:từ |vào )?(?:buổi )?tối (?:ngày |hôm )?(?:hôm )?trước';
    const AHEAD = `(?:(?:từ )?(?:trước|sớm)(?: hơn| trước)?(?: đó| giờ họp)? ${ABOUT}(${AMTH})(?:(?: và|,)(?: trước)? ${ABOUT}(${AMT}|${EVES}))?|(?:từ )?(${AMT}) trước(?: đó)?|(${EVES})(?:(?: và|,)(?: trước)? (${AMT}))?)`;
    const R_AHEAD = rx(`(?:^|,? (?:và |rồi |thì |nhớ |em )*)(?:nhắc|báo)(?: (?:lịch|họp))?${ME}(?: (?:lịch|họp) (?:này|đó))? ${AHEAD}${E}`), R_AFTER = rx(`^(?:nhắc|báo)${ME} (.+?) trước ${ABOUT}(${AMT})$`);
    const THERE = '(?: (?:đến|tới|ra|sang|lên|xuống|qua) (?:đó|nơi|chỗ đó|chỗ họp))?', R_TRIP = rx(`(?:^|,? (?:và |mà |vì )*)(?:(?:anh|tôi|mình|sếp) )?(?:(?:phải|sẽ|cũng) )*(?:(?:đi lại|đi đường|đường đi|đi xe|đi taxi|đi|di chuyển|lái xe|chạy xe|chạy|(?:ra|đến|tới|sang|qua|lên|xuống) (?:đó|nơi))${THERE}(?: cũng)? (?:mất|hết|tốn) ${ABOUT}(${AMTH})|(?:đi đường|đường đi|di chuyển) ${ABOUT}(${AMT})|mất ${ABOUT}(${AMTH}) (?:đi đường|đi xe|đi lại|di chuyển|lái xe|chạy xe))(?: (?:đi đường|đi xe|di chuyển|đường|lận))?${E}`);
    /** "…, nhắc anh trước 1 tiếng", "nhắc từ tối hôm trước", "đi mất 40 phút" → {rest, remind, travel}. head: câu mở đầu bằng lời nhắc. hour: nói "trước 2h", có thể là 2 giờ chiều */
    function pickRemind(text) {
        let s = nfc(text), m, out = { rest: '', remind: null, travel: 0, head: false, hour: false }; const val = x => !x ? null : rx(`^${EVES}$`).test(x) ? 'eve' : amount(x), cut = () => { s = nfc(`${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}`).replace(/ +,/g, ',').replace(/^[ ,]+|[ ,]+$/g, ''); };
        if ((m = s.match(R_AHEAD))) { const l = m.slice(1, 6).map(val).filter(x => x !== null); if (l.some(x => !x)) return null; out.remind = l; out.head = !m.index; out.hour = /\d ?(?:h|giờ)$/iu.test(m[1] || ''); cut(); }
        else if ((m = s.match(R_AFTER)) && amount(m[2])) { const e = rx(`^(?:họp|hẹn|lịch|cuộc|buổi)${E}`).test(m[1]); out.remind = [amount(m[2])]; out.head = e; out.weak = !e; s = e ? m[1] : 'nhắc anh ' + m[1]; }
        if ((m = s.match(R_TRIP))) { const n = amount(m[1] || m[2] || m[3]); if (n < 5 || n > 720) return null; out.travel = n; cut(); }
        if (!out.remind && !out.travel) return null;
        out.rest = s.replace(/^(?:khi|giờ|lúc|của|cho|về|là|có|để|thì|nhé|và) (?!\d)/iu, '').replace(/,? (?:nhé|nha|và|thì|nhớ|em)$/iu, '').trim(); return out;
    }
    const THIS = rx(`^(?:(?:cái )?(?:(?:cuộc|buổi|lịch|việc) )?(?:họp|hẹn|gặp|lịch|cuộc|buổi|việc|cái)?(?: (?:này|đó|đấy|ấy|vừa rồi|vừa đặt|vừa xong|vừa ghi|mới đặt))+)?$`);
    /** undefined = lời nhắc này không chắc là mức nhắc ("nhắc anh trước 5 giờ nộp báo cáo" là hạn 5 giờ), để phần sau hiểu như thường */
    function withRemind(p, ctx) {
        const set = { ...(p.remind ? { remind: p.remind } : {}), ...(p.travel ? { travel: p.travel } : {}) }, edit = x => ({ do: 'edit', type: 'update', at: {}, q: '', kinds: ['E', 'T'], patch: set, ...x });
        if (THIS.test(p.rest)) return p.hour && !p.rest ? undefined : edit({ last: true });
        if (ASKING.test(p.rest) || MANY.test(p.rest) || pickRemind(p.rest)) return null;
        const u = understand(p.rest, ctx), a = u?.act, far = p.remind?.every(x => x === 'eve' || x >= 1440);
        const fits = a && (u.do === 'add' || u.do === 'slot') && (a.type === 'create_event' ? !a.allDay || far && !p.travel : a.type === 'create_task' && !p.travel && !p.hour && a.dueDate && (Core.timeInText(a.deadline) || far));
        const w = when(p.rest, ctx), k = !w.bad && !w.dur && kindOf(w.rest), old = k && (p.head || k.kinds.length < 3) && (k.q || w.date || w.time) && !(p.hour && (k.kinds.length > 1 || k.kinds[0] !== 'E')) ? edit({ ...k, at: { date: w.date, time: w.time, part: w.part } }) : null;
        if (fits) return { ...u, act: { ...a, ...set }, ...(u.bare && old ? { old } : {}) };
        if (p.hour && p.head && old) return null;   // "nhắc anh trước 3h họp với Minh": 3 tiếng hay 3 giờ chiều, để AI hỏi
        return p.weak || p.hour && !old ? undefined : u ? null : old;
    }

    // ---------- Câu hỏi trả lời được từ dữ liệu trên máy ----------
    const only = (s, list) => s.split(' ').filter(Boolean).every(w => list.has(w));
    const S = s => new Set(s.split(' '));
    const ASK_DAY = S('anh toi minh sep em xem cho doc co phai can lam nhung cac lich hop cuoc viec trinh gi nao khong ban the vay a nhi ngay cua thi sao ra buoi hen trong nua'), ASK_FREE = S('anh toi minh sep em xem cho co con nhung cac lich gio luc khi khoang khung nao may khong thi ranh trong tu de hop hen duoc ngay gi the a nhi vay buoi cho');
    function question(raw, ctx) {
        raw = nfc(raw.replace(rx(`${B}(?:cả|nguyên|suốt) ngày(?= (?:mai|kia|mốt)${E})`), 'ngày').replace(rx(`${B}(?:cả|nguyên|suốt) ngày${E}`), ' '));   // hỏi "cả ngày mai có gì" cũng là hỏi ngày mai
        const f = fold(raw).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim(), people = ctx.people || []; let m;
        if (/^(?:bay gio )?(?:la )?may gio(?: roi)?(?: (?:em|vay|the|a|nhi))*$/.test(f)) return { do: 'ask', q: 'clock' };
        if ((m = f.match(/^(hom nay|ngay mai|mai)(?: la)? (?:thu may|ngay (?:may|bao nhieu|nao|gi|thang nao))(?: (?:em|vay|the|a|nhi|roi))*$/))) return { do: 'ask', q: 'date', date: m[1] === 'hom nay' ? ctx.today : addDays(ctx.today, 1) };
        if (/^(?:em |xem |cho anh xem |liet ke )?(?:co |con |nhung |cac )*viec (?:nao|gi)? ?(?:cua anh )?(?:dang |bi |da )*(?:qua han|tre han|tre|cham)(?: (?:khong|nao|vay|the|a|em))*$/.test(f) || /^(?:anh |toi )?(?:co )?(?:bao nhieu|may) viec (?:dang |bi )*(?:qua han|tre)(?: han)?$/.test(f)) return { do: 'ask', q: 'overdue' };
        if (/^(?:anh |toi |minh )?(?:hien |dang )?con (?:bao nhieu|may|nhung) viec(?: (?:nao|gi|chua xong|chua lam|phai lam|dang mo|nua|can lam|vay|the|em|a))*$/.test(f)) return { do: 'ask', q: 'count' };
        if (/^(?:cuoc |lich |buoi )?(?:hop|hen)(?: hop)? (?:tiep theo|sap toi|ke tiep|gan nhat|toi)(?: (?:cua anh|la|luc|may gio|khi nao|voi ai|gi|cai nao|o dau|em|vay|the|a|nao))*$/.test(f)) return { do: 'ask', q: 'next' };
        if (/^(?:nhung |co )?ai (?:dang |con |hay )*(?:tre|no|cham|qua han|chua xong|chua nop)(?: (?:viec|han|anh|gi|khong|nao|vay|the|em|a|cua))*$/.test(f)) return { do: 'ask', q: 'late' };
        if ((m = raw.match(rx('^(?:cho (?:anh|tôi) |xem |đọc )?(?:xin )?(?:số điện thoại|số máy|số|sđt)(?: của)? (.+)$'))) && !/^(?:gì|nào|mấy)/iu.test(m[1])) { const p = personAt(m[1], people); if (p && !p.rest.replace(/^(?:là gì|là bao nhiêu|đâu|là số nào)$/iu, '')) return { do: 'ask', q: 'phone', who: p.name }; }
        if ((m = raw.match(rx('^(?:tìm|xem|mở|đọc)(?: lại)?(?: (?:cho|giúp) (?:anh|tôi))?(?: (?:các|những))? (?:ghi chú|biên bản|sổ tay)(?: (?:về|có|của|cuộc))* (.+)$'))) && !when(m[1], ctx).date && !ASKING.test(m[1])) return { do: 'ask', q: 'find', what: m[1] };
        if ((m = f.match(/^(.*?)\b(tuan nay|tuan sau|tuan toi)\b(.*)$/))) { const o = `${m[1]} ${m[3]}`.replace(/\s+/g, ' ').trim(); if (o && only(o, ASK_DAY) && /\b(?:gi|nao|khong|lich|sao)\b/.test(o)) return { do: 'ask', q: 'week', next: m[2] !== 'tuan nay' }; }
        if (/^em (?:co |dang )*ranh/.test(f)) return null;
        if (/\branh\b/.test(f) || / (?:trong|gio trong) /.test(` ${f} `)) {
            const w = when(raw.replace(rx(`${B}(?:lúc nào|khi nào|giờ nào|mấy giờ)${E}`, 'giu'), ' '), ctx), o = fold(w.rest).replace(/[^a-z0-9 ]+/g, ' ').trim();
            if (!w.bad && !w.dur && only(o, ASK_FREE) && (/\b(?:nao|khong|may)\b/.test(f))) return { do: 'ask', q: 'free', date: w.date, part: w.part, time: w.time };
        }
        if (rx(`${B}bận${E}`).test(raw) && !/\bem (?:co |dang )*ban\b/.test(f)) {   // "9 giờ sáng mai anh có bận không"
            const w = when(raw.replace(rx(`${B}bận${E}`), ' '), ctx); if (w.time && !w.bad && !w.dur && /\bkhong\b/.test(f) && only(fold(w.rest).replace(/[^a-z0-9 ]+/g, ' ').trim(), ASK_FREE)) return { do: 'ask', q: 'free', busy: true, date: w.date, part: w.part, time: w.time };
        }
        const w = when(raw, ctx);
        if (w.date && !w.bad && !w.time && !w.dur) { const o = fold(w.rest).replace(/[^a-z0-9 ]+/g, ' ').trim(); if (o && only(o, ASK_DAY) && /\b(?:gi|nao|khong|lich|ban|sao|hop)\b/.test(o) && !/^(?:hop|lich|viec|hen)$/.test(o)) return { do: 'ask', q: 'day', date: w.date, part: w.part }; }
        return null;
    }

    // ---------- Nghe na ná ----------
    /** Viết lại theo âm: bỏ dấu, gộp các âm đầu và vần hay lẫn */
    function sound(t) {
        return fold(nfc(t)).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim().split(' ').map(w => w.replace(/^ngh/, 'ng').replace(/^gh/, 'g').replace(/^(?:gi|d|r)(?=[aeiouy])/, 'z').replace(/^gi$/, 'zi').replace(/^(?:tr|ch)/, 'c').replace(/^k(?!h)|^q/, 'c').replace(/^ph/, 'f').replace(/^x/, 's').replace(/^nh/, 'n').replace(/nh$/, 'n').replace(/ng$/, 'n').replace(/c[h]?$/, 't').replace(/y/g, 'i')).join(' ');
    }
    function near(a, b) {   // 0..1, sửa ít thì gần 1
        if (a === b) return 1; const m = a.length, n = b.length; let p = Array.from({ length: n + 1 }, (_, i) => i);
        for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; }
        return 1 - p[n] / Math.max(m, n, 1);
    }
    /** Một chữ (hoặc cụm) nghe giống tên nào? Chỉ nhận khi có đúng một tên đủ giống. */
    function likeName(w, people) {
        const lw = nfc(w).toLowerCase(), sw = sound(w), n = lw.split(' ').length;
        const hit = people.filter(p => p.split(' ').length === n).map(p => { const sp = sound(p), flat = fold(p) === fold(w); return { p, s: nfc(p).toLowerCase() === lw ? 2 : flat ? 1.5 : sp === sw ? 1.2 : near(sp, sw) }; }).filter(x => x.s >= (sw.length <= 3 ? .66 : .7)).sort((a, b) => b.s - a.s);
        return hit.length && (hit.length === 1 || hit[0].s > hit[1].s + .05) ? hit[0].p : null;
    }
    const PRON = new Set('anh em toi minh sep ai chi co chu bac ban ho no gi nao may khong day do nay kia ca'.split(' '));
    const SLOT = [
        [rx('^(nhắc |nhắn nhắc )(\\S+(?: \\S+)?)$'), 1], [rx('^()(\\S+(?: \\S+)?)( còn nợ (?:anh |em )?(?:gì|những gì|việc gì).*)$'), 1], [rx('^(.*nợ )(\\S+(?: \\S+)?)( (?:gì|những gì|việc gì|cái gì).*)$'), 1],
        [rx('^((?:giao|phân công)(?: việc)?(?: cho)? |(?:nhờ|bảo|kêu|dặn) )(\\S+(?: \\S+)?)( .+)$'), 1], [rx('^(.*hứa (?:với |gửi |cho |đưa |trả lời |trả |gọi |gọi cho |gửi cho )(?:lại )?)(\\S+(?: \\S+)?)( .+)?$'), 1], [rx('^(.*(?:họp|hẹn|gặp|cà phê|ăn trưa|ăn tối) với )(\\S+(?: \\S+)?)( .+)?$'), 1], [rx('^(.*số (?:điện thoại )?(?:của )?)(\\S+(?: \\S+)?)$'), 1]
    ];
    function fixNames(text, people) {   // sure = chỉ khác dấu; đoán theo âm thì phải hỏi lại
        let s = nfc(text), sure = true;
        for (const [re] of SLOT) {
            const m = s.match(re); if (!m) continue;
            let w = m[2], after = m[3] || ''; const h = w.match(rx(`^${HON}`))[0]; let head = m[1];
            if (h && w.length > h.length) { head += h; w = w.slice(h.length); }
            const ws = (w + after).split(' ').filter(Boolean);
            for (const n of [2, 1]) { const x = ws.slice(0, n).join(' '); if (ws.length < n || PRON.has(fold(ws[0]))) continue; const p = likeName(x, people); if (p) { if (fold(p) !== fold(x)) sure = false; s = nfc(`${head}${p} ${ws.slice(n).join(' ')}`); break; } }
        }
        return { text: s, sure };
    }
    const PHRASES = ['giao ban', 'giao ban đi em', 'khép ngày', 'kế hoạch hôm nay', 'xả việc', 'đọc biên bản', 'chuẩn bị họp', 'hoàn tác', 'hôm nay có gì', 'hôm nay có lịch gì', 'ngày mai có gì', 'ngày mai có lịch gì', 'tuần này có lịch gì', 'tuần sau có lịch gì', 'anh hứa gì với ai', 'việc nào quá hạn', 'ai đang trễ việc', 'cuộc họp tiếp theo mấy giờ', 'còn bao nhiêu việc', 'anh rảnh lúc nào'];
    const RISKY = new Set(['hoàn tác']);
    const phrases = people => PHRASES.map(p => ({ p })).concat(...people.slice(0, 80).map(n => [`nhắc ${n}`, `${n} còn nợ gì`, `anh còn nợ ${n} gì`].map(p => ({ p, n }))));
    /** Giống câu lệnh tới đâu: so cả câu, và từng chữ một (chữ khác hẳn âm thì không phải nghe nhầm) */
    function alike(k, sp) {
        const a = k.split(' '), b = sp.split(' '), all = near(k, sp);
        if (a.length !== b.length) return { s: all - .05, low: all >= .75 ? .4 : 0 };
        return { s: all, low: Math.min(...a.map((w, i) => near(w, b[i]))) };
    }
    /** Chữ bộ nghe chép ra → {text, ask}. ask = chưa chắc, phải hỏi lại. known(text) = câu này app đã hiểu sẵn. */
    function fixHeard(text, { people = [], known = () => false } = {}) {
        let s = nfc(text).replace(/^(?:rời|giời)(?= (?:cuộc|lịch|buổi|việc|họp|hẹn|hết|hạn|lời))/iu, m => /^\p{Lu}/u.test(m) ? 'Dời' : 'dời').replace(/^(?:khi chú|thì chú|ghi trú|gi chú)(?= )/iu, 'Ghi chú');
        if (/^(?:dời|đổi|chuyển|lùi|đẩy) /iu.test(s) && !/ sang /iu.test(s)) s = s.replace(rx(` (?:xăng|giang|rang|xang|san|sáng)(?= (?:\\d|${NW} giờ|thứ|ngày|mai|chủ nhật|sáng|chiều|tối))`), ' sang');
        s = s.replace(/((?:lịch|cuộc|buổi) )học(?= (?:với|cùng) )/iu, '$1họp').replace(/((?:phòng|biên bản|cuộc) )học(?!\p{L})/iu, '$1họp').replace(/(?<!\p{L})triều (?=(?:nay|này|mai|mày)(?!\p{L}))/giu, 'chiều ').replace(/(?<!\p{L})(sáng|trưa|chiều|tối) này(?!\p{L})/giu, '$1 nay').replace(/(?<!\p{L})(sáng|trưa|chiều|tối) (?:mày|mài|mải)(?!\p{L})/giu, '$1 mai');
        const named = fixNames(s, people);
        if (known(s) && named.text.toLowerCase() === s.toLowerCase()) return { text: named.text, ask: false };
        if (known(named.text)) return { text: named.text, ask: !named.sure, was: s };
        const core = trim(s), n = wordsN(core); if (!n || n > 7) return { text: s, ask: false };
        const k = sound(core), list = phrases(people).map(x => ({ ...x, ...alike(k, sound(x.p)) })).sort((a, b) => b.s - a.s), a = list[0], b = list.find(x => sound(x.p) !== sound(a.p)) || { s: 0 };
        if (a.s < .66 || a.low < .3 || a.s - b.s < .03) return { text: s, ask: false };
        return { text: cap(a.p), ask: a.s < .8 || a.low < .5 || !!(a.n && a.s < 1) || RISKY.has(a.p), was: s };
    }

    const calc = { pickRemind, span, every, monthEnd, settles, wholeEvent, asking, saysDay, repairDue, clocks, repairTime, amend, cleanTitle, repairEvent, understand, slotFill, when, digits, trim, personAt, sound, near, likeName, fixNames, fixHeard, phrases, inPart, addDays, PART };
    if (typeof module !== 'undefined' && module.exports) { module.exports = calc; return; }
    root.ThuKyLocal = calc;
})(typeof window !== 'undefined' ? window : globalThis);
