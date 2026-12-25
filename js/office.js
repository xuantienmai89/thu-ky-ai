/*!
 * Thư Ký — Theo dõi (v5.0): ba thói quen giúp Orion làm thư ký tốt hơn.
 *  Lời Sếp đã hứa · Kết luận họp gắn với việc · Giao ban 1 phút. Kèm phiếu "Chuẩn bị" trước họp.
 *  Tất cả tính ngay trên máy, không gọi AI, không tốn phí. Phần tính toán (calc) kiểm thử được bằng Node.
 *  Dữ liệu thêm vào mục cũ, không đổi cấu trúc: task.promisedTo, task/delegation.sourceId, note.meeting.
 */
(function (root) {
    'use strict';
    const P = typeof module !== 'undefined' && module.exports ? require('./planner.js') : null;
    const planner = () => P || root.ThuKyPlanner;
    const mins = t => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + m; };
    const nfc = t => String(t ?? '').normalize('NFC');
    const fold = t => nfc(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const isOpen = t => t.status !== 'done';
    const days = (a, b) => Math.round((Date.UTC(...b.split('-').map((x, i) => i === 1 ? x - 1 : +x)) - Date.UTC(...a.split('-').map((x, i) => i === 1 ? x - 1 : +x))) / 864e5);   // b − a
    const dm = s => `${+s.slice(8)}/${+s.slice(5, 7)}`;
    const cut = (s, n = 60) => { s = nfc(s).replace(/\s+/g, ' ').trim(); if (s.length <= n) return s; const i = s.lastIndexOf(' ', n); return s.slice(0, i > n / 2 ? i : n) + '…'; };
    /** Mục Mật không bao giờ bị đọc thành tiếng hay chép vào câu trả lời */
    const name = r => r.isConfidential ? 'một việc Mật' : cut(r.title);
    const same = (a, b) => !!a && !!b && fold(a) === fold(b);
    const has = (text, who) => ` ${fold(text)} `.includes(` ${fold(who)} `);

    // ---------- Lời Sếp đã hứa ----------
    const byDue = (a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999');
    const promises = (tasks, who) => tasks.filter(t => isOpen(t) && t.promisedTo && (!who || same(t.promisedTo, who))).sort(byDue);

    // ---------- Giao ban ----------
    const PRIO = { high: 15, medium: 5, low: 0 };
    function urgency(t, date) {
        const d = t.dueDate ? days(date, t.dueDate) : 99, p = PRIO[t.priority] || 0;
        if (t.promisedTo && d < 0) return 100 + Math.min(-d, 30);
        if (t.promisedTo && d === 0) return 95;
        if (d < 0) return 65 + Math.min(-d, 14) + p / 2;
        if (d === 0) return 60 + p;
        if (t.promisedTo && d <= 2) return 55;
        if (t.priority === 'high' && d <= 2) return 45;
        return 0;
    }
    function overlap(events, date, now) {
        const ev = events.filter(e => e.date === date && e.time && mins(e.time) + (e.duration || 60) > mins(now)).sort((a, b) => a.time.localeCompare(b.time));
        for (let i = 1; i < ev.length; i++) if (mins(ev[i].time) < mins(ev[i - 1].time) + (ev[i - 1].duration || 60)) return [ev[i - 1], ev[i]];
        return null;
    }
    /** Một rủi ro lớn nhất, xếp theo thứ tự: mất chữ tín, trùng giờ, quá sức, người khác trễ, việc trễ. */
    function risk({ events, tasks, delegations, date, now }) {
        const pr = promises(tasks).find(t => t.dueDate && t.dueDate <= date);
        if (pr) { const n = days(pr.dueDate, date); return { kind: 'promise', id: pr.id, text: `Sếp hứa với ${pr.promisedTo} ${name(pr)}, ${n ? `đã trễ ${n} ngày` : 'hạn là hôm nay'}` }; }
        const o = overlap(events, date, now);
        if (o) return { kind: 'overlap', id: o[1].id, text: `trùng giờ giữa ${name(o[0])} lúc ${o[0].time} và ${name(o[1])} lúc ${o[1].time}` };
        const l = planner().dayLoad(events, tasks, date);
        if (l.over) return { kind: 'load', text: `hôm nay khoảng ${Math.round((l.meet + l.work) / 60)} tiếng họp và việc, nên dời bớt` };
        const d = delegations.filter(x => isOpen(x) && x.dueDate && x.dueDate < date).sort(byDue)[0];
        if (d) return { kind: 'delegation', id: d.id, text: `${d.assignee} chưa xong ${name(d)}, trễ ${days(d.dueDate, date)} ngày${d.remindCount ? `, đã nhắc ${d.remindCount} lần` : ''}` };
        const t = tasks.filter(x => isOpen(x) && x.dueDate && x.dueDate < date).sort(byDue)[0];
        if (t) return { kind: 'task', id: t.id, text: `${name(t)} đã quá hạn ${days(t.dueDate, date)} ngày` };
        return null;
    }
    /** Một câu cần Sếp quyết */
    function question({ tasks, delegations, date, planned }, top) {
        const stale = tasks.filter(t => isOpen(t) && (t.rescheduleCount || 0) >= 3).sort((a, b) => b.rescheduleCount - a.rescheduleCount)[0];
        if (stale) return { kind: 'stale', id: stale.id, text: `Việc ${name(stale)} đã dời ${stale.rescheduleCount} lần. Sếp muốn bỏ, dời hẳn sang tuần sau, hay giữ?` };
        const stuck = delegations.filter(d => isOpen(d) && (d.remindCount || 0) >= 3 && d.dueDate < date).sort(byDue)[0];
        if (stuck) return { kind: 'stuck', id: stuck.id, text: `Em đã nhắc ${stuck.assignee} ${stuck.remindCount} lần về ${name(stuck)}. Sếp gọi thẳng hay nhắn thêm lần nữa?` };
        if (!planned && top.length) return { kind: 'plan', ids: top.map(t => t.id), text: `Sếp chốt ${top.length === 1 ? 'việc này' : `${top.length} việc này`} làm việc chính hôm nay nhé?` };
        return null;
    }
    function brief(d) {
        const meetings = d.events.filter(e => e.date === d.date && !e.work).sort((a, b) => a.time.localeCompare(b.time));
        const next = meetings.find(e => mins(e.time) + (e.duration || 60) > mins(d.now));
        const chosen = (d.top || []).map(id => d.tasks.find(t => t.id === id)).filter(t => t && isOpen(t));
        const top = chosen.length ? chosen : d.tasks.filter(isOpen).map(t => ({ t, s: urgency(t, d.date) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s || byDue(a.t, b.t)).slice(0, 3).map(x => x.t);
        const x = { ...d, planned: !!(d.top || []).length };
        return { meetings, next, top, risk: risk(x), question: question(x, top) };
    }
    const COUNT = ['', 'một', 'hai', 'ba'];
    function briefText(b, { you = 'Sếp', now = '08:00' } = {}) {
        const h = mins(now) / 60, out = [`Chào buổi ${h < 11 ? 'sáng' : h < 14 ? 'trưa' : h < 18 ? 'chiều' : 'tối'} ${you}.`];
        if (b.whole) out.push(`Cả ngày hôm nay: ${b.whole}.`);
        if (b.next) out.push(`Hôm nay có ${b.meetings.length} cuộc họp, gần nhất là ${b.next.time}, ${name(b.next)}.`);
        else out.push(b.meetings.length ? 'Các cuộc họp hôm nay đã xong.' : 'Hôm nay không có cuộc họp nào trong Thư Ký.');
        if (b.top.length === 1) out.push(`Việc chính là ${name(b.top[0])}.`);
        else if (b.top.length) out.push(`${b.top.length} việc chính: ${b.top.map((t, i) => `${COUNT[i + 1]}, ${name(t)}${t.promisedTo ? ` hứa với ${t.promisedTo}` : ''}`).join('; ')}.`);
        else out.push('Không có việc nào gấp.');
        if (b.risk) out.push(`Đáng lo nhất: ${b.risk.text}.`);
        if (b.question) out.push(b.question.text);
        return out.join(' ');
    }
    // ---------- Kết luận họp ----------
    const isMinutes = n => !!n.meeting || /biên bản/i.test(nfc(n.tags));
    const metOn = n => n.meeting?.date || '';
    const HEAD = /^\s*(?:#{1,6}\s*|\*\*|\d+[.)]\s*\*\*)?\s*([^:*#\n]{3,40}?)\s*(?:\*\*)?\s*:?\s*(?:\*\*)?\s*$/;
    /** Lấy phần "Kết luận" trong biên bản; không có thì lấy mấy dòng đầu. */
    function conclusion(content, max = 6) {
        const lines = nfc(content).split('\n').map(x => x.trim()).filter(Boolean);
        const clean = x => x.replace(/^[-•*+]\s+|^\d+[.)]\s+/, '').replace(/\*\*/g, '').trim();
        const at = lines.findIndex(x => /^\W*(?:\d+[.)]\s*)?(?:các )?kết luận/iu.test(x.replace(/[#*]/g, '')));
        if (at < 0) return lines.filter(x => !/^#/.test(x)).map(clean).filter(Boolean).slice(0, 3);
        const out = [], inline = lines[at].replace(/[#*]/g, '').replace(/^.*?kết luận[^:]*:?\s*/iu, '').trim();
        if (inline) out.push(inline);
        for (let i = at + 1; i < lines.length && out.length < max; i++) {
            const l = lines[i], bullet = /^(?:[-•*+]\s|\d+[.)]\s)/.test(l);
            if (/^#/.test(l) || (!bullet && HEAD.test(l) && /^\W*(?:nội dung|vấn đề|việc|người|ghi chú|còn mở)/iu.test(l.replace(/[#*]/g, '')))) break;
            const c = clean(l); if (c) out.push(c);
        }
        return out;
    }
    function progress(note, tasks, delegations, date) {
        const items = [...tasks.map(r => ({ r, k: 'T' })), ...delegations.map(r => ({ r, k: 'D' }))].filter(x => x.r.sourceId === note.id);
        const left = items.filter(x => isOpen(x.r)), late = left.filter(x => x.r.dueDate && x.r.dueDate < date);
        return { items, total: items.length, done: items.length - left.length, left, late };
    }
    const WD = { 'chu nhat': 0, 'thu hai': 1, 'thu 2': 1, 'thu ba': 2, 'thu 3': 2, 'thu tu': 3, 'thu 4': 3, 'thu nam': 4, 'thu 5': 4, 'thu sau': 5, 'thu 6': 5, 'thu bay': 6, 'thu 7': 6 };
    /** Ngày trong quá khứ được nhắc tới: "hôm thứ hai", "hôm qua", "21/12" */
    function pastDate(text, today) {
        const f = ` ${fold(text)} `, add = planner().addDays;
        if (/ hom nay | sang nay | chieu nay | vua nay /.test(f)) return today;
        if (/ hom qua | chieu qua | sang qua /.test(f)) return add(today, -1);
        if (/ hom kia /.test(f)) return add(today, -2);
        const m = nfc(text).match(/(?<!\d)(\d{1,2})[\/\-](\d{1,2})(?!\d)/);
        if (m) { const y = +today.slice(0, 4), mk = yy => `${yy}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`; return mk(y) <= today ? mk(y) : mk(y - 1); }
        const k = Object.keys(WD).find(w => f.includes(` ${w} `));
        if (k) { let d = today, g = 0; while (new Date(d + 'T12:00:00Z').getUTCDay() !== WD[k] && g++ < 8) d = add(d, -1); return / tuan truoc /.test(f) && days(d, today) < 7 && days(d, today) <= (new Date(today + 'T12:00:00Z').getUTCDay() + 6) % 7 ? add(d, -7) : d; }
        return '';
    }
    const NOISE = new Set('hop cuoc buoi chot gi ket luan xong toi den dau hom ve thu hai ba tu nam sau bay chu nhat nay qua kia roi chua em oi orion anh sep minh cho voi cua la co nhung duoc the nao tien do viec vua truoc gan nhat tuan sang chieu bien ban va may noi thong bao'.split(' '));
    const keys = t => [...new Set(fold(t).split(' ').filter(w => w.length > 1 && !NOISE.has(w) && !/^\d+$/.test(w)))];
    /** Tìm biên bản được hỏi tới. Trả về mảng, khớp nhất đứng đầu; rỗng nghĩa là không chắc. */
    function findMinutes(text, notes, today) {
        const date = pastDate(text, today), ks = keys(text), f = ` ${fold(text)} `;
        let list = notes.filter(n => isMinutes(n) && metOn(n));
        if (date) list = list.filter(n => metOn(n) === date);
        const scored = list.map(n => ({ n, s: ks.filter(w => ` ${fold(n.title + ' ' + (n.meeting?.title || ''))} `.includes(` ${w} `)).length })).sort((a, b) => b.s - a.s || metOn(b.n).localeCompare(metOn(a.n)));
        if (ks.length) { const hit = scored.filter(x => x.s === scored[0]?.s && x.s > 0); return hit.map(x => x.n); }   // có nhắc tên mà không khớp: để AI trả lời
        if (date) return scored.map(x => x.n);
        return / (?:vua roi|vua xong|gan nhat|hom truoc|lan truoc) /.test(f) ? scored.slice(0, 1).map(x => x.n) : [];
    }

    // ---------- Phiếu trước họp ----------
    function meetingBrief(ev, { events, tasks, delegations, notes, contacts, date }) {
        const names = [...new Set([...contacts.map(c => c.name), ...delegations.map(d => d.assignee), ...tasks.map(t => t.promisedTo)].filter(Boolean))], where = `${ev.title} ${ev.location || ''}`;
        const people = names.filter(n => fold(n).length > 1 && has(where, n));
        const prev = notes.filter(n => isMinutes(n) && metOn(n) && metOn(n) <= ev.date && n.meeting?.eventId !== ev.id)
            .map(n => ({ n, s: (n.meeting.seriesId && n.meeting.seriesId === ev.seriesId) || same(n.meeting.title, ev.title) ? 10 : people.filter(p => has(`${n.title} ${n.content}`, p)).length * 2 + keys(ev.title).filter(w => ` ${fold(n.title)} `.includes(` ${w} `)).length }))
            .filter(x => x.s >= 2).sort((a, b) => b.s - a.s || metOn(b.n).localeCompare(metOn(a.n)))[0]?.n || null;
        const left = prev ? progress(prev, tasks, delegations, date).left : [], seen = new Set(left.map(x => x.r.id));
        const owe = delegations.filter(d => isOpen(d) && people.some(p => same(p, d.assignee)) && !seen.has(d.id)).sort(byDue);
        const mine = tasks.filter(t => isOpen(t) && people.some(p => same(p, t.promisedTo)) && !seen.has(t.id)).sort(byDue);
        const last = people.length ? events.filter(e => e.id !== ev.id && !e.work && (e.date < ev.date || (e.date === ev.date && e.time < ev.time)) && people.some(p => has(`${e.title} ${e.location || ''}`, p))).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))[0] || null : null;
        const decide = [];
        [...left.map(x => x.r), ...owe].filter(r => r.dueDate && r.dueDate < date).slice(0, 2).forEach(r => decide.push(`hạn mới cho ${name(r)}${r.assignee ? ` của ${r.assignee}` : ''}`));
        mine.filter(t => t.dueDate && t.dueDate <= ev.date).slice(0, 1).forEach(t => decide.push(`trả lời ${t.promisedTo} về ${name(t)}`));
        return { people, prev, left, owe, mine, last, decide, empty: !prev && !owe.length && !mine.length };
    }
    function meetingText(ev, b, date) {
        const n = ev.isConfidential ? 'cuộc họp Mật' : cut(ev.title), out = [`${ev.date === date ? '' : `Ngày ${dm(ev.date)}, `}${ev.time} ${n}${ev.location ? `, ở ${cut(ev.location, 40)}` : ''}.`];
        if (b.prev && !b.prev.isConfidential) { const c = conclusion(b.prev.content, 2); if (c.length) out.push(`Lần trước ngày ${dm(metOn(b.prev))} chốt: ${c.map(x => cut(x, 90).replace(/[.;]+$/, '')).join('; ')}.`); }
        if (b.left.length) out.push(`Từ lần đó còn ${b.left.length} việc chưa xong: ${b.left.slice(0, 3).map(x => name(x.r) + (x.r.assignee ? ` của ${x.r.assignee}` : '')).join('; ')}.`);
        if (b.owe.length) out.push(`Họ còn nợ Sếp: ${b.owe.slice(0, 3).map(d => `${name(d)}${d.dueDate < date ? `, trễ ${days(d.dueDate, date)} ngày` : ''}`).join('; ')}.`);
        if (b.mine.length) out.push(`Sếp đã hứa với họ: ${b.mine.slice(0, 3).map(t => name(t) + (t.dueDate ? `, hạn ${dm(t.dueDate)}` : '')).join('; ')}.`);
        if (b.decide.length) out.push(`Cần chốt: ${b.decide.slice(0, 3).map(x => cut(x, 90)).join('; ')}.`);
        if (b.empty) out.push('Em chưa có biên bản hay việc nào liên quan.');
        return out.join(' ');
    }
    function minutesText(n, p) {
        const c = conclusion(n.content), out = [`${n.meeting?.title || n.title}, ngày ${dm(metOn(n))}.`];
        out.push(c.length ? `Đã chốt:\n${c.map(x => '- ' + cut(x, 160)).join('\n')}` : 'Biên bản chưa có phần kết luận.');
        if (!p.total) out.push('Chưa có việc nào gắn với cuộc họp này.');
        else out.push(`Sinh ra ${p.total} việc, xong ${p.done}${p.late.length ? `, trễ ${p.late.length}` : ''}.${p.left.length ? '\n' + p.left.slice(0, 6).map(x => `- ${x.k === 'D' ? x.r.assignee + ': ' : ''}${name(x.r)}${x.r.dueDate ? `, hạn ${dm(x.r.dueDate)}` : ''}${p.late.includes(x) ? ' (trễ)' : ''}`).join('\n') : ''}`);
        return out.join('\n');
    }

    const calc = { promises, brief, briefText, risk, question, urgency, conclusion, progress, pastDate, findMinutes, meetingBrief, meetingText, minutesText };
    if (typeof module !== 'undefined' && module.exports) { module.exports = calc; return; }

    // ---------- Từ đây dùng dữ liệu và giao diện của app ----------
    const U = () => root.ThuKyPlanner.ui;
    const nowHM = () => new Date().toTimeString().slice(0, 5);
    const topIds = () => settings.dayPlan?.date === todayISO ? settings.dayPlan.top : [];
    const data = () => ({ events: meetings(), tasks, delegations, notes, contacts, date: todayISO, now: nowHM(), top: topIds() });
    const tell = text => appendChatMessage('ai', text, [], true, null, { local: true });
    const leaveVoice = fn => { root.ThuKyVoice.end(); fn(); };
    function nextMonday() { let d = P0().addDays(todayISO, 1); while (new Date(d + 'T12:00:00').getDay() !== 1) d = P0().addDays(d, 1); return d; }
    const P0 = () => root.ThuKyPlanner;

    /** Câu hỏi cuối giao ban → các lựa chọn, trả lời được bằng lời (re) hoặc bằng nút. re khớp CẢ câu, để "nhắc anh mua hoa" không bị hiểu là trả lời. */
    function askFor(q) {
        if (!q) return null;
        const t = tasks.find(x => x.id === q.id), d = delegations.find(x => x.id === q.id), c = U().change;
        const options = q.kind === 'stale' ? [
            { label: 'Bỏ việc này', re: /^(?:thoi )?(?:bo|xoa)(?: (?:viec|nay|do|han))*(?: (?:di|em|nhe|nha|luon|a))*$/, run: () => c(() => { tasks.splice(tasks.indexOf(t), 1); return [`🗑 Đã bỏ "${t.title}"`]; }, 'Dạ em đã bỏ ạ.') },
            { label: 'Dời hẳn sang tuần sau', re: /^(?:doi|de|chuyen)?(?: han)?(?: sang)? ?(?:tuan sau|(?<=doi))(?: (?:di|em|nhe|nha|luon|a))*$/, run: () => c(() => { t.dueDate = nextMonday(); t.rescheduleCount = 0; return [`✅ "${t.title}": hạn ${fmtDateVN(t.dueDate)}`]; }, 'Dạ em đã dời ạ.') },
            { label: 'Giữ nguyên', re: /^(?:cu )?(?:giu|de)(?: (?:nguyen|lai|do|viec|nay))*(?: (?:di|em|nhe|nha|luon|a))*$/, run: () => c(() => { t.rescheduleCount = 0; return [`✅ Giữ "${t.title}"`]; }, 'Dạ em giữ ạ.') }
        ] : q.kind === 'stuck' ? [
            { label: `Nhắn ${d.assignee} lần nữa`, re: /^(?:nhan|nhac)(?: (?:tin|them|lai|lan|mot|nua))*(?: (?:di|em|nhe|nha|luon|a))*$/, run: () => leaveVoice(() => P0().chase(d.assignee)) },
            { label: 'Để tôi gọi thẳng', re: /^(?:de )?(?:anh|toi|minh|sep)?(?: se)? ?goi(?: (?:thang|dien))*(?: (?:di|em|nhe|nha|luon|a))*$/, run: () => c(() => { addTaskItem({ title: `Gọi ${d.assignee} về: ${d.title}`, dueDate: todayISO, priority: 'high' }); return [`✅ Đã thêm việc: gọi ${d.assignee} hôm nay`]; }, 'Dạ em ghi vào việc hôm nay ạ.') }
        ] : [
            { label: 'Chốt', yes: true, re: /^chot(?: (?:viec|nay|roi))*(?: (?:di|em|nhe|nha|luon|a))*$/, run: () => { settings.dayPlan = { date: todayISO, top: q.ids }; saveAllData(); P0().renderCard(); tell('Dạ em chốt ạ.'); } },
            { label: 'Để tôi chọn', re: /^(?:de )?(?:anh|toi|minh|sep)?(?: tu)? ?chon(?: lai)?(?: (?:di|em|nhe|nha|luon|a))*$/, run: () => leaveVoice(P0().morning) }
        ];
        return { voice: true, say: q.text, options };
    }
    function briefNow() { const b = { ...brief(data()), whole: root.ThuKyDayCal?.line(todayISO, { max: 3 }) }; return { text: briefText(b, { you: settings.userTitle || 'Sếp', now: nowHM() }), ask: askFor(b.question) }; }

    function promisesText(who) {
        const l = promises(tasks, who);
        if (!l.length) return who ? `Em chưa ghi lời hứa nào của Sếp với ${who} ạ.` : 'Em chưa ghi lời hứa nào còn treo ạ. Sếp cứ nói "anh hứa gửi Lan bản kế hoạch thứ Năm" là em ghi.';
        return `Sếp đang hứa ${l.length} việc${who ? ` với ${who}` : ''}:\n${l.map(t => { const n = t.dueDate ? days(todayISO, t.dueDate) : null; return `- ${who ? '' : t.promisedTo + ': '}${name(t)}, ${n === null ? 'chưa có hạn' : n < 0 ? `trễ ${-n} ngày` : n === 0 ? 'hạn hôm nay' : 'hạn ' + dm(t.dueDate)}`; }).join('\n')}`;
    }

    /** Một cuộc họp: đã chốt gì, việc sinh ra tới đâu */
    function minutesSheet(id) {
        const n = notes.find(x => x.id === id); if (!n) return;
        const u = U(), box = u.sheet(n.meeting?.title || n.title), p = progress(n, tasks, delegations, todayISO), again = fn => () => { fn(); minutesSheet(id); };
        box.insertAdjacentHTML('beforeend', `<p>${metOn(n) ? 'Ngày ' + fmtDateVN(metOn(n)) + '. ' : ''}<b>${p.total ? `Xong ${p.done}/${p.total} việc${p.late.length ? `, trễ ${p.late.length}` : ''}` : 'Chưa có việc nào gắn với cuộc họp này'}</b></p>`);
        u.head(box, 'Đã chốt'); const c = conclusion(n.content); c.length ? c.forEach(x => u.row(box, x)) : u.row(box, 'Biên bản chưa có phần kết luận');
        if (p.total) u.head(box, 'Việc sinh ra');
        p.items.forEach(({ r, k }) => u.row(box, `${isOpen(r) ? '' : '✓ '}${r.title}`, [k === 'D' ? '@' + r.assignee : '', r.dueDate ? 'hạn ' + fmtDateVN(r.dueDate) : '', isOpen(r) && r.dueDate && r.dueDate < todayISO ? 'TRỄ' : ''].filter(Boolean).join(', '),
            ...(!isOpen(r) ? [] : k === 'D' ? [u.btn('Nhắn nhắc', () => P0().chase(r.assignee)), u.btn('Xong', again(() => u.change(() => { r.status = 'done'; r.completedAt = new Date().toISOString(); return [`✅ Đã xong: "${r.title}" (@${r.assignee})`]; }, 'Dạ xong ạ.')))] : [u.btn('Xong', again(() => u.done(r)))])));
        u.acts(box, u.btn('Mở biên bản đầy đủ', () => { P0().closeSheet(); switchWorkspaceTab('notes'); openNoteEditorById(n.id); }), ...(n.jot ? [u.btn('Ghi tiếp, lập biên bản', () => root.ThuKyMinutes.desk(meetings().find(e => e.id === n.meeting?.eventId) || n.meeting))] : [u.btn('📄 Xuất Word', () => root.ThuKyMinutes.formal(n.id)), u.btn('📨 Gửi kết quả họp', () => root.ThuKyMinutes.send(n.id))]), ...(n.recId ? [u.btn('🎧 Nghe lại', () => root.ThuKyMeet.openRec(n.recId))] : []));
    }

    /** Phiếu chuẩn bị trước họp */
    function prep(ev) {
        const u = U(), box = u.sheet(`Chuẩn bị: ${ev.title}`), b = meetingBrief(ev, data());
        u.row(box, `${ev.time}, ${ev.duration || 60} phút`, [ev.location, b.last ? `gặp gần nhất ${fmtDateVN(b.last.date)}: ${b.last.title}` : ''].filter(Boolean).join(' · '));
        if (b.decide.length) { u.head(box, 'Cần chốt'); b.decide.forEach(x => u.row(box, x.charAt(0).toUpperCase() + x.slice(1))); }
        if (b.prev) { u.head(box, `Lần trước, ${fmtDateVN(metOn(b.prev))}`); (b.prev.isConfidential ? ['Biên bản đánh dấu Mật'] : conclusion(b.prev.content, 4)).forEach(x => u.row(box, x)); u.acts(box, u.btn('Xem việc từ lần đó', () => minutesSheet(b.prev.id))); }
        if (b.owe.length) { u.head(box, 'Họ còn nợ Sếp'); b.owe.forEach(d => u.row(box, d.title, `@${d.assignee}, hạn ${fmtDateVN(d.dueDate)}${d.dueDate < todayISO ? ', TRỄ' : ''}`)); }
        if (b.mine.length) { u.head(box, 'Sếp đã hứa với họ'); b.mine.forEach(t => u.row(box, t.title, `${t.promisedTo}${t.dueDate ? ', hạn ' + fmtDateVN(t.dueDate) : ''}`)); }
        const shown = new Set([b.prev?.id, ...b.left.map(x => x.r.id), ...b.owe.map(x => x.id)]), more = u.related(ev).filter(r => !shown.has(r.id));
        if (more.length) { u.head(box, 'Ghi chú liên quan'); more.forEach(r => u.row(box, r.title, r.content ? r.content.slice(0, 300) : `@${r.assignee}, hạn ${fmtDateVN(r.dueDate)}`)); }
        if (b.empty && !more.length) u.row(box, 'Chưa có biên bản hay việc nào liên quan');
        u.acts(box, u.btn('✍ Ghi nhanh trong họp', () => root.ThuKyMinutes.desk(ev), 'p'), u.btn('📝 Đọc biên bản cuộc họp này', () => P0().minutes(ev)), ...(root.ThuKyRec?.supported() ? [u.btn('🎙 Ghi âm', () => root.ThuKyRec.open(ev))] : []), u.btn('🎧 Từ file ghi âm', () => root.ThuKyMeet.open(ev)), u.btn('🔊 Đọc cho tôi nghe', () => speakText(meetingText(ev, b, todayISO))));
    }
    const upcoming = () => meetings().filter(e => !e.work && (e.date > todayISO || (e.date === todayISO && mins(e.time) + (e.duration || 60) > mins(nowHM())))).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));

    // ---------- Câu nói trả lời ngay trên máy ----------
    const CALL = '^(?:em oi |thu ky oi |orion oi |orion )?', TAIL = '(?: (?:di|em|nhe|giup|cho|anh|toi|sep|a))*$';
    const RE_BRIEF = new RegExp(CALL + '(?:doc |bao cao )?(?:giao ban|bao cao (?:sang|dau ngay)|tinh hinh (?:cong viec )?hom nay)(?: (?:sang|hom nay|sang nay))*' + TAIL), RE_PREP = new RegExp(CALL + '(?:chuan bi (?:cho )?(?:cuoc )?hop|(?:cuoc )?hop (?:sap )?toi (?:co gi|can gi|the nao|la gi))(?: .{0,60})?$');
    const SELF = /^(?:(?:em|thư ký|orion) ơi,?\s+|orion,?\s+)?(?:anh|tôi|mình|sếp|em)?\s*(?:(?:đang|còn|đã|có)\s+)*(?:hứa|nợ)(?!\p{L})(.*?)(?<!\p{L})(?:gì|ai|những ai|việc nào)(?!\p{L})/iu;
    function handleLocal(f, text) {
        const raw = nfc(text).trim();
        if (RE_BRIEF.test(f)) { const b = briefNow(); return { reply: b.text, ask: b.ask }; }
        const me = raw.match(SELF);   // "anh hứa gì với Lan", "anh còn nợ ai gì"; không bắt "nợ xấu là gì"
        if (me && (/^(?:\s|với|cho|làm|những|rồi)*$/iu.test(me[1]) || U().findPerson(me[1]))) return { reply: promisesText(U().findPerson(raw)) };
        if (RE_PREP.test(f)) {
            const l = upcoming(), who = U().findPerson(raw), ks = keys(raw.replace(/chuẩn bị/giu, '')), ev = (who && l.find(e => has(`${e.title} ${e.location || ''}`, who))) || (ks.length && l.find(e => ks.some(w => ` ${fold(e.title)} `.includes(` ${w} `)))) || (!ks.length && l[0]);
            if (!ev) return ks.length ? null : { reply: 'Dạ trong Thư Ký chưa có cuộc họp nào sắp tới ạ.' };
            if (root.ThuKyVoice.active) return { reply: meetingText(ev, meetingBrief(ev, data()), todayISO) };
            prep(ev); return { opened: true };
        }
        if (/ (?:hop|giao ban) /.test(` ${f} `) && /chot (?:duoc )?(?:nhung )?gi|ket luan|(?:xong|lam|tien do) (?:toi|den) dau/.test(f) && !/^(?:em )?(?:doc|ghi|viet|soan|them|tao|luu) /.test(f)) {
            const hit = findMinutes(raw, notes, todayISO).slice(0, 4), show = n => { if (n.isConfidential) return leaveVoice(() => minutesSheet(n.id)); tell(minutesText(n, progress(n, tasks, delegations, todayISO))); };
            if (!hit.length) return null; if (!pastDate(raw, todayISO) && hit.every(n => fold(n.meeting.title) === fold(hit[0].meeting.title))) hit.length = 1;   // họp định kỳ, không nói ngày: kỳ mới nhất
            if (hit.length > 1) return { reply: `Có ${hit.length} cuộc họp khớp: ${hit.map((n, i) => `${i + 1}, ${cut(n.meeting.title)} ngày ${dm(metOn(n))}`).join('; ')}. Sếp hỏi cuộc nào ạ?`, ask: { voice: true, say: '', options: hit.map((n, i) => ({ label: `${i + 1}. ${n.meeting.title}, ${dm(metOn(n))}`, run: () => show(n) })) } };
            if (hit[0].isConfidential) { leaveVoice(() => minutesSheet(hit[0].id)); return { opened: true }; }
            return { reply: minutesText(hit[0], progress(hit[0], tasks, delegations, todayISO)) };
        }
        return null;
    }
    root.ThuKyOffice = { ...calc, askFor, briefNow, prep, minutesSheet, handleLocal, knows: (f, text) => RE_BRIEF.test(f) || RE_PREP.test(f) || SELF.test(nfc(text)) };
})(typeof window !== 'undefined' ? window : globalThis);
