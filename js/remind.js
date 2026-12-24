/*!
 * Orion — Nhắc giờ (v7.9). Một chỗ tính mốc nhắc cho cả app và Google Calendar (js/gcal-sync.js), để hai bên không lệch nhau.
 *  Lịch họp: nhắc trước theo mức chung trong Cài đặt hoặc mức riêng của lịch đó, và nhắc khi tới giờ. Có giờ đi đường thì nhắc giờ phải đi.
 *  Việc có giờ cụ thể ("11h20 gọi Lan"): nhắc trước, nhắc đúng giờ, quá giờ mà chưa xong thì nhắc lại một lần.
 *  App bị đóng hay iPhone khóa màn hình thì phần này không chạy được: khi đó Google Calendar lo.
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

    // ---------- Nhắc khi app đang mở ----------
    const days = (ms, now) => { const a = new Date(ms), b = new Date(now); return Math.round((new Date(a.getFullYear(), a.getMonth(), a.getDate()) - new Date(b.getFullYear(), b.getMonth(), b.getDate())) / 864e5); };
    /** Các lời nhắc đang tới lượt. Mỗi mốc có key riêng để chỉ nhắc một lần. now: mili giây. nag: số phút sau giờ thì nhắc lại việc chưa xong */
    function due({ events = [], tasks = [], now, lead = 15, taskLead = 60, nag = NAG }) {
        const out = [];
        const add = (kind, r, date, time) => {
            const start = at(date, time), left = (start - now) / 60000, id = `${kind}|${r.id}|${date}|${time}`, made = Date.parse(r.createdAt || ''), put = (k, text, more) => out.push({ key: `${id}|${k}`, kind, rec: r, text, ...more });
            const what = hidden(r) ? (kind === 'E' ? 'một lịch Mật' : 'một việc Mật') : r.title, where = kind === 'E' && r.location && !hidden(r) ? ' — ' + r.location : '';
            if (left <= 0) {
                if (left > -LATE_MIN) put(0, `Đến giờ (${time}): ${what}${where}`);
                else if (kind === 'T' && nag >= LATE_MIN && left <= -nag && left > -nag - LATE_MIN) put('nag', `Nhắc lại: ${what} hẹn ${time}, em chưa thấy báo xong`, { nag: true });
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
    function facts({ lead = 15, taskLead = 60, nag = NAG, push, connected, waiting = 0 }) {
        const g = !push ? 'Google Calendar CHƯA kết nối nên app đóng hoặc khóa màn hình thì KHÔNG có nhắc nào'
            : waiting && !connected ? `Google Calendar đã kết nối nhưng còn ${waiting} mục CHƯA đẩy lên (cần chạm chip Google ở đầu app để đăng nhập lại), các mục đó sẽ không được nhắc khi app đóng`
                : 'Google Calendar lo nhắc khi app đóng, với điều kiện điện thoại có cài ứng dụng lịch đang dùng tài khoản đó và cho phép thông báo';
        return `CÁCH NHẮC GIỜ: lịch họp nhắc trước ${lead} phút và lúc tới giờ; việc có giờ nhắc trước ${taskLead} phút và đúng giờ${nag ? `, quá giờ ${nag} phút mà chưa đánh dấu xong thì nhắc lại một lần` : ''}. Đó là mức chung, đổi trong Cài đặt → Google Calendar. Mục nào có ghi "nhắc trước…" ở dữ liệu thì theo mức riêng đó; Sếp đặt riêng bằng lời ("họp này nhắc trước 1 tiếng", "nhắc từ tối hôm trước", "đi mất 40 phút" thì nhắc cả giờ phải đi) hoặc bấm Sửa ở lịch. App chỉ tự nhắc khi đang mở trên màn hình. ${g}. Số "dài ... phút" ở lịch họp là THỜI LƯỢNG, không phải giờ nhắc. Khi được hỏi vì sao chưa nhắc: chỉ trả lời theo các điều này, không đổ cho "lỗi hệ thống", không hứa sẽ kiểm tra hay tự sửa.`;
    }
    const api = { due, facts, leads, clean, trip, leaveAt, words, say, span, nagAfter, EVE };
    if (node) { module.exports = api; return; }

    /** iPhone chỉ cho hiện thông báo qua service worker; new Notification() ở đó luôn báo lỗi */
    async function notify(title, body, tag) {
        if (!('Notification' in window) || Notification.permission !== 'granted') return false;
        try { const reg = await navigator.serviceWorker?.getRegistration(); if (reg?.active) { await reg.showNotification(title, { body, tag, icon: 'icons/icon-192.png' }); return true; } } catch (e) { /* thử cách cũ */ }
        try { new Notification(title, { body, tag }); return true; } catch (e) { return false; }
    }
    root.ThuKyRemind = { ...api, notify };
})(typeof window !== 'undefined' ? window : globalThis);
