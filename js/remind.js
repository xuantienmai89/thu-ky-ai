/*!
 * Orion — Nhắc giờ (v7.9). Một chỗ tính mốc nhắc cho cả app và Google Calendar (js/gcal-sync.js), để hai bên không lệch nhau.
 *  Lịch họp: nhắc trước theo mức chung trong Cài đặt hoặc mức riêng của lịch đó, và nhắc khi tới giờ. Có giờ đi đường thì nhắc giờ phải đi.
 *  Việc có giờ cụ thể ("11h20 gọi Lan"): nhắc trước, nhắc đúng giờ, quá giờ mà chưa xong thì nhắc lại một lần.
 *  App bị đóng hay iPhone khóa màn hình thì phần này không chạy được: khi đó chuông ngoài app (js/bell.js, v8.8) và Google Calendar lo.
 */
(function (root) {
    'use strict';
    const node = typeof module !== 'undefined' && module.exports, Core = node ? require('./core.js') : root.ThuKyCore;
    const LATE_MIN = 10;   // mở app trễ trong khoảng này thì vẫn nhắc bù
    const at = (d, t) => { const [y, m, day] = d.split('-').map(Number), [h, mi] = t.split(':').map(Number); return new Date(y, m - 1, day, h, mi).getTime(); };
    const hidden = r => !!r.isConfidential;
    const mins = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; }, two = n => String(n).padStart(2, '0'), hhmm = m => { m = ((m % 1440) + 1440) % 1440; return `${two(Math.floor(m / 60))}:${two(m % 60)}`; };
    const MAX = 40320, EVE = 'eve', NAG = 30;   // Google nhắc sớm nhất 4 tuần; "eve" là 20:00 tối hôm trước

    // ---------- Mức nhắc riêng của từng mục: remind = [số phút trước giờ | 'eve'], travel = số phút đi đường ----------
    /** Dọn giá trị người dùng hoặc AI đưa vào. AI ghi -1 cho "tối hôm trước". Không có gì hợp lệ thì null */
    function clean(v) { const l = [...new Set([].concat(v ?? []).map(x => x === EVE || +x === -1 ? EVE : Math.round(+x)).filter(x => x === EVE || x > 0 && x <= MAX))].slice(0, 3); return l.length ? l : null; }
    const trip = v => { const n = Math.round(+v); return n >= 5 && n <= 720 ? n : 0; };
    /** Lịch cả ngày chỉ nhắc theo ngày: 8:00 của ngày đó, hoặc 20:00 tối hôm trước */
    const wholeLead = x => x === EVE ? 240 : x >= 1440 ? Math.floor(x / 1440) * 1440 - 480 : 0;
    /** Các mốc nhắc, tính bằng số phút trước giờ bắt đầu, xa trước gần sau. 0 = đúng giờ */
    function leads(r, base = 15, time = r.time) {
        const own = clean(r.remind);
        if (r.allDay) return [...new Set([...(own || []).map(wholeLead).filter(Boolean), 240])].sort((a, b) => b - a);
        const go = trip(r.travel), list = own ? own.map(x => x === EVE ? mins(time) + 240 : x) : [go ? go + 15 : base];
        return [...new Set([...list, ...(go ? [go] : []), 0])].sort((a, b) => b - a);
    }
    const leaveAt = r => trip(r.travel) && !r.allDay && r.time ? hhmm(mins(r.time) - trip(r.travel)) : '';
    /** Nhắc lại một lần khi việc quá giờ mà chưa xong. 0 = tắt */
    const nagAfter = s => s === undefined || s === null || s === '' ? NAG : Math.max(0, +s || 0);
    function span(n) {
        if (n % 10080 === 0) return `${n / 10080} tuần`; if (n % 1440 === 0) return `${n / 1440} ngày`;
        const h = Math.floor(n / 60), m = n % 60; return [h ? `${h} tiếng` : '', m ? `${m} phút` : ''].filter(Boolean).join(' ');
    }
    /** "trước 1 tiếng và từ 20:00 tối hôm trước" */
    const list = r => (clean(r.remind) || []).filter(x => !r.allDay || wholeLead(x)).sort((a, b) => (b === EVE ? 1e6 : b) - (a === EVE ? 1e6 : a)).map(x => x === EVE ? 'từ 20:00 tối hôm trước' : `trước ${span(x)}`).join(' và ');
    /** Mô tả ngắn mức nhắc riêng, để trống nếu mục theo mức chung */
    const words = r => [list(r) && `nhắc ${list(r)}`, leaveAt(r) && `đi mất ${span(trip(r.travel))}, đi lúc ${leaveAt(r)}`].filter(Boolean).join('; ');
    /** Câu Orion nói sau khi ghi mức nhắc, kèm lời báo nếu mốc đó đã qua */
    function say(r, now, time = r.time) {
        const w = list(r), go = leaveAt(r); if (!w && !go) return '';
        const start = r.allDay ? 0 : at(r.date || r.dueDate, time || '08:30'), own = (clean(r.remind) || []).map(x => x === EVE ? mins(time || '08:30') + 240 : x);
        const late = !r.allDay && own.length && own.every(x => start - x * 60000 <= now), out = [];
        if (go) out.push(start - trip(r.travel) * 60000 <= now ? `Đi mất ${span(trip(r.travel))} thì Sếp cần đi ngay ạ.` : `Đi mất ${span(trip(r.travel))} nên em nhắc Sếp đi lúc ${go} ạ.`);
        if (w) out.push(late ? `Mốc ${w} đã qua, nên em chỉ nhắc lúc tới giờ ạ.` : `Em nhắc ${w}${r.allDay ? '' : ' và lúc tới giờ'} ạ.`);
        return out.join(' ');
    }

    // ---------- Nhắc lại theo ý Sếp (js/nudge.js): snooze = 'YYYY-MM-DDTHH:MM', loop = nhắc mỗi mấy phút tới khi xong, quiet = thôi nhắc lại ----------
    const NIGHT = 22 * 60, snoozed = r => /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(r.snooze || '') ? at(r.snooze.slice(0, 10), r.snooze.slice(11)) : 0;
    /** Các lần nhắc thêm của một mục: [{at, n}]. n = 's' là lần Sếp hẹn, số là lần lặp thứ mấy. Nhắc lặp dừng lúc 22:00 */
    function repeats(kind, r) {
        if (r.status === 'done' || r.quiet) return []; const s = snoozed(r), out = s ? [{ at: s, n: 's' }] : [], loop = Math.round(+r.loop) || 0; if (kind !== 'T' || loop < 5) return out;
        const time = r.dueDate && Core.timeInText(r.deadline), start = time ? at(r.dueDate, time) : 0, base = Math.max(start, s); if (!base) return out;
        const d = new Date(base), end = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, Math.max(NIGHT, d.getHours() * 60 + d.getMinutes())).getTime(); for (let n = 1, x = base + loop * 60000; x <= end && n < 200; n++, x += loop * 60000) out.push({ at: x, n }); return out;
    }
    const extraText = (kind, r, n) => { const what = hidden(r) ? (kind === 'D' ? 'một việc giao Mật' : 'một việc Mật') : r.title; return kind === 'D' ? `Đến lúc hỏi lại ${hidden(r) ? '' : r.assignee + ': '}${what}` : n === 's' ? `Sếp hẹn em nhắc lại: ${what}` : `Nhắc lần ${n + 1}: ${what}, em chưa thấy báo xong`; };
    /** Các lời nhắc trong một khoảng, để trả lời "hôm nay còn nhắc gì nữa" */
    function upcoming({ events = [], tasks = [], delegations = [], from, to, lead = 15, taskLead = 60, nag = NAG }) {
        const out = [], put = (x, text) => { if (x > from && x <= to) { const d = new Date(x); out.push({ at: x, time: `${two(d.getHours())}:${two(d.getMinutes())}`, text }); } }, name = (r, k) => hidden(r) ? `một ${k} Mật` : r.title;
        events.forEach(e => { if (!e.date || !/^\d{1,2}:\d{2}$/.test(e.time || '')) return; const s = at(e.date, e.time), go = trip(e.travel); leads(e, lead).forEach(m => put(s - m * 60000, m === go && go ? `Giờ đi: ${name(e, 'lịch')} (${e.time})` : m ? `Trước giờ: ${name(e, 'lịch')} (${e.time})` : name(e, 'lịch'))); });
        tasks.forEach(t => { if (t.status === 'done') return; const time = t.dueDate && Core.timeInText(t.deadline), s = time && at(t.dueDate, time); if (time) { leads(t, taskLead, time).forEach(m => { if (!(m && Date.parse(t.createdAt || '') > s - m * 60000)) put(s - m * 60000, m ? `Trước giờ: ${name(t, 'việc')} (${time})` : name(t, 'việc')); }); if (nag && !t.loop && !t.quiet && !(snoozed(t) > s)) put(s + nag * 60000, `Nhắc lại nếu chưa xong: ${name(t, 'việc')}`); } repeats('T', t).forEach(x => put(x.at, `Nhắc lại: ${name(t, 'việc')}`)); });
        delegations.forEach(d => repeats('D', d).forEach(x => put(x.at, extraText('D', d, 's')))); return out.sort((a, b) => a.at - b.at);
    }
    /** Các lời nhắc sắp tới, kèm nguyên lời và mã như lúc app đang mở, để giao cho chuông ngoài app (js/bell.js).
     *  Thêm hai loại app đang mở không cần báo: lịch cả ngày (20:00 hôm trước) và việc đến hạn hôm nay mà không có giờ (gộp một lời lúc 8:30) */
    function plan({ events = [], tasks = [], delegations = [], from, to, lead = 15, taskLead = 60, nag = NAG, max = 200 }) {
        const out = [], opt = { lead, taskLead, nag }, one = (k, r) => {
            const o = { [k]: [r], ...opt }; [...new Set(upcoming({ ...o, from, to }).map(x => x.at))].forEach(t => { const had = new Set(due({ ...o, now: t - 1000 }).map(x => x.key)); due({ ...o, now: t }).forEach(x => { if (!had.has(x.key)) out.push({ at: t, key: x.key, text: x.text }); }); });
        }, put = (x, key, text) => { if (x > from && x <= to) out.push({ at: x, key, text }); };
        events.forEach(e => {
            if (!e.allDay) return one('events', e); if (!e.date) return; const what = hidden(e) ? 'một lịch Mật' : e.title;
            leads(e).forEach(m => put(at(e.date, '00:00') - m * 60000, `E|${e.id}|${e.date}|all|${m}`, `${m <= 240 ? 'Mai' : `Còn ${Math.ceil(m / 1440)} ngày`}, cả ngày: ${what}`));
        });
        tasks.forEach(t => one('tasks', t)); delegations.forEach(d => one('delegations', d));
        const byDay = {}, add = (d, i, s) => { (byDay[d] ||= [[], []])[i].push(s); };
        tasks.forEach(t => { if (t.status !== 'done' && t.dueDate && !Core.timeInText(t.deadline)) add(t.dueDate, 0, hidden(t) ? 'một việc Mật' : t.title); });
        delegations.forEach(d => { if (d.status !== 'done' && d.dueDate) add(d.dueDate, 1, hidden(d) ? 'một việc giao Mật' : `${d.assignee}: ${d.title}`); });
        const some = l => l.slice(0, 3).join(', ') + (l.length > 3 ? ` và ${l.length - 3} việc nữa` : '');
        for (const [d, [mine, ask]] of Object.entries(byDay)) put(at(d, '08:30'), 'N|' + d, [mine.length && `Hôm nay đến hạn: ${some(mine)}`, ask.length && `Cần hỏi lại ${some(ask)}`].filter(Boolean).join('. '));
        return out.sort((a, b) => a.at - b.at).slice(0, max);
    }
    /** Việc đã tới giờ trong lúc app đóng mà chưa xong. Mỗi việc một dòng, lấy lần nhắc gần nhất */
    function missed({ tasks = [], delegations = [], from, to }) {
        const out = [], add = (kind, r, l) => { const x = l.filter(y => y.at > from && y.at <= to).pop(); if (!x) return; const d = new Date(x.at); out.push({ key: `${kind}|${r.id}|${x.at}|${x.n}`, kind, rec: r, at: x.at, day: `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, time: `${two(d.getHours())}:${two(d.getMinutes())}` }); };
        tasks.forEach(t => { if (t.status === 'done' || t.quiet) return; const time = t.dueDate && Core.timeInText(t.deadline); add('T', t, [...(time ? [{ at: at(t.dueDate, time), n: 0 }] : []), ...repeats('T', t)].sort((a, b) => a.at - b.at)); });
        delegations.forEach(d => add('D', d, repeats('D', d))); return out.sort((a, b) => a.at - b.at);
    }

    // ---------- Nhắc khi app đang mở ----------
    const days = (ms, now) => { const a = new Date(ms), b = new Date(now); return Math.round((new Date(a.getFullYear(), a.getMonth(), a.getDate()) - new Date(b.getFullYear(), b.getMonth(), b.getDate())) / 864e5); };
    /** Các lời nhắc đang tới lượt. Mỗi mốc có key riêng để chỉ nhắc một lần. now: mili giây. nag: số phút sau giờ thì nhắc lại việc chưa xong */
    function due({ events = [], tasks = [], delegations = [], now, lead = 15, taskLead = 60, nag = NAG }) {
        const out = [];
        // v8.7: "nhắc lại lúc…" và nhắc lặp tới khi xong
        const more = (kind, r) => repeats(kind, r).forEach(x => { const left = (x.at - now) / 60000; if (left <= 0 && left > -LATE_MIN) out.push({ key: `${kind}|${r.id}|${x.at}|${x.n}`, kind, rec: r, now: true, nag: true, text: extraText(kind, r, x.n) }); });
        tasks.forEach(t => more('T', t)); delegations.forEach(d => more('D', d));
        const add = (kind, r, date, time) => {
            const start = at(date, time), left = (start - now) / 60000, id = `${kind}|${r.id}|${date}|${time}`, made = Date.parse(r.createdAt || ''), put = (k, text, more) => out.push({ key: `${id}|${k}`, kind, rec: r, text, ...more });
            const what = hidden(r) ? (kind === 'E' ? 'một lịch Mật' : 'một việc Mật') : r.title, where = kind === 'E' && r.location && !hidden(r) ? ' — ' + r.location : '';
            if (left <= 0) {
                if (left > -LATE_MIN) put(0, `Đến giờ (${time}): ${what}${where}`, { now: true });
                else if (kind === 'T' && !(r.loop || r.quiet || snoozed(r) > start) && nag >= LATE_MIN && left <= -nag && left > -nag - LATE_MIN) put('nag', `Nhắc lại: ${what} hẹn ${time}, em chưa thấy báo xong`, { nag: true, now: true });
                return;
            }
            const go = kind === 'E' ? trip(r.travel) : 0, m = Math.min(...leads(r, kind === 'E' ? lead : taskLead, time).filter(x => x > 0 && left <= x));
            if (m === Infinity || m > 120 && left <= m - 60) return;   // mốc xa chỉ nhắc quanh lúc đó, không lặp lại mỗi lần mở app cả ngày
            if (kind === 'T' && made > start - m * 60000) return;   // Việc vừa tạo khi đã sát giờ thì khỏi nhắc trước, chờ đúng giờ
            const n = Math.ceil(left), d = days(start, now), far = d === 1 ? `Mai ${time}` : d > 1 ? `Còn ${d} ngày, ${time}` : `Còn ${span(n)}`;
            if (go && m === go) return put(m, left > go - LATE_MIN ? `Đến giờ đi: ${what} lúc ${time}${where} (đi mất ${span(go)})` : `Còn ${n} phút: ${what}${where} (đi mất ${span(go)})`);
            if (go && left - go <= 60) return put(m, `Còn ${Math.ceil(left - go)} phút nữa phải đi: ${what} lúc ${time}${where} (đi mất ${span(go)})`);
            put(m, `${n <= 120 ? `Còn ${n} phút` : far}: ${what}${where}`);
        };
        events.forEach(e => { if (e.date && /^\d{1,2}:\d{2}$/.test(e.time || '')) add('E', e, e.date, e.time); });
        tasks.forEach(t => { const time = t.status !== 'done' && t.dueDate && Core.timeInText(t.deadline); if (time) add('T', t, t.dueDate, time); });
        return out;
    }
    /** Cho AI biết đúng cách app nhắc, để không đoán bừa khi Sếp hỏi vì sao chưa nhắc */
    function facts({ lead = 15, taskLead = 60, nag = NAG, push, connected, waiting = 0, bell = false }) {
        const g = !push ? 'Google Calendar CHƯA kết nối nên không nhắc hộ được khi app đóng'
            : waiting && !connected ? `Google Calendar đã kết nối nhưng còn ${waiting} mục CHƯA đẩy lên (cần chạm chip Google ở đầu app để đăng nhập lại), các mục đó sẽ không được nhắc khi app đóng`
                : 'Google Calendar lo nhắc khi app đóng, với điều kiện điện thoại có cài ứng dụng lịch đang dùng tài khoản đó và cho phép thông báo';
        return `CÁCH NHẮC GIỜ: lịch họp nhắc trước ${lead} phút và lúc tới giờ; việc có giờ nhắc trước ${taskLead} phút và đúng giờ${nag ? `, quá giờ ${nag} phút mà chưa đánh dấu xong thì nhắc lại một lần` : ''}. Việc nào Sếp dặn "nhắc lại lúc…" hoặc "nhắc mỗi 30 phút tới khi xong" thì em nhắc thêm đúng như vậy. Đó là mức chung, đổi trong Cài đặt → Google Calendar. Mục nào có ghi "nhắc trước…" ở dữ liệu thì theo mức riêng đó; Sếp đặt riêng bằng lời ("họp này nhắc trước 1 tiếng", "nhắc từ tối hôm trước", "đi mất 40 phút" thì nhắc cả giờ phải đi) hoặc bấm Sửa ở lịch. App đang mở thì hiện khung nhắc kèm chuông, giữ tới khi Sếp bấm. ${bell ? 'Máy này ĐÃ bật chuông khi khóa máy: tới giờ có thông báo kèm tiếng dù app đã đóng, trễ nhiều nhất khoảng một phút' : 'Máy này CHƯA bật chuông khi khóa máy (bật ở Cài đặt → Chuông nhắc), nên app đóng thì app không tự nhắc được'}. ${g}. Số "dài ... phút" ở lịch họp là THỜI LƯỢNG, không phải giờ nhắc. Khi được hỏi vì sao chưa nhắc: chỉ trả lời theo các điều này, không đổ cho "lỗi hệ thống", không hứa sẽ kiểm tra hay tự sửa.`;
    }
    const api = { due, upcoming, plan, missed, repeats, facts, leads, clean, trip, leaveAt, words, say, span, nagAfter, EVE };
    if (node) { module.exports = api; return; }

    /** iPhone chỉ cho hiện thông báo qua service worker; new Notification() ở đó luôn báo lỗi */
    async function notify(title, body, tag) {
        if (!('Notification' in window) || Notification.permission !== 'granted') return false;
        try { const reg = await navigator.serviceWorker?.getRegistration(); if (reg?.active) { await reg.showNotification(title, { body, tag, icon: 'icons/icon-192.png', renotify: true, vibrate: [200, 100, 200] }); return true; } } catch (e) { /* thử cách cũ */ }
        try { new Notification(title, { body, tag }); return true; } catch (e) { return false; }
    }
    root.ThuKyRemind = { ...api, notify };
})(typeof window !== 'undefined' ? window : globalThis);
