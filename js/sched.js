/*!
 * Thư Ký — Xếp lịch (v8.7)
 *  - Tìm giờ trống qua nhiều ngày cho một cuộc hẹn, kèm tin nhắn mời chọn giờ.
 *  - Xếp việc đang mở vào lịch theo hạn và mức gấp. Ô làm việc là lịch mềm: có họp chen vào thì tự nhường chỗ.
 *  - Dời, lùi hoặc hủy cả loạt lịch; giữ giờ không họp; tổng giờ họp; tìm chỗ trùng.
 *  Mọi phép tính chạy trên máy. AI chỉ giúp hiểu câu nói (trường tool), không tự tính giờ trống.
 *  Dữ liệu thêm: event.work = id việc (hoặc true), event.pin = Sếp đã tự đặt giờ, settings.guard = [{id, wd|date, from, to, text}].
 */
(function (root) {
    'use strict';
    const node = typeof module !== 'undefined' && module.exports, Core = node ? require('./core.js') : root.ThuKyCore, Local = node ? require('./local.js') : root.ThuKyLocal;
    const fold = t => Core.fold(String(t ?? '')).replace(/[^a-z0-9]+/g, ' ').trim(), nfc = t => String(t ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
    const two = n => String(n).padStart(2, '0'), mins = t => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + m; }, hhmm = m => `${two(Math.floor(m / 60))}:${two(m % 60)}`;
    const noon = s => new Date(s + 'T12:00:00'), wdOf = s => noon(s).getDay(), addDays = Local.addDays, up = s => s.charAt(0).toUpperCase() + s.slice(1), low = s => s.charAt(0).toLowerCase() + s.slice(1);
    const DAY = ['Chủ nhật', 'thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy'], dm = s => `${+s.slice(8)}/${+s.slice(5, 7)}`;
    const long = m => { const h = Math.floor(m / 60), r = m % 60; return [h ? h + ' tiếng' : '', r ? r + ' phút' : ''].filter(Boolean).join(' ') || '0 phút'; };
    const B = '(?<![\\p{L}\\p{N}])', E = '(?![\\p{L}\\p{N}])', rx = (s, f = 'iu') => new RegExp(s, f);
    const PARTS = { sáng: ['08:00', '12:00'], trưa: ['11:30', '13:30'], chiều: ['13:00', '17:30'], tối: ['18:00', '21:30'] }, WORK = ['08:00', '17:30'], LUNCH = ['12:00', '13:00'];
    const lenOf = e => e.duration || 60, span = e => [mins(e.time), mins(e.time) + lenOf(e)], onDay = (l, d) => l.filter(e => e.date === d && e.time && !e.allDay);
    const hit = (a, b) => a[0] < b[1] && b[0] < a[1];

    // ---------- Giờ giữ không họp ----------
    const guardsOn = (guards, d) => (guards || []).filter(g => g.date ? g.date === d : g.wd === null || g.wd === undefined || g.wd === wdOf(d));
    const guardAt = (guards, d, a, b) => guardsOn(guards, d).find(g => hit([mins(g.from), mins(g.to)], [a, b])) || null;

    // ---------- Khoảng trống ----------
    /** Các khoảng trống [a,b] (phút) của một ngày. pad: nghỉ giữa hai cuộc; busy: thêm giờ bận */
    function gaps(events, d, { win = WORK, lunch = LUNCH, pad = 0, now = null, busy = [] } = {}) {
        const l = [...onDay(events, d).map(e => { const [a, b] = span(e); return [a - pad - (+e.travel || 0), b + pad]; }), ...busy, ...(lunch ? [lunch.map(mins)] : [])].sort((x, y) => x[0] - y[0]);
        let cur = mins(win[0]); const end = mins(win[1]), out = []; if (now && now.date === d) cur = Math.max(cur, Math.ceil((mins(now.time) + 15) / 15) * 15);
        for (const [a, b] of l) { if (a > cur) out.push([cur, Math.min(a, end)]); cur = Math.max(cur, b); }
        if (end > cur) out.push([cur, end]); return out.filter(([a, b]) => b > a);
    }
    /** Mọi giờ bắt đầu còn trống, có điểm. Điểm thấp là tốt: giờ dễ hẹn, ngày còn nhẹ, gần ngày hơn */
    function openSlots({ events, guards = [], away = () => false, from, to, minutes = 60, part = '', now, pad = 15, after = '', before = '' }) {
        const out = [], win = PARTS[part] || WORK, lunch = part === 'trưa' || part === 'tối' ? null : LUNCH;
        for (let d = from, n = 0; d <= to && n < 62; d = addDays(d, 1), n++) {
            if (d < now.date || from !== to && [0, 6].includes(wdOf(d)) || away(d)) continue;
            const w = [after && after > win[0] ? after : win[0], before && before < win[1] ? before : win[1]], load = onDay(events, d).filter(e => !e.work).reduce((s, e) => s + lenOf(e), 0);
            const busy = guardsOn(guards, d).map(g => [mins(g.from), mins(g.to)]);
            for (const [a, b] of gaps(events, d, { win: w, lunch, pad, now, busy })) for (let t = Math.ceil(a / 30) * 30; t + minutes <= b; t += 30) {
                const good = part ? 0 : t >= 540 && t + minutes <= 690 || t >= 840 && t + minutes <= 990 ? 0 : 1.5;
                out.push({ date: d, time: hhmm(t), minutes, score: good + load / 90 + n * .25 + (t % 60 ? .3 : 0) + (part ? Math.abs(t - a) / 600 : 0) });
            }
        }
        return out;
    }
    /** n giờ để chọn: ưu tiên khác ngày, rồi xen kẽ sáng chiều để người được mời dễ chọn */
    function pickSlots(list, n = 3) {
        const out = [], half = x => x.time < '12:30', cost = x => x.score + out.reduce((s, o) => s + (o.date === x.date ? 6 : 0) + (half(o) === half(x) ? .8 : 0), 0);
        while (out.length < n) {
            let best = null, c = Infinity; for (const x of list) { if (out.some(o => o.date === x.date && Math.abs(mins(o.time) - mins(x.time)) < x.minutes)) continue; const k = cost(x); if (k < c - 1e-9) { c = k; best = x; } }
            if (!best) break; out.push(best);
        }
        return out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    }

    // ---------- Xếp việc vào lịch ----------
    const QUICK = /^(?:goi|nhan|nhac|hoi|uong|don|lay|mua|dong|tra|ky|gui|dat|bao) /, HEAVY = / (?:bao cao|to trinh|ke hoach|ho so|soan|phan tich|tham dinh|de xuat|viet|hop dong|thuyet trinh|phuong an) /;
    /** Việc này cần chừng bao nhiêu phút, khi Sếp chưa nói */
    const guess = t => { const f = fold(t.title) + ' '; return +t.minutes > 0 ? +t.minutes : HEAVY.test(' ' + f) && !QUICK.test(f) ? 60 : QUICK.test(f) ? 15 : 30; };
    const isPoint = t => !!Core.timeInText(t.deadline) && QUICK.test(fold(t.title) + ' ');   // "11h20 gọi Lan" là lời nhắc đúng giờ, không phải việc cần ô thời gian
    function rankOf(t, today) {
        const d = t.dueDate ? Math.round((noon(t.dueDate) - noon(today)) / 864e5) : 14; return Math.max(d, -1) - ({ high: 2, low: -2 }[t.priority] || 0) - (t.promisedTo ? 2 : 0);
    }
    /**
     * Xếp việc đang mở vào khoảng trống. Trả về {put: [{task,date,time,minutes,no,of}], late: việc không kịp hạn, left: việc hết chỗ}.
     * Hạn trước thì xếp trước, gấp hoặc đã hứa được cộng thêm hai ngày. Cộng như vậy mà làm việc khác trễ hạn thì xếp thuần theo hạn.
     * Mỗi ngày tối đa cap phút làm việc riêng, để còn chỗ cho việc bất ngờ.
     */
    function place(o) {
        const a = placeBy(o, true); if (!a.late.length && !a.left.length) return a;
        const b = placeBy(o, false), miss = r => r.late.length + r.left.length + r.put.filter(x => x.task.dueDate && x.task.dueDate < x.date).length; return miss(b) < miss(a) ? b : a;
    }
    function placeBy({ tasks, events, away = () => false, from, to, now, cap = 240, pad = 5, skip = [] }, boost) {
        const l = [...events], put = [], late = [], left = [], has = id => events.some(e => e.work === id && (e.date > now.date || e.date === now.date && span(e)[1] > mins(now.time))), used = {};
        onDayLoop(from, to, d => { used[d] = onDay(events, d).filter(e => e.work).reduce((s, e) => s + lenOf(e), 0); });
        const todo = tasks.filter(t => t.status !== 'done' && !isPoint(t) && !has(t.id) && !skip.includes(t.id)).sort((a, b) => (boost ? rankOf(a, now.date) - rankOf(b, now.date) : 0) || (a.dueDate || '9').localeCompare(b.dueDate || '9') || rankOf(a, now.date) - rankOf(b, now.date));
        for (const t of todo) {
            const need = guess(t), of = need > 120 ? Math.ceil(need / 90) : 1, each = of > 1 ? Math.ceil(need / of / 15) * 15 : need, mine = []; let miss = false;
            const lim = t.dueDate && t.dueDate >= now.date ? t.dueDate : '', limT = lim && Core.timeInText(t.deadline) || '';
            for (let k = 0; k < of; k++) {
                const seek = (capped, gap = pad, till = to) => {
                    for (let d = from; d <= till; d = addDays(d, 1)) {
                        if (d < now.date || [0, 6].includes(wdOf(d)) && from !== to || away(d) || used[d] + each > cap && capped) continue;
                        const g = gaps(l, d, { pad: gap, now }).find(([a, b]) => Math.min(b, d === lim && limT ? mins(limT) : 1440) - a >= each); if (g) return { d, a: Math.ceil(g[0] / 5) * 5 };
                    }
                    return null;
                };
                let s = seek(true); if (lim && (!s || s.d > lim)) s = seek(true, 0, lim) || s; if (!s) { miss = true; break; }   // sát hạn thì chịu xếp liền cuộc họp, không chừa nghỉ
                const x = { task: t, date: s.d, time: hhmm(s.a), minutes: each, no: k + 1, of }; mine.push(x); l.push({ date: s.d, time: x.time, duration: each, work: t.id }); used[s.d] += each;
            }
            if (miss) { mine.forEach(x => { const i = l.findIndex(e => e.work === t.id && e.date === x.date && e.time === x.time); l.splice(i, 1); used[x.date] -= x.minutes; }); left.push(t); continue; }
            put.push(...mine); if (lim && mine.some(x => x.date > lim)) late.push(t);
        }
        return { put: put.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)), late, left };
    }
    function onDayLoop(from, to, fn) { for (let d = from, n = 0; d <= to && n < 62; d = addDays(d, 1), n++) fn(d); }
    /** Ô làm việc bị họp chen vào → chỗ mới gần nhất trong ngày, không thì ngày làm việc sau, tối đa 7 ngày */
    function reseat(block, events, now, away = () => false) {
        const rest = events.filter(e => e.id !== block.id), n = lenOf(block);
        for (let i = 0, d = block.date; i < 8; i++, d = addDays(d, 1)) {
            if (i && ([0, 6].includes(wdOf(d)) || away(d))) continue;
            const l = gaps(rest, d, { pad: 5, now }).filter(([a, b]) => b - a >= n).map(([a, b]) => i ? a : Math.min(Math.max(mins(block.time), a), b - n)).sort((x, y) => Math.abs(x - mins(block.time)) - Math.abs(y - mins(block.time)));
            if (l.length) return { date: d, time: hhmm(Math.ceil(l[0] / 5) * 5) };
        }
        return null;
    }
    /** Ô làm việc sắp tới đang đè lên một cuộc họp thật */
    const crowded = (events, now) => events.filter(e => e.work && !e.pin && e.time && (e.date > now.date || e.date === now.date && e.time > now.time) && onDay(events, e.date).some(o => !o.work && o.id !== e.id && hit(span(e), span(o))));

    // ---------- Dời cả loạt ----------
    /** Lùi n phút. ripple: chỉ lùi cuộc nào bị cuộc trước đè lên ("anh trễ 30 phút") */
    function shiftBy(list, n, ripple) {
        const out = []; let end = -1;
        [...list].sort((a, b) => a.time.localeCompare(b.time)).forEach((e, i) => { const [a, b] = span(e), t = !ripple || !i ? a + n : Math.max(a, end); end = t + b - a; if (t !== a) out.push({ e, date: e.date, time: t >= 0 && t < 1440 ? hhmm(t) : '' }); });
        return out;
    }
    /** Chuyển sang ngày khác, giữ giờ. Giờ đó đã có lịch thì lấy chỗ trống gần nhất */
    function moveTo(list, day, events) {
        const l = events.filter(e => e.date === day && !list.some(x => x.id === e.id)), out = [];
        [...list].sort((a, b) => a.time.localeCompare(b.time)).forEach(e => {
            const n = lenOf(e); let t = mins(e.time), odd = false;
            if (onDay(l, day).some(o => hit([t, t + n], span(o)))) { const g = gaps(l, day, { win: ['07:00', '21:00'], lunch: null }).filter(([a, b]) => b - a >= n).map(([a, b]) => Math.min(Math.max(t, a), b - n)).sort((x, y) => Math.abs(x - t) - Math.abs(y - t)); odd = true; if (g.length) t = g[0]; }
            out.push({ e, date: day, time: hhmm(t), odd }); l.push({ id: e.id, date: day, time: hhmm(t), duration: n });
        });
        return out;
    }

    // ---------- Thống kê ----------
    function stats(events, from, to) {
        const days = []; onDayLoop(from, to, d => {
            const iv = onDay(events, d).filter(e => !e.work).map(span).sort((a, b) => a[0] - b[0]); let m = 0, end = -1; iv.forEach(([a, b]) => { if (b > end) { m += b - Math.max(a, end); end = b; } });
            days.push({ date: d, n: iv.length, minutes: m });
        });
        return { days, n: days.reduce((s, x) => s + x.n, 0), minutes: days.reduce((s, x) => s + x.minutes, 0) };
    }
    function pairs(events, from, to) {
        const out = []; onDayLoop(from, to, d => { const l = onDay(events, d).sort((a, b) => a.time.localeCompare(b.time)); l.forEach((a, i) => l.slice(i + 1).forEach(b => { if (hit(span(a), span(b))) out.push([a, b]); })); }); return out;
    }

    // ---------- Hiểu câu nói ----------
    const HALF = rx(`${B}nửa (?:tiếng|giờ)${E}`, 'giu'), DUR = rx(`${B}(?:(?:trong|khoảng|chừng|tầm|cỡ|dài|kéo dài) )*(\\d{1,3}) (tiếng|giờ đồng hồ|phút)( rưỡi)?${E}(?! nữa)`);
    const PART = '(sáng|trưa|chiều|tối)', NEXT = '(?:sau|tới)';
    const SPANS = [   // [mẫu, m, ngày hôm nay, thứ hôm nay 1–7] → [từ, đến]
        [rx(`${B}(?:trong |vào |của )?(đầu|giữa|cuối) tuần ${NEXT}${E}`), (m, t, w) => { const mo = addDays(t, 8 - w), k = m[1].toLowerCase(); return k === 'đầu' ? [mo, addDays(mo, 1)] : k === 'giữa' ? [addDays(mo, 2), addDays(mo, 3)] : [addDays(mo, 3), addDays(mo, 4)]; }],
        [rx(`${B}(?:trong |vào |của |sang )?tuần ${NEXT}${E}`), (m, t, w) => [addDays(t, 8 - w), addDays(t, 12 - w)]],
        [rx(`${B}(?:trong |vào |của |từ nay đến |cho đến |đến )?(?:hết |cuối )?tuần(?: này| nay)?${E}(?! (?:sau|tới|trước|nữa|sau nữa))`), (m, t, w) => [t, w > 5 ? addDays(t, 7 - w) : addDays(t, 5 - w)]],
        [rx(`${B}(?:trong )?(?:mấy|vài|những|các) (?:ngày|hôm) (?:tới|nữa|sắp tới)${E}|${B}(?:sắp tới|thời gian tới|dạo tới)${E}`), (m, t) => [t, addDays(t, 6)]],
        [rx(`${B}(?:trong )?(\\d{1,2}) ngày (?:tới|nữa)${E}`), (m, t) => [t, addDays(t, Math.min(30, +m[1]) - 1)]]];
    /** Tách khoảng ngày, buổi, thời lượng khỏi câu. {from, to, part, minutes, time, rest, named, bad} */
    function scope(text, ctx) {
        let s = Local.digits(nfc(text)).replace(HALF, '30 phút'), r = { from: '', to: '', part: '', minutes: 0, time: '', named: false, wide: false, bad: false }, m; const w = wdOf(ctx.today) || 7, drop = x => { s = nfc(s.slice(0, x.index) + ' ' + s.slice(x.index + x[0].length)); };
        if ((m = s.match(DUR))) { r.minutes = m[2] === 'phút' ? +m[1] : +m[1] * 60 + (m[3] ? 30 : 0); drop(m); if (r.minutes < 5 || r.minutes > 600) r.bad = true; }
        s = nfc(s.replace(rx(`${B}(?:vào )?(?:(?:lúc|khi|giờ|hôm|ngày|buổi) nào|(?:lúc |vào )?mấy giờ)${E}`, 'giu'), ' '));   // "lúc nào": js/local.js coi là ngày giờ chưa rõ
        if (!rx(`${B}(?:thứ (?:hai|ba|tư|năm|sáu|bảy|[2-7])|chủ nhật) tuần (?:sau|tới|này)${E}`).test(s)) for (const [re, fn] of SPANS) if ((m = s.match(re))) { [r.from, r.to] = fn(m, ctx.today, w); r.named = r.wide = true; drop(m); break; }
        const till = s.match(rx(`${B}(?:từ (?:nay|giờ|hôm nay) )?(?:trước|đến hết|đến|tới)(?: ngày)? (?=(?:thứ|chủ nhật|\\d{1,2} ?(?:/|tháng)|ngày|mai|cuối)${''})`)), q = Local.when(s, ctx);
        if (!q.bad && q.date && !r.named) { r.from = till ? ctx.today : q.date; r.to = q.date; r.named = true; r.wide = !!till && q.date > ctx.today; r.part = q.part; r.time = q.time; s = q.rest; if (!r.minutes) r.minutes = q.dur; }
        else if (!q.bad && q.time && !q.date) { r.time = q.time; s = q.rest; if (!r.minutes) r.minutes = q.dur; }
        else if (q.bad) r.bad = true;
        if (!r.part && (m = s.match(rx(`(?<!(?:ăn|bữa|cơm) )${B}(?:vào )?(?:buổi )?${PART}${E}`)))) { r.part = m[1].toLowerCase(); drop(m); }
        r.rest = s.replace(rx(`${B}(?:vào|trong|lúc|sang)$`), '').trim(); return r;
    }
    const bare = (s, words) => { const w = new Set(words.split(' ')); return fold(s).split(' ').filter(x => x && !w.has(x)).join(' '); };
    const TALK = 'em anh toi minh sep oi orion giup cho ho di nhe nha a voi luon nao the vay nhi hay lam on thu ky gium';
    const HON = '(?:anh|chị|em|cô|chú|bác|bạn|ông|bà)';
    const MEET = `(?:họp|gặp|hẹn|trao đổi|làm việc|nói chuyện|phỏng vấn|tiếp|khám|cà phê|ăn (?:sáng|trưa|tối)|đi gặp|thăm|ghé)`;
    /** "tìm 3 khung giờ tuần sau gặp Minh 1 tiếng", "tuần sau lúc nào rảnh 1 tiếng để họp với Lan", "xếp buổi họp với Minh trong tuần sau" */
    function findAsk(text, ctx) {
        const s = Local.digits(nfc(text)).replace(/[?.!]+$/, ''), f = ` ${fold(s)} `;
        const seek = / (?:khung gio|khoang trong|gio trong|lich trong|gio ranh|lich ranh|thoi gian (?:ranh|trong)|cho trong|slot) /.test(f) && / (?:tim|kiem|goi y|de xuat|chon|cho|xem|kiem tra|con|may|nao) /.test(f), when = / (?:luc|khi|gio|hom|ngay|buoi) nao /.test(f) && / (?:ranh|trong|tien) /.test(f) || / ranh /.test(f) && / (?:nao|khong) /.test(f) || / (?:co the|nen) (?:hop|gap|hen) .*(?:(?:luc|gio|hom|ngay|buoi|khi) nao|may gio) /.test(f), quiet = !/ (?:nhac|bao) /.test(f) && / (?:tim|kiem) (?:cho |giup )?(?:anh |toi |minh |sep )?(?:lay )?(?:khoang |tam |chung )?\d+ (?:tieng|phut) /.test(f);
        const book = s.match(rx(`^(?:.*?${B}(?:ơi|em|giúp|hãy),? )?(?:sắp xếp|xếp|sắp|đặt|lên|hẹn|bố trí|thu xếp|tìm giờ|chọn giờ)(?: (?:giúp|cho|hộ))?(?: (?:anh|tôi|mình|sếp))? (?:lịch |giờ |một |1 |buổi |cuộc )*(${MEET}${E}.*)$`));
        if (!seek && !when && !book && !quiet) return null; if (/ (?:em|ai|ho|no|lan|minh kia) (?:co )?ranh /.test(f) && !/ (?:anh|toi|minh|sep) /.test(f)) return null;
        let n = 3; const c = s.match(rx(`${B}(\\d|một|hai|ba|bốn|năm) (?:khung giờ|khoảng|giờ trống|giờ rảnh|lựa chọn|phương án|chỗ trống|slot)${E}`)); if (c) n = Math.max(1, Math.min(6, /\d/.test(c[1]) ? +c[1] : ['', 'một', 'hai', 'ba', 'bốn', 'năm'].indexOf(c[1].toLowerCase())));
        const r = scope(c ? s.replace(c[0], ' giờ trống ') : s, ctx); if (r.bad || r.time) return null;
        const p = r.rest.match(rx(`${B}(${MEET}${E}.*)$`)); let title = p ? p[1].replace(rx(`${B}(?:lúc|khi|giờ|hôm|ngày|buổi) nào.*$`), '').replace(rx(`${B}(?:anh |tôi |mình )?(?:có )?(?:rảnh|trống)${E}.*$`), '').replace(/ (?:trong|vào|cho|được|thì|để|nhé|đi|giúp|với|nha|ạ|là)$/iu, '').trim() : '';
        if (/^(?:họp|gặp|hẹn|làm việc|khám)$/iu.test(title)) title = up(title); if (title.split(' ').length > 12) return null;
        if (!book && !title && !r.minutes && !r.wide && !c && !/ (?:tim|kiem|goi y|de xuat|chon) /.test(f)) return null;   // "mai anh rảnh lúc nào": câu hỏi thường, js/local.js trả lời
        if (book && !r.wide && !(r.named && (seek || when))) return null;   // "đặt lịch họp với Minh mai": chỉ thiếu giờ, để app hỏi như trước
        if (!r.from) { r.from = ctx.today; r.to = addDays(ctx.today, 7); }
        const said = !title && !p && !when && !seek && !quiet; return said ? null : { do: 'find', n, from: r.from, to: r.to, part: r.part, minutes: r.minutes || 60, title: title ? up(title) : '', sure: !!r.minutes };
    }
    /** "xếp việc tuần này vào lịch", "lên kế hoạch tuần sau", "sắp xếp lại ngày hôm nay" */
    function planAsk(text, ctx) {
        const f = ` ${fold(text)} `.replace(/ hop ly /, ' '); if (!/ (?:xep|sap|len ke hoach|len lich|chia|phan bo|toi uu) /.test(f) || / (?:hop|gap|hen) /.test(f)) return null;
        const r = scope(text, ctx); if (r.bad || r.time || r.minutes) return null;
        if (bare(r.rest, TALK + ' xep sap lai len ke hoach lich viec cong lam chia phan bo toi uu vao cac may nhung het tat ca con dang mo ngay hom tuan trong hop ly khoa hoc gon can phai viec cho')) return null;
        const again = / (?:lai|toi uu) /.test(f); if (!r.named && !/ viec /.test(f) && !/ (?:ke hoach|lich lam) /.test(f)) return null;
        const wd = wdOf(ctx.today) || 7; if (!r.from) { r.from = ctx.today; r.to = wd >= 4 ? addDays(ctx.today, 12 - wd) : addDays(ctx.today, 5 - wd); }
        return { do: 'plan', from: r.from, to: r.to, again };
    }
    const ALL = '(?:hết|tất cả|toàn bộ|mọi|cả|các|những)', EVN = '(?:lịch họp|cuộc họp|buổi họp|cuộc hẹn|lịch hẹn|lịch|họp|cuộc|buổi|hẹn)';
    /** Dời, lùi, hủy cả loạt; hoặc "anh trễ 30 phút" */
    function shiftAsk(text, ctx) {
        const s = Local.digits(nfc(text)).replace(/[.!]+$/, '').replace(HALF, '30 phút').replace(rx(`^(?:(?:em|orion|thư ký)(?: ơi)?,? )?(?:giúp (?:anh|tôi) |cho (?:anh|tôi) )?`), ''); let m;
        const AFTER = '(?:còn lại|sau|sau đó|tiếp theo|phía sau|kế tiếp)';
        if ((m = s.match(rx(`^(?:chắc |hôm nay )?(?:anh|tôi|mình|sếp) (?:(?:bị|sẽ|đang|phải|đến|tới|đi|vào|kẹt xe|họp) )*(?:trễ|muộn|chậm|kẹt|lố giờ)(?: thêm| khoảng| chừng| tầm)* (\\d{1,3}) (phút|tiếng)( rưỡi)?(?:,? (?:thì |nên |em )*(?:dời|lùi|đẩy|chuyển|hoãn)(?: ${ALL})?(?: ${EVN})?(?: ${AFTER})?(?: (?:lùi|lại|xuống|theo|đi|giúp|anh|nhé))*)?$`)))) return { do: 'shift', from: ctx.today, part: '', by: m[2] === 'phút' ? +m[1] : +m[1] * 60 + (m[3] ? 30 : 0), ripple: true, rest: true };
        if (!(m = s.match(rx(`^(dời|dồn|lùi|đẩy|chuyển|hoãn|đổi|hủy|huỷ|xóa|xoá|bỏ) ${ALL}(?: ${ALL})* ${EVN}(?: (.*))?$`)))) return null;
        const kill = /^(?:hủy|huỷ|xóa|xoá|bỏ)$/iu.test(m[1]); let body = ` ${m[2] || ''} `, by = 0, to = '', week = false, x;
        if ((x = body.match(rx(`^(.*?)(?: (?:lùi|lại|thêm|xuống|muộn|chậm|trễ|sớm)(?: hơn| lại| thêm)?)* (\\d{1,3}) (phút|tiếng)( rưỡi)?(?: (?:sau|nữa|lại|nhé|đi))* $`)))) { by = (x[3] === 'phút' ? +x[2] : +x[2] * 60 + (x[4] ? 30 : 0)) * (/ sớm /iu.test(body) ? -1 : 1); body = x[1] + ' '; }
        else if ((x = body.match(rx(`^(.*?) (?:sang|qua|đến|tới|vào) (.+?)(?: (?:nhé|đi|giúp anh))* $`)))) { if (/^tuần (?:sau|tới)$/iu.test(x[2])) week = true; else { const q = Local.when(x[2], ctx); if (q.bad || !q.date || q.time || q.rest) return null; to = q.date; } body = x[1] + ' '; }
        else if (!kill) return null;
        const r = scope(body, ctx); if (r.bad || r.time || r.minutes || bare(r.rest, TALK + ' cua con lai sau do tiep theo phia ngay hom nay lich hop cuoc buoi trong')) return null;
        return { do: kill ? 'cancel' : 'shift', from: r.from || ctx.today, to: r.to || r.from || ctx.today, part: r.part, ...(by ? { by } : {}), ...(to ? { day: to } : {}), ...(week ? { week } : {}), rest: rx(`${B}${AFTER}${E}`).test(body) };
    }
    /** "giữ sáng thứ 6 không họp", "đừng xếp họp sau 5 giờ chiều", "bỏ giữ sáng thứ 6", "đang giữ giờ nào" */
    function guardAsk(text, ctx) {
        const s = Local.digits(nfc(text)).replace(/[.!?]+$/, '').replace(/^(?:em|orion)(?: ơi)?,? /iu, ''), f = ` ${fold(s)} `; let m, body = '', off = false;
        if (/ (?:dang|co) (?:giu|chan) (?:nhung |cac )?(?:gio|buoi|luc|khoang) nao /.test(f) || / gio nao (?:dang )?(?:giu|chan|khong hop) /.test(f)) return { do: 'guards' };
        if ((m = s.match(rx(`^(?:bỏ|thôi|hủy|huỷ|mở|ngừng) (?:giữ|chặn|khóa)(?: giờ| lịch| không họp)? (.+)$`))) || (m = s.match(rx(`^cho (?:họp|xếp họp|đặt họp) lại (.+)$`)))) { body = m[1]; off = true; }
        else if ((m = s.match(rx(`^(?:(?:hãy|nhớ|giúp anh|cho anh) )*(?:giữ|chừa|để trống|để|dành|chặn|khóa)(?: trống| riêng)? (.+?)(?: trống)?,? (?:không|đừng|khỏi)(?: (?:có|xếp|đặt|nhận|cho))*(?: lịch)? họp(?: gì| hành)*(?: (?:nhé|nha|em|hết|cả|đâu))*$`)))) body = m[1];
        else if ((m = s.match(rx(`^(?:đừng|không|khỏi|hạn chế)(?: (?:có|xếp|đặt|nhận|cho|để))*(?: lịch)? họp (?:cho (?:anh|tôi) )?(.+?)(?: (?:nhé|nha|em|nữa))*$`)))) body = m[1];
        else if ((m = s.match(rx(`^((?:(?:buổi )?(?:sáng|trưa|chiều|tối) )?(?:thứ (?:hai|ba|tư|năm|sáu|bảy|\\d)|chủ nhật)(?: .+?)?|(?:mỗi|hằng|hàng|mọi) .+?|(?:sau|trước) \\d.+?),? (?:thì )?(?:đừng|không|khỏi)(?: (?:có|xếp|đặt|nhận|cho|để))*(?: lịch)? họp((?: buổi)?(?: (?:sáng|trưa|chiều|tối))?)(?: (?:nhé|nha|em|nữa))*$`))) && rx(`${B}(?:mỗi|hằng|hàng|mọi)${E}`).test(m[1])) body = `${m[2]} ${m[1]}`;
        else if ((m = s.match(rx(`^(.+?),? (?:anh|tôi|mình|sếp) bận,? (?:thì )?(?:đừng|không|khỏi) (?:có |cho )?(?:xếp|đặt|nhận)(?: (?:gì|lịch|họp|cả|hết|vào|đó|nhé|nha|em))*$`)))) body = m[1];
        else if ((m = s.match(rx(`^(.+?),? (?:thì )?(?:đừng|không|khỏi) (?:để|cho) ai (?:đặt lịch|xếp lịch|đặt|xếp|hẹn|họp|gặp)(?: (?:họp|gặp|lịch))*(?: (?:với |cho )?(?:anh|tôi|mình|sếp))?( .+?)?(?: (?:nhé|nha|em|nữa))*$`)))) body = `${m[2] || ''} ${m[1]}`;
        else if ((m = s.match(rx(`^(?:anh |tôi |mình )(?:không|chẳng)(?: muốn)? họp (.+?)(?: (?:nhé|nha|em|đâu|nữa))*$`))) && rx(`${B}(?:sau|trước|mỗi|hằng|hàng|mọi)${E}`).test(m[1])) body = m[1];
        else return null;
        const every = rx(`${B}(?:mỗi|hằng|hàng|mọi|các)(?: (?:tuần|ngày|thứ(?= (?:hai|ba|tư|năm|sáu|bảy|\\d)))| (?=sáng|trưa|chiều|tối|buổi))?|${B}(?:luôn|cố định|từ nay)${E}`, 'giu'), all = every.test(body); body = nfc(body.replace(every, x => /thứ$/iu.test(x) ? ' thứ ' : ' ')).replace(/\bcủa\b/giu, ' ');
        const lim = body.match(rx(`${B}(sau|trước|từ) (\\d{1,2})(?: ?(?:giờ|h|:) ?(rưỡi|\\d{2})?)(?: ${PART})?${E}(?! (?:đến|tới|-))`)); let from = '', to = '', what = '';
        if (lim) { let h = +lim[2]; const p = (lim[4] || '').toLowerCase(), k = lim[1].toLowerCase(); if (/chiều|tối/.test(p) && h < 12 || !p && h < 7) h += 12; const t = hhmm(h * 60 + (lim[3] === 'rưỡi' ? 30 : +(lim[3] || 0))); if (h > 23) return null; [from, to] = k === 'trước' ? ['00:00', t] : [t, '23:59']; what = `${k === 'trước' ? 'trước' : 'từ'} ${t}`; body = nfc(body.replace(lim[0], ' ')); }
        const q = Local.when(body, ctx); if (q.bad) return null; let part = q.part, rest = q.rest;
        if (!part && (m = rest.match(rx(`${B}(?:buổi |giờ )?${PART}${E}`)))) { part = m[1].toLowerCase(); rest = nfc(rest.replace(m[0], ' ')); }
        if (bare(rest, TALK + ' ngay buoi gio cua vao lich hop trong hom')) return null;
        if (q.time && !lim) { from = q.time; to = hhmm(Math.min(1439, mins(q.time) + (q.dur || 60))); what = `${from} đến ${to}`; } else if (!lim) { if (!part && !q.date) return null; [from, to] = part ? { sáng: ['06:00', '12:00'], trưa: ['11:30', '13:30'], chiều: ['12:00', '18:00'], tối: ['18:00', '23:59'] }[part] || ['18:00', '23:59'] : ['00:00', '23:59']; what = part || 'cả ngày'; }
        const wd = q.date && rx(`${B}(?:thứ|chủ nhật)${E}`).test(body) ? wdOf(q.date) : null; if (q.date && all && wd === null) return null;
        const once = !!q.date && !all, tell = (every, d) => every && PARTS[what] ? nfc(`${every} ${what} ${d === 'ngày' ? '' : d}`) : nfc(`${what === 'cả ngày' && every ? '' : what} ${every} ${d}`);   // "mọi sáng thứ Sáu", "từ 17:00 mỗi ngày"
        return { do: off ? 'unguard' : 'guard', rule: { ...(once ? { date: q.date } : { wd: q.date ? wd : null }), from, to, text: tell(once ? '' : q.date ? 'mọi' : 'mỗi', q.date ? once ? `${DAY[wdOf(q.date)]} ${dm(q.date)}` : DAY[wd] : 'ngày') }, ...(once && wd !== null && !off && !rx(`${B}(?:này|tuần|tới)${E}`).test(body) ? { weekly: { wd, from, to, text: tell('mọi', DAY[wd]) } } : {}) };
    }
    /** "chặn 2 tiếng sáng mai làm tờ trình", "dành 1 tiếng chiều nay đọc hồ sơ" */
    function blockAsk(text, ctx) {
        const s = Local.digits(nfc(text)).replace(/[.!]+$/, '').replace(HALF, '30 phút').replace(/^(?:em|orion)(?: ơi)?,? /iu, ''), m = s.match(rx(`^(?:chặn|giữ chỗ|giữ|dành|để riêng|để|khóa)(?: ra| riêng)?(?: (?:giúp|cho) (?:anh|tôi|mình))? (?=.*\\d{1,3} (?:phút|tiếng))(.+)$`)); if (!m || /(?<!\p{L})(?:không|đừng) (?:xếp |đặt )?họp/iu.test(s)) return null;
        const r = scope(m[1], ctx); if (r.bad || !r.minutes || r.wide && !r.rest) return null; let t = r.rest; for (let i = 0; i < 4; i++) t = t.replace(/^(?:để|cho|mà|vào|việc|anh|tôi|mình|làm(?= (?!việc))) /iu, ''); t = t.replace(/ (?:nhé|nha|đi|em|giúp anh|cho anh)$/iu, '').trim(); if (/^(?:để|cho|làm|làm việc)$/iu.test(t)) t = t === 'làm việc' ? t : '';
        if (!t || t.split(' ').length > 12) return null; return { do: 'block', make: rx(`(?:^| )làm (?!việc)`).test(` ${r.rest}`), from: r.from || ctx.today, to: r.to || r.from || ctx.today, part: r.part, time: r.time, minutes: r.minutes, title: up(t), day: r.named };
    }
    /** "tuần này anh họp bao nhiêu tiếng", "tuần sau hôm nào bận nhất", "mai có trùng lịch không" */
    function askStats(text, ctx) {
        const f = ` ${fold(text)} `, load = / hop (?:bao nhieu|may|tong cong|het|mat) /.test(f) && / (?:tieng|gio|cuoc|buoi|nhieu) /.test(f) || / (?:bao nhieu|may) (?:cuoc|buoi) (?:hop|hen|gap) /.test(f) || / (?:kin|day) lich (?:chua|khong|roi|nhi)|lich (?:da )?(?:kin|day) (?:chua|khong) /.test(f), most = f.match(/ (?:hom|ngay|buoi) nao (?:trong )?(?:tuan (?:nay |sau |toi )?)?(?:la |thi |anh |sep |minh )*(ban|kin|nang|ranh|nhe|thoang|trong)(?: nhat| hon)? /) || f.match(/ (ban|kin|nang|ranh|nhe|thoang) nhat (?:la |vao )*(?:hom|ngay) nao /), clash = / (?:trung|chong|dung|can|de|vuong)(?: (?:gio|lich|nhau|len nhau|cheo))+ /.test(f) && / (?:co|nao|khong|kiem tra|xem|bi) /.test(f);
        if (!load && !most && !clash || most && !/ nhat | ca ngay /.test(f) && !load) return null; const r = scope(nfc(text).replace(/ (?:trọn |nguyên |cả )ngày/giu, ''), ctx); if (r.bad || r.time) return null;
        if (clash && bare(r.rest, TALK + ' lich gio hop cuoc buoi bi trung chong dung can de vuong nhau len cheo co khong kiem tra xem ngay hom con')) return null;
        const w = wdOf(ctx.today) || 7; if (!r.from) [r.from, r.to] = clash ? [ctx.today, addDays(ctx.today, 14)] : [addDays(ctx.today, 1 - w), addDays(ctx.today, 7 - w)]; else if (!clash && r.wide && r.from === ctx.today && / tuan (?:nay )?/.test(f) && !/ tuan (?:sau|toi) /.test(f)) r.from = addDays(ctx.today, 1 - w);
        return { do: clash ? 'clash' : 'stats', from: r.from, to: r.to, ...(most ? { most: /ban|kin|nang/.test(most[1]) ? 'busy' : 'free' } : {}) };
    }
    /** "đổi giờ họp với Minh sang lúc nào rảnh", "xếp lại cuộc họp với Lan sang tuần sau" */
    function reAsk(text, ctx) {
        const s = Local.digits(nfc(text)).replace(/[.!?]+$/, ''), m = s.match(rx(`^(?:(?:em|orion)(?: ơi)?,? )?(?:giúp (?:anh|tôi) )?(?:dời|đổi|chuyển|xếp lại|sắp xếp lại|tìm lại giờ|tìm giờ khác)(?: cho| lại)?(?: giờ| lịch)?(?: (?:cuộc|buổi|lịch))? ((?:họp|gặp|hẹn|cuộc|buổi)?.+?) (?:sang|qua|vào|đến) (.+)$`)) || s.match(rx(`^(?:tìm giờ khác|tìm lại giờ|xếp lại) (?:cho )?(?:cuộc |buổi |lịch )?((?:họp|gặp|hẹn)${E}.*)()$`)); if (!m) return null;
        const free = /(?:lúc|giờ|khi|hôm|ngày|buổi|chỗ) (?:nào|khác)|(?:rảnh|trống)/iu.test(m[2]), r = scope(m[2].replace(/(?:lúc|giờ|khi|hôm|ngày|buổi|chỗ) (?:nào|khác)/giu, ' ').replace(/(?:anh|tôi|mình|đang|còn|mà|là)? ?(?:rảnh|trống|tiện)(?: nhất)?/giu, ' '), ctx);
        if (r.bad || r.time || !free && m[2] && !/^(?:xếp lại|sắp xếp lại)/iu.test(s.replace(/^(?:em|orion)(?: ơi)?,? /iu, '')) || bare(r.rest, TALK + ' khac nao vao trong hon')) return null;
        return { do: 'refind', q: m[1].replace(/^(?:giờ|lịch|cuộc|buổi) /iu, ''), from: r.from || ctx.today, to: r.to || addDays(ctx.today, 7), part: r.part };
    }
    /** "để 15 phút nghỉ giữa các cuộc họp", "không cần nghỉ giữa hai cuộc họp" */
    function restAsk(text) {
        const f = ` ${fold(Local.digits(nfc(text)))} `; if (!/ (?:nghi|trong|cach|gian|dem) .*giua (?:cac |hai |2 |nhung )?(?:cuoc |buoi )?hop /.test(f) && !/ (?:cac|hai|2) (?:cuoc |buoi )?hop (?:phai |nen )?cach nhau /.test(f)) return null;
        const m = f.match(/ (\d{1,2}) phut /); return m && +m[1] <= 60 ? { do: 'rest', minutes: +m[1] } : / (?:khong|khoi|bo) /.test(f) ? { do: 'rest', minutes: 0 } : null;
    }
    const understand = (text, ctx) => nfc(text).split(' ').length > 28 ? null : restAsk(text) || shiftAsk(text, ctx) || guardAsk(text, ctx) || blockAsk(text, ctx) || reAsk(text, ctx) || askStats(text, ctx) || planAsk(text, ctx) || findAsk(text, ctx);

    // ---------- Lời văn ----------
    const nameDay = (d, today) => d === today ? 'hôm nay' : d === addDays(today, 1) ? `ngày mai ${dm(d)}` : `${DAY[wdOf(d)]} ${dm(d)}`;
    const rangeName = (a, b, today) => a === b ? nameDay(a, today) : `từ ${nameDay(a, today)} đến ${nameDay(b, today)}`;
    /** Tin nhắn mời chọn giờ, gửi Zalo */
    function inviteText({ title, slots, you = 'anh/chị', me = 'em' }) {
        const what = title && !/^(?:Họp|Hẹn|Gặp)$/.test(title) ? low(title) : 'trao đổi', n = slots[0].minutes;
        return `Chào ${you}, ${me} muốn hẹn ${what.replace(/^hẹn /, '')} khoảng ${long(n)}. ${up(me)} trống các giờ sau:\n${slots.map((s, i) => `${i + 1}. ${up(DAY[wdOf(s.date)])} ${dm(s.date)}, ${s.time} đến ${hhmm(mins(s.time) + s.minutes)}`).join('\n')}\n${up(you)} chọn giúp ${me} giờ nào tiện nhé. Cảm ơn ${you}!`;
    }
    const noticeText = list => `Xin thông báo thay đổi lịch:\n${list.map(x => `- ${x.title}: ${x.gone ? 'hủy' : `từ ${x.was} chuyển sang ${x.now}`}`).join('\n')}\nMong mọi người sắp xếp giúp. Xin cảm ơn!`;

    const calc = { gaps, openSlots, pickSlots, place, reseat, crowded, shiftBy, moveTo, stats, pairs, scope, findAsk, planAsk, shiftAsk, guardAsk, blockAsk, askStats, reAsk, restAsk, understand, inviteText, noticeText, guardAt, guess, long };
    if (node) { module.exports = calc; return; }

    // ---------- Từ đây dùng dữ liệu và giao diện của app ----------
    const U = () => root.ThuKyPlanner.ui, C = () => root.ThuKyCommands;
    const nowHM = () => new Date().toTimeString().slice(0, 5), nowAt = () => ({ date: todayISO, time: nowHM() }), ctxNow = () => ({ today: todayISO, now: nowHM(), people: [...new Set([...contacts.map(c => c.name), ...delegations.map(d => d.assignee)])].filter(Boolean) });
    /** Số phút nghỉ giữa hai cuộc họp, Sếp chỉnh được bằng lời */
    const rest = () => Number.isFinite(settings.meetPad) ? settings.meetPad : 15;
    const guards = () => (Array.isArray(settings.guard) ? settings.guard : []).filter(g => !g.date || g.date >= todayISO);
    /** Ngày Sếp đi công tác, nghỉ phép: không xếp họp. Ngày lễ trong lịch Google cũng vậy */
    const OFF = /(?:^| )(?:nghi|cong tac|du lich|ve que|tet|quoc khanh|gio to)(?: |$)/, away = d => root.ThuKyDayCal.on(d).some(x => !x.look && (x.mine && OFF.test(fold(x.title)) || x.fest && /(?:nghi|tet|quoc khanh|gio to|giai phong|lao dong)/.test(fold(x.title)) || !x.fest && OFF.test(fold(x.title))));
    const title = e => e.isConfidential ? 'một lịch Mật' : e.title, day = d => nameDay(d, todayISO), post = (t, x = {}) => appendChatMessage('ai', t, x.badges || [], true, null, { local: true, ...x });
    /** Trả lời rồi chờ Sếp chọn bằng nút, bằng số, hoặc "đồng ý" */
    const out = (reply, options, no) => { const ask = options?.length ? { voice: true, say: '', options, ...(no ? { no } : {}) } : null; return { reply, ask }; };
    const done = (fn, msg) => { const r = C().transact(fn); post(msg(r), { badges: r.badges, txId: r.txId }); root.ThuKyPlanner.renderCard(); return r; };

    const book = (s, name) => done(() => { events.push({ id: uid('e'), title: name, date: s.date, time: s.time, duration: s.minutes, location: '', isConfidential: false }); return [`📅 ${s.time} ${fmtDateVN(s.date)}: "${name}", ${long(s.minutes)}`]; }, () => `Dạ, em đặt "${name}" lúc ${s.time} ${day(s.date)} ạ.`);
    async function copy(text, okMsg = 'Đã chép, Sếp dán vào Zalo rồi gửi.') { try { await navigator.clipboard.writeText(text); showToast(okMsg, 'success'); } catch (e) { showToast('Chưa chép được, Sếp giữ vào ô chữ để chép.', 'error'); } }
    /** Ô xem và sửa tin nhắn trước khi chép hoặc chia sẻ. App không tự gửi */
    function letter(name, text, phone) {
        root.ThuKyVoice.end(); const u = U(), box = u.sheet(name), ta = document.createElement('textarea'); ta.rows = Math.min(14, text.split('\n').length + 3); ta.value = text; ta.setAttribute('aria-label', 'Tin nhắn'); box.appendChild(ta);
        const num = String(phone || '').replace(/\D/g, '');
        u.acts(box, u.btn('Chép và mở Zalo', () => { const w = window.open('https://zalo.me/' + num, '_blank', 'noopener'); copy(ta.value); return w; }, 'p'), ...(navigator.share ? [u.btn('Chia sẻ', () => navigator.share({ text: ta.value }).catch(() => {}))] : []), u.btn('Chỉ chép', () => copy(ta.value, 'Đã chép.')));
    }
    const whoIn = t => U().findPerson(t || ''), card = n => contacts.find(c => c.name === n) || {};

    function find(a) {
        const minutes = Math.min(480, Math.max(15, +a.minutes || 60)), from = a.from < todayISO ? todayISO : a.from, base = { events: meetings(), guards: guards(), away, from, to: a.to < from ? from : a.to, minutes, part: PARTS[a.part] ? a.part : '', now: nowAt(), pad: rest() }, name = a.title || 'Cuộc hẹn';
        let list = pickSlots(openSlots(base), a.n || 3), tail = ''; const where = rangeName(base.from, base.to, todayISO);
        if (!list.length) { list = pickSlots(openSlots({ ...base, part: '', from: base.from, to: addDays(base.to, 7), pad: 0 }), a.n || 3); if (!list.length) return out(`Dạ ${where} và tuần kế tiếp em không thấy chỗ nào trống đủ ${long(minutes)} ạ.`); tail = `${up(where)}${base.part ? ` buổi ${base.part}` : ''} không còn chỗ trống đủ ${long(minutes)}. Gần nhất thì có:`; }
        const p = whoIn(name), lines = list.map((s, i) => `${i + 1}. ${up(day(s.date))}, ${s.time} đến ${hhmm(mins(s.time) + minutes)}`).join('\n');
        return out(`${tail || `Dạ, ${where}${base.part ? ` buổi ${base.part}` : ''} Sếp có ${list.length} khung ${long(minutes)} hợp nhất${a.title ? ` để ${low(a.title)}` : ''}:`}\n${lines}\nSếp chọn số mấy để em đặt lịch ạ?${a.sure === false ? ` Em đang tính ${long(minutes)}, khác thì Sếp bảo em.` : ''}`,
            [...list.map((s, i) => ({ label: `${i + 1}. Đặt ${s.time} ${day(s.date)}`, run: () => { book(s, name); } })), { label: `Soạn tin ${p ? `cho ${p}` : 'mời'} chọn giờ`, re: /^(?:soan|viet|gui) (?:tin|loi moi).*$/, run: () => letter('Tin mời chọn giờ', inviteText({ title: p ? name.replace(rx(`(?: với)?(?: ${HON})? ${p}$`), '') : name, slots: list, you: card(p).callAs || p || 'anh/chị', me: card(p).callMe || 'mình' }), card(p).phone) }],
            () => post('Dạ, em chưa đặt gì ạ.'));
    }
    function refind(a) {
        const f = fold(a.q), who = whoIn(a.q), l = events.filter(e => !e.gext && !e.allDay && e.time && (e.date > todayISO || e.date === todayISO && e.time > nowHM()) && (who ? ` ${fold(e.title)} `.includes(` ${fold(who)} `) : f && ` ${fold(e.title)} `.includes(` ${f} `))).sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time)), e = l[0];
        if (!e) return null; const list = pickSlots(openSlots({ events: meetings(), guards: guards(), away, from: a.from, to: a.to, minutes: lenOf(e), part: a.part, now: nowAt(), pad: rest() }), 3);   // giờ cũ vẫn tính là bận, để không gợi ý lại đúng giờ đó
        if (!list.length) return out(`Dạ ${rangeName(a.from, a.to, todayISO)} em không thấy chỗ trống nào đủ ${long(lenOf(e))} cho "${title(e)}" ạ.`);
        return out(`Dạ, "${title(e)}" đang ở ${e.time} ${day(e.date)}. Em thấy trống:\n${list.map((s, i) => `${i + 1}. ${up(day(s.date))}, ${s.time}`).join('\n')}\nSếp chọn số mấy để em dời ạ?`, list.map((s, i) => ({ label: `${i + 1}. Dời sang ${s.time} ${day(s.date)}`, run: () => { C().edit([{ id: e.id, patch: { date: s.date, time: s.time } }], () => `Dạ, em dời "${title(e)}" sang ${s.time} ${day(s.date)} ạ.`); } })), () => post('Dạ, em giữ nguyên ạ.'));
    }

    // ---------- Bảng xếp việc ----------
    function plan(a) {
        const from = a.from < todayISO ? todayISO : a.from, to = a.to < from ? from : a.to, off = new Set(), len = {};
        const old = a.again ? events.filter(e => typeof e.work === 'string' && !e.pin && e.date >= from && e.date <= to && !(e.date === todayISO && e.time <= nowHM()) && tasks.some(t => t.id === e.work && t.status !== 'done')) : [];
        const calcNow = () => place({ tasks: tasks.map(t => len[t.id] ? { ...t, minutes: len[t.id] } : t), events: meetings().filter(e => !old.includes(e)), away, from, to, now: nowAt(), skip: [...off] });
        let r = calcNow(); if (!r.put.length && !r.left.length) return out(tasks.some(t => t.status !== 'done') ? 'Dạ các việc đang mở đều đã có chỗ trong lịch rồi ạ.' : 'Dạ Sếp không còn việc nào đang mở để xếp ạ.');
        root.ThuKyVoice.end(); const u = U(), box = u.sheet('Xếp việc vào lịch'), body = document.createElement('div'); box.insertAdjacentHTML('beforeend', `<p>Em xếp quanh các cuộc họp, việc gần hạn trước, mỗi ngày tối đa 4 tiếng. Đổi số phút thì em tính lại. Có họp chen vào, em tự dời ô làm việc.</p>`); box.appendChild(body);
        const draw = () => {
            body.innerHTML = ''; let last = '';
            r.put.forEach(x => {
                if (x.date !== last) { last = x.date; const l = stats(meetings(), x.date, x.date); u.head(body, `${up(day(x.date))}${l.n ? `, ${l.n} cuộc họp` : ''}`); }
                const s = document.createElement('select'); s.setAttribute('aria-label', 'Số phút cho ' + x.task.title); s.style.cssText = 'width:auto;flex:none'; const cur = guess(len[x.task.id] ? { ...x.task, minutes: len[x.task.id] } : x.task); [...new Set([15, 30, 45, 60, 90, 120, 180, 240, cur])].sort((p, q) => p - q).forEach(m => s.add(new Option(`${m} phút`, m, false, m === cur)));
                s.onchange = () => { len[x.task.id] = +s.value; r = calcNow(); draw(); };
                const b = u.btn('Bỏ', () => { off.add(x.task.id); r = calcNow(); draw(); }); b.setAttribute('aria-label', 'Không xếp ' + x.task.title);
                u.row(body, `${x.time} ${x.task.title}${x.of > 1 ? ` (${x.no}/${x.of})` : ''}`, [x.task.dueDate ? `${x.task.dueDate < todayISO ? 'Quá hạn' : 'Hạn'} ${fmtDateVN(x.task.dueDate)}` : 'Chưa có hạn', x.task.promisedTo && `hứa với ${x.task.promisedTo}`].filter(Boolean).join(', ') + (r.late.includes(x.task) ? ' ⚠ trễ hạn' : ''), ...(x.no === 1 ? [s, b] : []));
            });
            if (r.late.length) body.insertAdjacentHTML('afterbegin', `<div class="pl-warn">${r.late.length} việc không còn chỗ trước hạn. Sếp nên dời bớt họp, giao lại hoặc xin lùi hạn.</div>`);
            if (r.left.length) { u.head(body, `Chưa có chỗ (${r.left.length})`); r.left.slice(0, 8).forEach(t => u.row(body, t.title, t.dueDate ? 'Hạn ' + fmtDateVN(t.dueDate) : 'Chưa có hạn')); }
            if (!r.put.length) u.row(body, 'Không còn việc nào để xếp');
            const n = new Set(r.put.map(x => x.task.id)).size; go.disabled = !n; go.textContent = n ? `Đặt ${n} việc vào lịch` : 'Chưa có việc nào';
        };
        const go = u.btn('', () => {
            const put = r.put; u.onClose(null); root.ThuKyPlanner.closeSheet();
            done(() => {
                old.forEach(e => { const i = events.indexOf(e); if (i >= 0) events.splice(i, 1); });
                put.forEach(x => { const t = tasks.find(y => y.id === x.task.id); if (!t) return; if (len[t.id]) t.minutes = len[t.id]; events.push({ id: uid('e'), title: `Làm: ${t.title}${x.of > 1 ? ` (${x.no}/${x.of})` : ''}`, date: x.date, time: x.time, duration: x.minutes, location: '', isConfidential: !!t.isConfidential, work: t.id }); });
                return put.slice(0, 8).map(x => `📅 ${fmtDateVN(x.date)} ${x.time}: ${x.task.isConfidential ? 'một việc Mật' : x.task.title}`).concat(put.length > 8 ? [`📅 và ${put.length - 8} ô nữa`] : []);
            }, () => `Dạ, em xếp ${new Set(put.map(x => x.task.id)).size} việc vào lịch ${rangeName(from, to, todayISO)} ạ. Việc nào xong Sếp báo, em tự bỏ ô còn lại.`);
        }, 'p');
        draw(); u.acts(box, go, u.btn('Để sau', () => root.ThuKyPlanner.closeSheet())); return { opened: true };
    }

    // ---------- Dời, hủy cả loạt ----------
    function many(a) {
        const now = nowHM(), end = a.to || a.from, inPart = e => Local.inPart(e.time, a.part || ''), l = meetings().filter(e => !e.work && e.date >= a.from && e.date <= end && !(e.date === todayISO && e.time <= now) && inPart(e)), own = l.filter(e => !e.gext), theirs = l.length - own.length;
        const where = `${a.part ? `${a.part} ` : ''}${rangeName(a.from, end, todayISO)}`.replace(/^(sáng|chiều|tối) hôm nay$/, '$1 nay').replace(/^(sáng|chiều|tối) ngày mai.*$/, '$1 mai');
        if (!l.length) return out(`Dạ ${where} Sếp không còn cuộc họp nào ạ.`); const note = theirs ? `\n${theirs} cuộc nằm trên lịch Google em chỉ đọc được, Sếp tự đổi giúp em.` : '';
        if (!own.length) return out(`Dạ ${where} có ${theirs} cuộc họp, nhưng đều nằm trên lịch Google em chỉ đọc được. Sếp đổi trong Google Calendar giúp em ạ.`);
        const tell = list => ({ label: 'Soạn tin báo mọi người', run: () => letter('Tin báo đổi lịch', noticeText(list)) });
        if (a.do === 'cancel') return out(`Em xác nhận lại: hủy ${own.length} cuộc họp ${where}:\n${own.map(e => `- ${e.time} ${title(e)}`).join('\n')}${note}\nSếp đồng ý không ạ?`, [{ label: `Hủy ${own.length} cuộc họp`, yes: true, run: () => { const g = own.map(e => ({ title: e.title, gone: true })); C().edit(own.map(e => ({ id: e.id, gone: true })), () => `Dạ, em hủy ${own.length} cuộc họp ${where} ạ.`, [tell(g)]); } }, { label: 'Thôi, giữ nguyên', run: () => post('Dạ, em giữ nguyên ạ.') }], () => post('Dạ, em giữ nguyên ạ.'));
        let ch; if (a.by) { ch = []; [...new Set(own.map(e => e.date))].forEach(d => ch.push(...shiftBy(own.filter(e => e.date === d), a.by, a.ripple))); }
        else if (a.week) ch = own.map(e => ({ e, date: addDays(e.date, 7), time: e.time })); else ch = moveTo(own, a.day, meetings());
        if (ch.some(x => !x.time)) return out('Dạ, dời như vậy thì có cuộc sang ngày hôm sau. Sếp nói giúp em ngày nào ạ?'); if (!ch.length) return out('Dạ, các cuộc họp vốn đã ở giờ đó rồi ạ.');
        const others = meetings().filter(e => !ch.some(x => x.e.id === e.id) && !e.work), bad = ch.filter(x => others.some(o => o.date === x.date && hit([mins(x.time), mins(x.time) + lenOf(x.e)], span(o)))), last = ch.filter(x => mins(x.time) + lenOf(x.e) > 1080);
        const list = ch.map(x => ({ title: x.e.title, was: `${x.e.time} ${day(x.e.date)}`, now: `${x.time} ${day(x.date)}` }));
        return out(`${a.ripple ? `Dạ, em lùi ${ch.length} cuộc bị ảnh hưởng` : `Dạ, em dời ${ch.length} cuộc họp ${where}`}:\n${ch.map(x => `- ${title(x.e)}: ${x.e.time} → ${x.time}${x.date !== x.e.date ? ' ' + day(x.date) : ''}${x.odd ? ' (giờ cũ hôm đó đã có lịch)' : ''}`).join('\n')}${bad.length ? `\n⚠ ${bad.length} cuộc sẽ trùng với lịch khác.` : ''}${last.length ? `\n⚠ ${last.length} cuộc kết thúc sau 18:00.` : ''}${note}\nSếp đồng ý không ạ?`,
            [{ label: `Đồng ý, dời ${ch.length} cuộc`, yes: true, run: () => { C().edit(ch.map(x => ({ id: x.e.id, patch: { time: x.time, ...(x.date !== x.e.date ? { date: x.date } : {}) } })), () => `Dạ, em dời ${ch.length} cuộc họp rồi ạ.`, [tell(list)]); } }, { label: 'Thôi, giữ nguyên', run: () => post('Dạ, em giữ nguyên ạ.') }], () => post('Dạ, em giữ nguyên ạ.'));
    }

    // ---------- Giữ giờ, giữ chỗ ----------
    const sameRule = (a, b) => (a.date || '') === (b.date || '') && (a.wd ?? null) === (b.wd ?? null) && mins(a.from) < mins(b.to) && mins(b.from) < mins(a.to);
    const setGuards = l => { settings.guard = l; saveAllData(); };
    const inRule = g => meetings().filter(e => !e.work && (e.date > todayISO || e.date === todayISO && e.time > nowHM()) && e.date <= addDays(todayISO, 14) && guardAt([g], e.date, ...span(e)));
    function guard(a) {
        const g = { id: uid('g'), ...a.rule }; setGuards([...guards().filter(x => !(x.text === g.text)), g]);
        const l = inRule(g), has = l.length ? ` Lưu ý giờ đó đang có ${l.length} cuộc họp: ${l.slice(0, 3).map(e => `${title(e)} ${e.time} ${day(e.date)}`).join('; ')}.` : '';
        const drop = { label: 'Bỏ giữ giờ này', run: () => { setGuards(guards().filter(x => x.id !== g.id)); post('Dạ, em bỏ rồi ạ.'); } };
        return out(`Dạ, em giữ trống ${g.text}. Từ giờ em không gợi ý họp vào đó, và ai đặt vào thì em báo Sếp ạ.${has}`, [...(a.weekly ? [{ label: `Giữ cả ${a.weekly.text}`, run: () => { setGuards([...guards().filter(x => x.id !== g.id), { id: uid('g'), ...a.weekly }]); post(`Dạ, em giữ trống ${a.weekly.text} ạ.`); } }] : []), drop]);
    }
    function guardList() {
        const l = guards(); if (!l.length) return out('Dạ em chưa giữ giờ nào ạ. Sếp nói "giữ sáng thứ Sáu không họp" là em giữ.');
        return out(`Em đang giữ trống:\n${l.map(g => `- ${up(g.text)}`).join('\n')}`, l.slice(0, 6).map(g => ({ label: `Bỏ: ${g.text}`, run: () => { setGuards(guards().filter(x => x.id !== g.id)); post(`Dạ, em không giữ ${g.text} nữa ạ.`); } })));
    }
    function unguard(a) { const l = guards(), r = a.rule, gone = l.filter(g => sameRule(g, r) || r.date && g.wd === wdOf(r.date) && mins(g.from) < mins(r.to) && mins(r.from) < mins(g.to)); if (!gone.length) return guardList(); setGuards(l.filter(g => !gone.includes(g))); return out(`Dạ, em không giữ ${gone.map(g => g.text).join(', ')} nữa ạ.`); }
    function block(a) {
        const ws = fold(a.title).split(' ').filter(w => w.length > 2), t = tasks.find(x => x.status !== 'done' && ws.length && ws.every(w => ` ${fold(x.title)} `.includes(` ${w} `))), base = { events: meetings(), away: () => false, from: a.from, to: a.to, minutes: a.minutes, part: a.part, now: nowAt(), pad: 0 };
        const put = s => { events.push({ id: uid('e'), title: 'Làm: ' + (t ? t.title : a.title), date: s.date, time: s.time, duration: a.minutes, location: '', isConfidential: !!t?.isConfidential, work: t ? t.id : true, ...(a.time ? { pin: true } : {}) }); return [`📅 ${s.time} ${fmtDateVN(s.date)}: Làm "${t?.isConfidential ? 'một việc Mật' : t ? t.title : a.title}", ${long(a.minutes)}`]; };
        const say = s => `Dạ, em giữ ${s.time} đến ${hhmm(mins(s.time) + a.minutes)} ${day(s.date)} để ${low(t && !t.isConfidential ? t.title : `${a.make ? 'làm ' : ''}${low(a.title)}`)} ạ.`;
        if (a.time) { const o = onDay(meetings(), a.from).find(e => hit(span(e), [mins(a.time), mins(a.time) + a.minutes])), s = { date: a.from, time: a.time }, r = C().transact(() => put(s)); return { reply: say(s) + (o ? ` Lưu ý giờ đó đang có "${title(o)}" lúc ${o.time}.` : ''), badges: r.badges, txId: r.txId }; }
        const l = openSlots(base).sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time)), s = l[0]; if (s) { const r = C().transact(() => put(s)); return { reply: say(s), badges: r.badges, txId: r.txId }; }
        const next = pickSlots(openSlots({ ...base, part: '', to: addDays(a.to, 7) }), 3); if (!next.length) return out(`Dạ, em không thấy chỗ trống nào đủ ${long(a.minutes)} trong tuần tới ạ.`);
        return out(`Dạ, ${a.part ? a.part + ' ' : ''}${rangeName(a.from, a.to, todayISO)} không còn chỗ trống đủ ${long(a.minutes)}. Gần nhất có:\n${next.map((x, i) => `${i + 1}. ${up(day(x.date))}, ${x.time}`).join('\n')}\nSếp chọn số mấy ạ?`, next.map((x, i) => ({ label: `${i + 1}. Giữ ${x.time} ${day(x.date)}`, run: () => { done(() => put(x), () => say(x)); } })), () => post('Dạ, em chưa giữ gì ạ.'));
    }

    // ---------- Hỏi về lịch ----------
    function statsSay(a) {
        const s = stats(meetings(), a.from, a.to), l = s.days.filter(d => d.n), name = a.from === a.to ? day(a.from) : `Từ ${day(a.from)} đến ${day(a.to)}`; if (!l.length) return out(`Dạ ${low(name)} Sếp không có cuộc họp nào ạ.`);
        if (a.most) { const w = s.days.filter(d => ![0, 6].includes(wdOf(d.date)) && d.date >= todayISO), b = [...(w.length ? w : s.days)].sort((x, y) => a.most === 'busy' ? y.minutes - x.minutes : x.minutes - y.minutes)[0]; return out(`Dạ, ${a.most === 'busy' ? 'bận nhất' : 'rảnh nhất'} là ${day(b.date)}: ${b.n ? `${b.n} cuộc họp, ${long(b.minutes)}` : 'không có cuộc họp nào'} ạ.`); }
        const top = [...l].sort((x, y) => y.minutes - x.minutes)[0]; return out(`${up(name)}, Sếp có ${s.n} cuộc họp, tổng ${long(s.minutes)}${s.days.length < 5 ? '' : `, bằng ${Math.round(s.minutes / 24)}% giờ làm của tuần`}:\n${l.map(d => `- ${up(day(d.date))}: ${d.n} cuộc, ${long(d.minutes)}`).join('\n')}${l.length > 1 && top.minutes > 240 ? `\nNặng nhất là ${day(top.date)}. Sếp muốn nhẹ bớt thì bảo em dời.` : ''}`);
    }
    function clashSay(a) {
        const from = a.from < todayISO ? todayISO : a.from, l = pairs(meetings(), from, a.to).filter(([x]) => x.date > todayISO || span(x)[1] > mins(nowHM())); if (!l.length) return out(`Dạ ${rangeName(from, a.to, todayISO)} không có lịch nào trùng giờ ạ.`);
        const [x, y] = l[0], mv = [x, y].filter(e => !e.gext).sort((p, q) => !!q.work - !!p.work || lenOf(p) - lenOf(q)), opt = mv.map(e => { const s = reseat(e, meetings(), nowAt(), away); return s && { label: `Dời "${title(e)}" sang ${s.time}${s.date !== e.date ? ' ' + day(s.date) : ''}`, run: () => { C().edit([{ id: e.id, patch: s }], () => `Dạ, em dời "${title(e)}" sang ${s.time} ${day(s.date)} ạ.`); } }; }).filter(Boolean);
        return out(`Có ${l.length} chỗ trùng giờ:\n${l.slice(0, 6).map(([p, q]) => `- ${up(day(p.date))}: ${title(p)} (${p.time}, ${long(lenOf(p))}) và ${title(q)} (${q.time})`).join('\n')}${opt.length ? '\nSếp muốn em dời cái nào ạ?' : ''}`, opt);
    }

    function restSet(a) {
        settings.meetPad = a.minutes; saveAllData(); const l = meetings().filter(e => !e.work && e.time && e.date >= todayISO && e.date <= addDays(todayISO, 7)).sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time)), tight = l.filter((e, i) => i && l[i - 1].date === e.date && span(e)[0] - span(l[i - 1])[1] < a.minutes);
        return out(`${a.minutes ? `Dạ, từ giờ em chừa ${a.minutes} phút giữa hai cuộc họp khi tìm giờ ạ.` : 'Dạ, từ giờ em xếp họp liền nhau được ạ.'}${tight.length ? ` Lịch đã đặt em giữ nguyên, 7 ngày tới có ${tight.length} chỗ sát nhau: ${tight.slice(0, 3).map(e => `${title(e)} ${e.time} ${day(e.date)}`).join('; ')}.` : ''}`);
    }
    const DO = { rest: restSet, find, refind, plan, shift: many, cancel: many, guard, unguard, guards: guardList, block, stats: statsSay, clash: clashSay };
    const run = a => a && DO[a.do] ? DO[a.do](a) : null;
    const handleLocal = (f, text) => run(understand(text, ctxNow()));
    /** AI hiểu câu và điền tool, app tính. Ngày giờ sai khuôn thì bỏ qua */
    function fromAI(t) {
        const d = v => Core.validISODate(String(v || '').slice(0, 10)) ? String(v).slice(0, 10) : '', n = v => Math.round(+v) || 0, part = PARTS[String(t?.part || '').toLowerCase()] ? String(t.part).toLowerCase() : ''; if (!t || !t.do) return null;
        const from = d(t.from) || todayISO, to = d(t.to) && d(t.to) >= from ? d(t.to) : from, name = nfc(t.title).slice(0, 90);
        if (t.do === 'find') return find({ from, to: d(t.to) ? to : addDays(from, 7), part, minutes: n(t.minutes) || 60, n: Math.min(6, n(t.count) || 3), title: name, sure: !!n(t.minutes) });
        if (t.do === 'plan') return plan({ from, to: d(t.to) ? to : addDays(from, 5), again: /lại|tối ưu/iu.test(name) });
        if (t.do === 'shift' && (n(t.minutes) || d(t.newDate))) return many({ do: 'shift', from, to, part, ...(d(t.newDate) ? { day: d(t.newDate) } : { by: n(t.minutes) }) });
        if (t.do === 'cancel') return many({ do: 'cancel', from, to, part });
        if (t.do === 'block' && n(t.minutes) && name) return block({ from, to, part, time: Core.parseTime(t.time) || '', minutes: Math.min(480, n(t.minutes)), title: name });
        if (t.do === 'stats') return statsSay({ from, to }); if (t.do === 'clash') return clashSay({ from, to: d(t.to) ? to : addDays(from, 14) });
        return null;
    }

    // ---------- Ô làm việc tự nhường chỗ ----------
    /** Dời các ô làm việc bị cuộc họp đè lên. Trả về các dòng kết quả, chưa lưu */
    function giveWay() {
        const now = nowAt(), rows = [];
        crowded(meetings(), now).forEach(b => { const s = reseat(b, meetings(), now, away); if (!s) return; const was = `${b.time} ${fmtDateVN(b.date)}`; b.date = s.date; b.time = s.time; rows.push(`↪ "${title(b)}" nhường chỗ: ${was} → ${s.time} ${fmtDateVN(s.date)}`); }); return rows;
    }
    /** Lịch mới tới từ Google hoặc máy kia cũng có thể đè lên ô làm việc */
    function tick() {
        if (!crowded(meetings(), nowAt()).length || document.querySelector('#pl-sheet')) return; const hot = crowded(meetings(), nowAt()).map(e => e.id), r = C().transact(giveWay); if (!r.badges.length) return;
        showToast(`Có họp chen vào, em dời ${r.badges.length} ô làm việc sang chỗ trống.`, 'info', { label: 'Hoàn tác', fn: () => { if (C().undo(r.txId)) { events.forEach(e => { if (hot.includes(e.id)) e.pin = true; }); saveAllData(); } } });
    }
    /** Việc xong hoặc bị xóa thì các ô còn lại của nó cũng hết cần */
    function free(taskId) { const now = nowHM(); events.filter(e => e.work === taskId && (e.date > todayISO || e.date === todayISO && e.time > now)).forEach(e => events.splice(events.indexOf(e), 1)); }
    /** Giờ gợi ý khi Sếp mới nói ngày: "Hôm đó còn trống 09:00, 14:00" */
    function hint(date, part, minutes = 60) { if (!date || part === 'đêm') return ''; const l = pickSlots(openSlots({ events: meetings(), guards: guards(), away: () => false, from: date, to: date, minutes, part: PARTS[part] ? part : '', now: nowAt() }), 3); return l.length ? ` Còn trống ${l.map(s => s.time).join(', ')}.` : ''; }
    function init() { setTimeout(tick, 5000); setInterval(tick, 60000); }
    root.ThuKySched = { ...calc, run, fromAI, handleLocal, giveWay, free, hint, letter, copy, init, tick, get guards() { return guards(); }, guardFor: e => e.work || e.allDay || !e.time ? null : guardAt(guards(), e.date, ...span(e)), knows: t => !!understand(t, ctxNow()) };
})(typeof window !== 'undefined' ? window : globalThis);
