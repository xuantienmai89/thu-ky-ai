/*!
 * Orion — Nhắc giờ khi app đang mở (v5.3)
 *  Lịch họp: nhắc trước theo mức đã chọn trong Cài đặt, và nhắc khi tới giờ.
 *  Việc có giờ cụ thể ("11h20 gọi Lan"): nhắc trước và nhắc đúng giờ, giống nhắc trên Google Calendar.
 *  App bị đóng hay iPhone khóa màn hình thì phần này không chạy được: khi đó Google Calendar lo.
 */
(function (root) {
    'use strict';
    const node = typeof module !== 'undefined' && module.exports, Core = node ? require('./core.js') : root.ThuKyCore;
    const LATE_MIN = 10;   // mở app trễ trong khoảng này thì vẫn nhắc bù
    const at = (d, t) => { const [y, m, day] = d.split('-').map(Number), [h, mi] = t.split(':').map(Number); return new Date(y, m - 1, day, h, mi).getTime(); };
    const hidden = r => !!r.isConfidential;
    /** Các lời nhắc đang tới lượt. Mỗi mục có key riêng để chỉ nhắc một lần. now: mili giây */
    function due({ events = [], tasks = [], now, lead = 15, taskLead = 60 }) {
        const out = [];
        const add = (kind, r, date, time, ahead) => {
            const left = (at(date, time) - now) / 60000, id = `${kind}|${r.id}|${date}|${time}`, made = Date.parse(r.createdAt || '');
            const what = hidden(r) ? (kind === 'E' ? 'một lịch Mật' : 'một việc Mật') : r.title, where = kind === 'E' && r.location && !hidden(r) ? ' — ' + r.location : '';
            if (left <= 0 && left > -LATE_MIN) out.push({ key: id + '|0', kind, rec: r, text: `Đến giờ (${time}): ${what}${where}` });
            // Việc vừa tạo khi đã sát giờ thì khỏi nhắc trước, chờ đúng giờ
            else if (left > 0 && left <= ahead && !(kind === 'T' && made > at(date, time) - ahead * 60000)) out.push({ key: id + '|1', kind, rec: r, text: `Còn ${Math.ceil(left)} phút: ${what}${where}` });
        };
        events.forEach(e => { if (e.date && /^\d{1,2}:\d{2}$/.test(e.time || '')) add('E', e, e.date, e.time, lead); });
        tasks.forEach(t => { const time = t.status !== 'done' && t.dueDate && Core.timeInText(t.deadline); if (time) add('T', t, t.dueDate, time, taskLead); });
        return out;
    }
    /** Cho AI biết đúng cách app nhắc, để không đoán bừa khi Sếp hỏi vì sao chưa nhắc */
    function facts({ lead = 15, taskLead = 60, push, connected, waiting = 0 }) {
        const g = !push ? 'Google Calendar CHƯA kết nối nên app đóng hoặc khóa màn hình thì KHÔNG có nhắc nào'
            : waiting && !connected ? `Google Calendar đã kết nối nhưng còn ${waiting} mục CHƯA đẩy lên (cần chạm chip Google ở đầu app để đăng nhập lại), các mục đó sẽ không được nhắc khi app đóng`
                : 'Google Calendar lo nhắc khi app đóng, với điều kiện điện thoại có cài ứng dụng lịch đang dùng tài khoản đó và cho phép thông báo';
        return `CÁCH NHẮC GIỜ: lịch họp nhắc trước ${lead} phút và lúc tới giờ; việc có giờ nhắc trước ${taskLead} phút và đúng giờ; mức nhắc chung cho mọi mục, đổi trong Cài đặt → Google Calendar. App chỉ tự nhắc khi đang mở trên màn hình. ${g}. Số "dài ... phút" ở lịch họp là THỜI LƯỢNG, không phải giờ nhắc. Khi được hỏi vì sao chưa nhắc: chỉ trả lời theo các điều này, không đổ cho "lỗi hệ thống", không hứa sẽ kiểm tra hay tự sửa.`;
    }
    const api = { due, facts };
    if (node) { module.exports = api; return; }

    /** iPhone chỉ cho hiện thông báo qua service worker; new Notification() ở đó luôn báo lỗi */
    async function notify(title, body, tag) {
        if (!('Notification' in window) || Notification.permission !== 'granted') return false;
        try { const reg = await navigator.serviceWorker?.getRegistration(); if (reg?.active) { await reg.showNotification(title, { body, tag, icon: 'icons/icon-192.png' }); return true; } } catch (e) { /* thử cách cũ */ }
        try { new Notification(title, { body, tag }); return true; } catch (e) { return false; }
    }
    root.ThuKyRemind = { ...api, notify };
})(typeof window !== 'undefined' ? window : globalThis);
