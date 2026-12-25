/*!
 * Thư Ký — Ra lệnh bằng lời (v4.0): sửa, dời, hoàn thành, mở lại, xóa.
 * v5.1: câu thường ngày do js/local.js hiểu và làm ngay trên máy; báo trùng giờ kèm giờ trống gần nhất.
 * AI chỉ hiểu câu và chỉ vào một mã (T1, E2…). Máy tự tìm mục, kiểm tra, thực hiện, ghi lại để Hoàn tác, và viết xác nhận từ dữ liệu thật.
 */
(function () {
    'use strict';
    const Core = window.ThuKyCore, fold = Core.fold;
    const COLL = {
        T: { name: 'tasks', get: () => tasks, set: v => { tasks = v; }, label: 'việc' },
        E: { name: 'events', get: () => events, set: v => { events = v; }, label: 'lịch' },
        D: { name: 'delegations', get: () => delegations, set: v => { delegations = v; }, label: 'việc giao' },
        N: { name: 'notes', get: () => notes, set: v => { notes = v; }, label: 'ghi chú' },
        C: { name: 'contacts', get: () => contacts, set: v => { contacts = v; }, label: 'hồ sơ' }
    };
    const STOP = new Set('anh em sep toi minh cho cua va la thi ma o tai voi den sang vao ngay gio hom nay mai mot hai ba cai nay kia do nhe nha giup di roi xong doi xoa huy sua them viec lich hop cuoc ghi chu nhac giao cho chieu toi trua tuan thang thu duoc khong co gi nao het lai luc'.split(' '));
    const words = t => fold(t).split(/[^a-z0-9]+/).filter(w => w.length > 1 && !STOP.has(w));
    const hay = r => ` ${fold([r.title, r.assignee && '@ ' + r.assignee, r.promisedTo, r.location, r.tags].filter(Boolean).join(' ')).replace(/[^a-z0-9]+/g, ' ')} `;
    // Điểm khớp: đúng dấu được ưu tiên hơn không dấu
    function score(rec, text) {
        const h = hay(rec), exact = ` ${String([rec.title, rec.assignee, rec.promisedTo, rec.location].filter(Boolean).join(' ')).normalize('NFC').toLowerCase()} `;
        let s = 0;
        const raw = String(text).normalize('NFC').toLowerCase().split(/[^\p{L}\p{N}]+/u);
        new Set(words(text)).forEach(w => { if (h.includes(` ${w} `)) s += 1; });
        if (s) new Set(raw).forEach(w => { if (w.length > 1 && !STOP.has(fold(w)) && exact.includes(w)) s += 0.25; });
        return s;
    }
    const contentScore = (n, ws) => { const c = ` ${fold(n.content).replace(/[^a-z0-9]+/g, ' ')} `; return ws.filter(w => c.includes(` ${w} `)).length * 0.5; };
    const wholeText = r => `cả ngày ${fmtDateVN(r.date)}${ThuKyCore.lastDay(r) > r.date ? ` đến ${fmtDateVN(ThuKyCore.lastDay(r))}` : ''}`;
    const when = (k, r) => k === 'E' ? r.allDay ? wholeText(r) : `${r.time} ${fmtDateVN(r.date)}` : (r.dueDate ? `hạn ${fmtDateVN(r.dueDate)}${r.deadline ? ' ' + r.deadline : ''}` : 'chưa có hạn');
    const describe = (k, r) => `"${r.title}"${k === 'D' ? ` (@${r.assignee})` : ''}${k === 'N' ? '' : ', ' + when(k, r)}`;

    const Rem = () => window.ThuKyRemind;   // mức nhắc riêng và giờ đi đường (js/remind.js)

    // ---------- Ngữ cảnh gửi AI: tìm trong TOÀN BỘ dữ liệu trên máy, chỉ gửi mục liên quan ----------
    let refs = new Map(), lastTouched = [];
    function buildContext(text) {
        refs = new Map();
        const ws = [...new Set(words(text))], n = { T: 0, E: 0, D: 0, N: 0 }, lines = { T: [], E: [], D: [], N: [] };
        const add = (k, r, s) => {
            const ref = k + (++n[k]);
            refs.set(ref, { k, id: r.id });
            const title = aiSafeTitle(r), hit = s > 0 && title !== r.title ? ' (khớp lời nói)' : '', last = lastTouched.includes(r.id) ? ' (vừa thao tác)' : '';
            if (k === 'T') lines.T.push(`${ref} [${r.status}|${r.priority}${r.dueDate ? '|hạn ' + r.dueDate : ''}${r.deadline ? ' ' + aiSafeText(r.deadline) : ''}${r.promisedTo ? '|đã hứa với ' + aiSafeText(r.promisedTo) : ''}] ${title}${hit}${last}`);
            if (k === 'E') lines.E.push(`${ref} ${r.allDay ? `${r.date}${ThuKyCore.lastDay(r) > r.date ? ' đến ' + r.to : ''} (CẢ NGÀY)` : `${r.date} ${r.time} (dài ${r.duration || 60} phút)`} ${title}${Rem().words(r) ? ` (${Rem().words(r)})` : ''}${r.repeat || r.repeatShown ? ' (lặp lại)' : ''}${ThuKyCore.isLook(r) ? ` (lịch của ${aiSafeText(r.gext.name || 'người khác')}, KHÔNG phải của Sếp)` : r.gext ? ' (lịch Google, chỉ đọc)' : ''}${hit}${last}`);
            if (k === 'D') { const d = getDaysDiff(r.dueDate); lines.D.push(`${ref} @${aiSafeText(r.assignee)}: ${title} [${r.status === 'done' ? 'đã xong' : 'đang chờ'}|hạn ${r.dueDate}${d < 0 && r.status !== 'done' ? '|QUÁ HẠN ' + -d + ' ngày' : ''}]${hit}${last}`); }
            if (k === 'N') lines.N.push(`${ref} (${r.updatedAt || ''}) ${aiSafeText(r.title, r.isConfidential)}: ${snippet(r, ws)}${last}`);
        };
        const pick = (k, open, cap) => {
            const scored = COLL[k].get().map((r, i) => ({ r, i, s: score(r, text) + (k === 'N' ? contentScore(r, ws) : 0) + (lastTouched.includes(r.id) ? 5 : 0) }));
            const chosen = new Map();
            scored.filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 10).forEach(x => chosen.set(x.r.id, x));
            scored.filter(x => open(x.r)).sort((a, b) => sortKey(k, a.r).localeCompare(sortKey(k, b.r))).forEach(x => { if (chosen.size < cap) chosen.set(x.r.id, x); });
            chosen.forEach(x => add(k, x.r, x.s));
            return COLL[k].get().filter(open).length;
        };
        const nT = pick('T', t => t.status !== 'done', 22), nD = pick('D', d => d.status !== 'done', 20), nE = pick('E', e => ThuKyCore.lastDay(e) >= todayISO && !isNews(e), 16);
        const all = ThuKyDayCal.forAI(todayISO, 14, { mine: false }), look = events.filter(e => e.date >= todayISO && ThuKyCore.isLook(e)).slice(0, 10).map(e => `${e.date} ${e.time} ${aiSafeTitle(e)} (${aiSafeText(e.gext.name || 'người khác')})`);
        const news = events.filter(e => e.date >= todayISO && isNews(e) && !ThuKyCore.isLook(e)).slice(0, 10).map(e => `${e.date} ${e.time} ${aiSafeTitle(e)}`);
        pick('N', () => false, 5);
        return `Việc cá nhân (${nT} việc đang mở, liệt kê việc gấp và việc khớp câu nói): ${lines.T.join('; ') || 'Không có'}
Việc đã giao (${nD} đang chờ): ${lines.D.join('; ') || 'Không có'}
Lịch họp (${nE} sắp tới, ${settings.readMainCal ? 'gồm cả lịch Google của Sếp' : 'chỉ tính lịch trong Thư Ký'}): ${lines.E.join('; ') || 'Trống'}${news.length ? `\nTin cần theo dõi (KHÔNG phải họp, Sếp không phải dự): ${news.join('; ')}` : ''}${all ? `\nLịch cả ngày trong 14 ngày tới (chỉ đọc): ${all}` : ''}${look.length ? `\nLịch người khác chia sẻ (KHÔNG phải lịch của Sếp, chỉ dùng khi Sếp hỏi về họ): ${look.join('; ')}` : ''}
Ghi chú liên quan: ${lines.N.join(' || ') || 'Không có'}`;
    }
    const sortKey = (k, r) => k === 'E' ? r.date + r.time : (r.dueDate || '9999');   // gấp trước, quá hạn lên đầu
    function snippet(n, ws) {
        if (n.isConfidential) return '[Mật, đã ẩn]';
        const c = String(n.content || '').replace(/\s+/g, ' ');
        const f = fold(c); let at = -1;
        for (const w of ws) { at = f.indexOf(w); if (at >= 0) break; }
        const from = Math.max(0, at - 200);
        return aiSafeText(c.slice(from, from + 700));
    }

    // ---------- Ghi lại để Hoàn tác ----------
    const VOLATILE = new Set(['gcal', 'gcalPending', 'gcalError', 'modifiedAt', 'deviceId', 'completedAt', 'updatedAt']);
    const clone = o => JSON.parse(JSON.stringify(o));
    const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
    const snapshot = () => Object.fromEntries(Object.entries(COLL).map(([k, c]) => [k, new Map(c.get().map((r, i) => [r.id, { i, r: clone(r) }]))]));
    function recordTx(before) {
        const after = snapshot(), changes = [];
        Object.keys(COLL).forEach(k => {
            before[k].forEach((v, id) => { const a = after[k].get(id); if (!a) changes.push({ k, id, i: v.i, before: v.r, after: null }); else if (Object.keys({ ...v.r, ...a.r }).some(f => !VOLATILE.has(f) && !same(v.r[f], a.r[f]))) changes.push({ k, id, before: v.r, after: a.r }); });
            after[k].forEach((v, id) => { if (!before[k].has(id)) changes.push({ k, id, before: null, after: v.r }); });
        });
        if (!changes.length) return null;
        const tx = { id: uid('tx'), at: Date.now(), changes };
        undoLog.unshift(tx); undoLog = undoLog.slice(0, 15);
        while (undoLog.length > 1 && JSON.stringify(undoLog).length > 200000) undoLog.pop();
        lastTouched = changes.filter(c => c.k !== 'C').map(c => c.id);
        saveAllData();
        return tx.id;
    }
    function renderAll() { sortEvents(); renderTasks(); renderDelegations(); renderSchedule(); renderNotes(); renderContacts(); renderWeeklyReview(); updateAssigneeFilterDropdown(); }
    function undo(txId) {
        const tx = undoLog.find(t => t.id === txId);
        if (!tx) { showToast('Thao tác này đã quá cũ để hoàn tác.', 'info'); return false; }
        let kept = 0;
        tx.changes.forEach(c => {
            const list = COLL[c.k].get(), cur = list.find(r => r.id === c.id);
            if (!c.before) {   // đã tạo → xóa, trừ khi Sếp đã sửa nó sau đó
                if (!cur) return;
                if (Object.keys(cur).some(f => !VOLATILE.has(f) && !same(cur[f], c.after[f]))) { kept++; return; }
                list.splice(list.indexOf(cur), 1);
            } else if (!c.after) { if (!cur) list.splice(Math.min(c.i ?? 0, list.length), 0, clone(c.before)); }
            else if (cur) Object.keys({ ...c.before, ...c.after }).forEach(f => {
                if (['gcal', 'gcalPending', 'gcalError', 'modifiedAt', 'deviceId'].includes(f) || same(c.before[f], c.after[f])) return;
                if (!same(cur[f], c.after[f])) { kept++; return; }   // đã đổi tiếp sau đó → giữ bản mới hơn
                if (c.before[f] === undefined) delete cur[f]; else cur[f] = clone(c.before[f]);
            });
        });
        undoLog = undoLog.filter(t => t.id !== txId);
        saveAllData(); renderAll();
        showToast(kept ? `Đã hoàn tác, giữ lại ${kept} chỗ Sếp đã sửa sau đó.` : 'Đã hoàn tác.', 'success');
        return true;
    }

    // ---------- Thực hiện ----------
    const EDIT = new Set(['update', 'complete', 'reopen', 'delete']);
    let pending = null;   // {kind:'choice'|'confirm', at, ops|op, options}
    function validate(op) {
        const t = op.target, r = t.rec, a = op.act;
        if (r.gext) return `${describe(t.k, r)} nằm trên lịch Google, em chỉ đọc được. Sếp sửa trong app Google Calendar giúp em`;
        if (op.type === 'delete') return null;
        if (op.type === 'complete') return t.k === 'T' || t.k === 'D' ? null : `${describe(t.k, r)} là ${COLL[t.k].label}, không có trạng thái hoàn thành`;
        if (op.type === 'reopen') return t.k === 'T' || t.k === 'D' ? null : `không mở lại được ${COLL[t.k].label}`;
        const p = {};
        if (a.title) p.title = String(a.title).trim();
        const rawDate = a.dueDate || a.date;
        if (rawDate) { const d = normalizeISODate(rawDate); if (!d) return `em chưa rõ ngày mới của ${describe(t.k, r)}`; if (t.k !== 'N') p[t.k === 'E' ? 'date' : 'dueDate'] = d; }
        const rawTime = a.time || (t.k === 'T' ? a.deadline : '');
        if (t.k === 'E' && r.allDay && !normalizeTime(rawTime)) {   // dời lịch cả ngày: giữ số ngày, trừ khi Sếp nói ngày kết thúc mới
            const len = getDaysDiff(ThuKyCore.lastDay(r)) - getDaysDiff(r.date), d = p.date || r.date, end = normalizeISODate(a.endDate || a.to);
            if (p.date || end) p.to = end && end >= d ? end : addDaysISO(d, len);
        } else if (t.k === 'E' && r.allDay) { p.allDay = false; p.to = ''; }
        else if (t.k === 'E' && !rawTime && (a.allDay === true || a.to && a.to > (p.date || r.date))) { p.allDay = true; p.time = ''; p.to = normalizeISODate(a.endDate || a.to) || p.date || r.date; }
        if (rawTime && !(t.k === 'E' && r.allDay && !normalizeTime(rawTime))) {
            const tm = normalizeTime(rawTime);
            if (t.k === 'E') { if (!tm) return `em chưa rõ giờ mới của ${describe(t.k, r)}`; p.time = tm; }
            else if (t.k === 'T') p.deadline = tm || String(rawTime);
        }
        if (t.k === 'E') { if (a.duration > 0) p.duration = Math.max(15, a.duration); if (a.location) p.location = a.location; }
        const own = 'ET'.includes(t.k) && Rem().clean(a.remind), whole = t.k === 'E' && (p.allDay ?? r.allDay);
        if (own && whole && !own.some(x => x === Rem().EVE || x >= 1440)) return `${describe(t.k, r)} là lịch cả ngày nên em nhắc từ 20:00 tối hôm trước. Muốn sớm hơn thì Sếp nói số ngày`;
        if (own && t.k === 'T' && !(p.dueDate || r.dueDate)) return `${describe(t.k, r)}, Sếp cho em ngày giờ để em nhắc`;
        if (own) p.remind = own;
        if (t.k === 'E' && !whole && Rem().trip(a.travel)) p.travel = Rem().trip(a.travel);
        if (a.priority && (t.k === 'T' || t.k === 'D')) p.priority = normalizePriority(a.priority);
        if (a.assignee && t.k === 'D') p.assignee = String(a.assignee).replace(/^@/, '').trim();
        if (a.promisedTo && t.k === 'T') p.promisedTo = String(a.promisedTo).replace(/^@/, '').trim();
        if (a.content && t.k === 'N') p.content = `${r.content}\n${a.content}`.trim();   // chỉ viết thêm, không bao giờ ghi đè
        if (a.content && t.k === 'D') p.note = [r.note, a.content].filter(Boolean).join('; ');
        if (a.repeat && (t.k === 'T' || t.k === 'E')) {
            if (a.repeat !== 'none' && !ThuKyPlanner.RULES[a.repeat]) return `em chưa hiểu kiểu lặp của ${describe(t.k, r)}`;
            if (a.repeat !== 'none' && t.k === 'T' && !(p.dueDate || r.dueDate)) return `${describe(t.k, r)}, Sếp cho em ngày bắt đầu để lặp`;
            if (a.repeat !== 'none' || r.repeat || r.seriesId) p.repeat = a.repeat;
        }
        Object.keys(p).forEach(f => { if (same(p[f], r[f])) delete p[f]; });
        if (!Object.keys(p).length) return `${describe(t.k, r)} vốn đã như vậy, em không đổi gì`;
        op.patch = p;
        return null;
    }
    const FIELD = { title: 'tên', duration: 'thời lượng', location: 'địa điểm', priority: 'ưu tiên', assignee: 'người làm', promisedTo: 'hứa với', content: 'nội dung', note: 'ghi chú' };
    function run(op) {
        const { k, id } = op.target, list = COLL[k].get(), r = list.find(x => x.id === id);
        if (!r) return `❓ Mục "${op.target.rec.title}" không còn nữa.`;
        const icon = { T: '✅', E: '📅', D: '🤝', N: '📝' }[k];
        if (op.type === 'delete' && k === 'E') return ThuKyPlanner.cut(id, op.all)[0];
        if (op.type === 'delete') { list.splice(list.indexOf(r), 1); if (k === 'T') ThuKySched.free(id); return `🗑 Đã xóa ${COLL[k].label} "${r.title}"`; }
        if (op.type === 'complete') { r.status = 'done'; r.completedAt = new Date().toISOString(); const n = k === 'T' && ThuKyPlanner.onTaskDone(r); return `✅ Đã xong: "${r.title}"${k === 'D' ? ` (@${r.assignee})` : ''}${n ? `, kỳ sau ${fmtDateVN(n.dueDate)}` : ''}`; }
        if (op.type === 'reopen') { r.status = k === 'D' ? 'waiting' : 'todo'; r.completedAt = ''; if (k === 'T') ThuKyPlanner.onTaskReopen(r); return `↺ Đã mở lại: "${r.title}"`; }
        const old = clone(r), p = { ...op.patch }, rule = p.repeat; delete p.repeat;
        if (k === 'T' && p.dueDate && r.dueDate && p.dueDate > r.dueDate) r.rescheduleCount = (r.rescheduleCount || 0) + 1;
        if (k === 'E' && p.date && p.date !== r.date && !rule) ThuKyPlanner.handOver(r);   // dời một buổi thì các buổi khác giữ nguyên
        if (p.assignee || p.promisedTo) ensureContactExists(p.assignee || p.promisedTo);
        Object.assign(r, p); if (k === 'E' && r.work && (p.date || p.time)) r.pin = true;   // Sếp tự đặt giờ thì em không dời nữa
        if (k === 'N') r.updatedAt = nowLabel();
        const parts = [];
        if (rule === 'none') { const gone = k === 'E' ? ThuKyPlanner.stopSeries(r) : 0; delete r.repeat; parts.push(`đã dừng lặp${gone ? `, bỏ ${gone} buổi sau` : ''}`); }
        else if (rule) { if (k === 'E') ThuKyPlanner.stopSeries(r); r.repeat = rule; delete r.repeatDay; delete r.seriesId; parts.push(`lặp ${ThuKyPlanner.RULES[rule]}`); }
        if (p.remind || p.travel) {
            parts.push(Rem().words(k === 'E' ? r : { ...r, travel: 0 }) || 'nhắc như thường');
            const later = k === 'E' && r.seriesId ? events.filter(e => e.seriesId === r.seriesId && e.date > r.date) : []; later.forEach(e => { if (p.remind) e.remind = p.remind; if (p.travel) e.travel = p.travel; });
            if (later.length) parts.push(`cả ${later.length} buổi sau`);
        }
        if (p.date || p.time || p.to || p.dueDate || p.deadline) parts.push(`${when(k, old)} → ${when(k, r)}`);
        Object.keys(p).filter(f => FIELD[f]).forEach(f => parts.push(f === 'content' ? 'đã viết thêm vào cuối' : (f === 'title' ? `tên mới "${r.title}"` : `${FIELD[f]}: ${f === 'priority' ? { high: 'cao', medium: 'vừa', low: 'thấp' }[r[f]] : r[f]}`)));
        return `${icon} "${old.title}": ${parts.join('; ')}`;
    }
    /** Hai mục giống nhau theo lời nói → phải hỏi. */
    function rivals(target, text) {
        const s = score(target.rec, text);
        if (s <= 0 || lastTouched.includes(target.id)) return [];
        const open = r => target.k === 'E' ? ThuKyCore.lastDay(r) >= todayISO : r.status !== 'done';
        const live = target.k !== 'N' && open(target.rec);
        return COLL[target.k].get().filter(r => r.id !== target.id && (!live || open(r)) && score(r, text) >= s).slice(0, 4);
    }
    /** Mức nhắc riêng AI trả về (remindBefore, travelMinutes): chỉ nhận khi Sếp có nói tới. Máy tự đọc được từ câu nói thì theo câu nói */
    function ownRemind(a, text, one) {
        const { remindBefore, travelMinutes, ...x } = a; if (x.remind || x.travel || !['create_event', 'create_task', 'update'].includes(a.type)) return x;
        const f = ` ${fold(text)} `, said = one ? Local.pickRemind(Local.trim(text)) : null, sure = said && !(said.hour && said.head);
        const own = sure && said.remind || (/ (?:nhac|bao) /.test(f) ? Rem().clean(remindBefore) : null), go = sure && said.travel || (/ (?:di|duong|chuyen|lai|chay|xe|xa|cach) /.test(f) ? Rem().trip(travelMinutes) : 0);
        return { ...x, ...(own ? { remind: own } : {}), ...(go && a.type !== 'create_task' ? { travel: go } : {}) };
    }
    /** Trả về {badges, txId, say, ask}. say: câu phải nói thay cho lời AI (khi có việc chưa làm được). */
    function apply(actions, text, { allowEdits = true, before: first = null, chat = false, fill = chat, reply = '' } = {}) {
        const before = snapshot(), badges = first ? first() : [], problems = [], held = [];
        let choice = null;
        // AI dự phòng có khi trả sai khuôn: chữ mà là cả một khối thì coi như không có
        const plainText = a => { for (const f of ['title', 'content', 'assignee', 'promisedTo', 'location', 'date', 'time', 'dueDate', 'deadline', 'endDate', 'to', 'repeat', 'ref', 'category', 'priority']) if (a[f] !== null && typeof a[f] === 'object' || typeof a[f] === 'boolean') { a = { ...a }; delete a[f]; } return a; };
        actions = (Array.isArray(actions) ? actions.filter(a => a && typeof a === 'object').map(plainText) : []).map(a => a.title ? { ...a, title: Local.cleanTitle(a.title), said: a.title } : a);
        actions = actions.map(a => ownRemind(a, chat ? text : '', fill && actions.length === 1));
        const ready = [], made = actions.filter(a => !EDIT.has(a.type)); let slot = null;
        if (chat) made.forEach((a, i) => {
            if (!a.title) { problems.push('Em chưa rõ tên mục cần ghi'); return; }
            if (a.type === 'create_delegation' && !String(a.assignee || '').replace(/^@/, '').trim()) { made[i] = null; problems.push(`Em chưa giao "${a.title}" vì chưa rõ giao cho ai`); return; }
            if (fill && actions.length === 1 && (a.type === 'create_task' || a.type === 'create_delegation')) made[i] = a = Local.repairDue(a, null, text, reply, localCtx());
            if (a.type !== 'create_event') return;
            const all = asWhole(a, fill && actions.length === 1 ? text : ''); if (all) { made[i] = all; return; }
            if (fill && actions.length === 1) made[i] = a = Local.repairEvent({ ...a, title: a.said }, text, localCtx()), made[i] = a = Local.repairDue(Local.repairTime(a, '', text, reply, localCtx()), null, text, reply, localCtx());
            const date = normalizeISODate(a.date), time = normalizeTime(a.time); if (date && time) return;
            made[i] = null;   // chưa đủ ngày giờ: chưa đặt, và phải nói thật
            if (!slot && actions.length === 1) slot = { act: { duration: 60, location: '', ...a, date, time } }; else problems.push(`Em chưa đặt lịch "${a.title}" vì chưa rõ ${date ? 'giờ' : time ? 'ngày' : 'ngày giờ'}`);
        });
        actions.filter(a => EDIT.has(a.type)).forEach(a => {
            if (!allowEdits) { problems.push('Lệnh sửa hoặc xóa lấy từ ảnh thì em không tự làm, Sếp nói trực tiếp giúp em'); return; }
            const ref = refs.get(String(a.ref || '').toUpperCase().trim()), rec = ref && COLL[ref.k].get().find(r => r.id === ref.id);
            if (!rec) { problems.push('Em chưa rõ Sếp muốn nói mục nào'); return; }
            if (fill && a.type === 'update' && ref.k === 'E' && actions.length === 1) a = Local.repairTime(a, rec.time, text, reply, localCtx());
            if (fill && a.type === 'update' && 'ETD'.includes(ref.k) && actions.length === 1) a = Local.repairDue(a, { ...rec, k: ref.k }, text, reply, localCtx());
            const op = { type: a.type, act: a, target: { k: ref.k, id: rec.id, rec } };
            const bad = validate(op);
            if (bad) { problems.push(bad.charAt(0).toUpperCase() + bad.slice(1)); return; }
            const others = rivals(op.target, text);
            if (others.length && !choice) { choice = { op, options: [rec, ...others] }; return; }
            ready.push(op);
        });
        const many = ready.length >= 3;
        ready.forEach(op => { if (op.type === 'delete' || many) held.push(op); else badges.push(run(op)); });
        badges.push(...applyAIActions(made.filter(Boolean)));
        badges.push(...ThuKySched.giveWay());   // ô làm việc nhường chỗ trước, còn lại mới là trùng giờ thật
        const clash = clashes(before.E); clash.forEach(c => badges.push(`⚠ ${c.text}`));
        if (chat) events.forEach(e => { const b = before.E.get(e.id)?.r, g = (!b || b.date !== e.date || b.time !== e.time) && !e.seriesId && ThuKySched.guardFor(e); if (g) badges.push(`⚠ ${e.time} ${fmtDateVN(e.date)} là giờ Sếp dặn giữ trống (${g.text})`); });
        const txId = finish(before, badges);
        problems.forEach(p => badges.push('❓ ' + p + '.'));
        let ask = null;
        if (slot) return { badges, txId, say: askSlot(slot).reply, ask };
        if (choice) ask = askChoice(choice); else if (held.length) ask = askConfirm(held); else if (chat && clash.length === 1 && !problems.length) expect(ask = askClash(clash[0]));
        const say = [badges.length && (ask || problems.length) ? badges.map(b => b.replace(/^\S+\s/, '')).join('. ') + '.' : '', ask ? ask.say : ''].filter(Boolean).join('\n');
        return { badges, txId, say: ask || problems.length ? say : '', ask };
    }
    /** Lịch cả ngày hoặc nhiều ngày: theo lời Sếp nói, rồi mới theo AI. null = lịch có giờ */
    function asWhole(a, text) {
        const said = text && Local.span(Local.trim(text), localCtx()), ok = v => normalizeISODate(v) || '';
        const date = said && !said.bad && said.date || ok(a.date), to = said && !said.bad && said.to || ok(a.endDate || a.to);
        if (!date || !(said && !said.bad && said.date) && !(a.allDay === true && !(normalizeTime(a.time) && text && Local.clocks(text).length)) && !(to > date && !normalizeTime(a.time))) return null;
        const { endDate, ...rest } = a; return { ...rest, title: Local.cleanTitle(a.said || a.title), allDay: true, date, to: to > date ? to : date, time: '' };
    }
    // ---------- Trùng giờ ----------
    const minOf = t => { const [h, m] = String(t || '09:00').split(':').map(Number); return h * 60 + m; };
    const overlap = e => e.allDay ? [] : meetings().filter(o => o.id !== e.id && o.date === e.date && minOf(o.time) < minOf(e.time) + (e.duration || 60) && minOf(e.time) < minOf(o.time) + (o.duration || 60));
    /** Lịch vừa thêm hoặc vừa dời mà đè lên lịch khác */
    function clashes(old) {
        return events.filter(e => { const b = old.get(e.id)?.r; return (!b || b.date !== e.date || b.time !== e.time || b.duration !== e.duration) && !e.repeat && !e.seriesId; })
            .map(rec => ({ rec, others: overlap(rec) })).filter(c => c.others.length).map(c => ({ ...c, text: `Trùng giờ với "${c.others[0].title}" lúc ${c.others[0].time}${c.others.length > 1 ? ` và ${c.others.length - 1} lịch khác` : ''}` }));
    }
    /** Giờ trống gần nhất trong ngày đủ chỗ cho lịch này */
    function nearestFree(e) {
        const d = e.duration || 60, at = minOf(e.time), now = e.date === todayISO ? new Date().toTimeString().slice(0, 5) : '';
        const best = ThuKyPlanner.freeSlots(meetings().filter(x => x.id !== e.id), e.date, { from: '07:00', to: '21:00', lunch: ['00:00', '00:00'], min: d, now }).map(s => { const a = minOf(s.time), b = a + s.minutes - d; return Math.min(Math.max(at, a), b); }).sort((x, y) => Math.abs(x - at) - Math.abs(y - at))[0];
        return best === undefined ? '' : `${String(Math.floor(best / 60)).padStart(2, '0')}:${String(best % 60).padStart(2, '0')}`;
    }
    /** Cho js/sched.js: sửa hoặc bỏ nhiều lịch trong một thao tác, rồi báo kết quả */
    function edit(list, msg, tools) {
        const r = transact(() => list.map(x => {
            const e = events.find(y => y.id === x.id); if (!e || e.gext) return ''; if (x.gone) return ThuKyPlanner.cut(e.id, false)[0];
            const was = when('E', e); if (x.patch.date && x.patch.date !== e.date) ThuKyPlanner.handOver(e); Object.assign(e, x.patch); return `📅 "${title(e)}": ${was} → ${when('E', e)}`;
        }).filter(Boolean));
        appendChatMessage('ai', r.badges.length ? msg() : 'Các lịch này không còn nữa ạ.', r.badges, true, null, { txId: r.txId, local: true, tools }); ThuKyPlanner.renderCard();
    }
    function askClash({ rec, text }) {
        const t = nearestFree(rec), id = rec.id, live = () => events.find(x => x.id === id), gone = () => appendChatMessage('ai', 'Lịch này không còn nữa ạ.', [], true, null, { local: true });
        const redo = (fn, msg) => { const r = transact(fn); appendChatMessage('ai', msg, r.badges, true, null, { txId: r.txId, local: true }); };
        const END = '(?: (?:di|em|nhe|nha|luon|a|gio|nay))*$';
        return { voice: true, say: `${text}. ${t ? `Gần nhất còn trống ${t}, Sếp có muốn em dời sang đó không ạ?` : 'Hôm đó không còn khoảng trống nào đủ dài.'}`, no: () => appendChatMessage('ai', 'Dạ, em giữ nguyên giờ đó ạ.', [], true, null, { local: true }), options: [
            ...(t ? [{ label: `Dời sang ${t}`, yes: true, re: new RegExp('^(?:co|doi)(?: (?:sang|qua|do|gio|\\d+))*' + END), run: () => { const e = live(); if (!e) return gone(); redo(() => { e.time = t; return [`📅 "${e.title}": dời sang ${t} ${fmtDateVN(e.date)}`]; }, `Dạ em dời sang ${t} ạ.`); } }] : []),
            { label: 'Giữ nguyên giờ này', re: new RegExp('^(?:cu )?giu(?: (?:nguyen|lai))*' + END), run: () => appendChatMessage('ai', 'Dạ, em giữ nguyên giờ đó ạ.', [], true, null, { local: true }) },
            { label: 'Bỏ lịch này', re: new RegExp('^(?:bo|huy|xoa)(?: (?:lich|cai))*' + END), run: () => { const e = live(); if (!e) return gone(); redo(() => { events.splice(events.indexOf(e), 1); return [`🗑 Đã bỏ lịch "${e.title}"`]; }, 'Dạ em bỏ rồi ạ.'); } }] };
    }
    /** Cho js/planner.js: chạy fn (tự sửa dữ liệu, trả về các dòng kết quả) như một thao tác có Hoàn tác. */
    function transact(fn) { const before = snapshot(), badges = fn(); return { badges, txId: finish(before, badges) }; }
    function finish(before, badges) {
        ThuKyPlanner.extendSeries(); badges.push(...ThuKySched.giveWay());
        saveAllData(); renderAll();
        const txId = recordTx(before);
        if (txId && !flushLocal()) badges.push('⚠ Chưa lưu được xuống máy, bộ nhớ đã đầy.');
        else if (txId && settings.gcalPush && window.ThuKySync?.pendingCount() && !ThuKySync.connected) badges.push('⚠ Đã đổi trong app, CHƯA cập nhật nhắc trên điện thoại. Chạm chip Google phía trên.');
        return txId;
    }
    function commitHeld(ops) {
        pending = null;
        const before = snapshot(), badges = ops.map(run), txId = finish(before, badges);
        appendChatMessage('ai', badges.length > 1 ? `Dạ xong ${badges.length} mục ạ.` : 'Dạ xong ạ.', badges, true, null, { txId, local: true });
    }
    function cancel() { pending = null; appendChatMessage('ai', 'Dạ, em giữ nguyên ạ.', [], true, null, { local: true }); }
    function askConfirm(ops) {
        const list = ops.map(o => `${{ delete: 'Xóa', complete: 'Hoàn thành', reopen: 'Mở lại', update: 'Sửa' }[o.type]} ${describe(o.target.k, o.target.rec)}`);
        const series = ops.length === 1 && ops[0].type === 'delete' && ops[0].target.k === 'E' && ThuKyPlanner.inSeries(ops[0].target.rec), every = () => commitHeld(ops.map(o => ({ ...o, all: true })));
        pending = { kind: 'confirm', at: Date.now(), ops, ...(series ? { every } : {}) };
        return { voice: true, say: `Em xác nhận lại: ${list.join('; ')}. ${series ? 'Lịch này lặp lại: Sếp xóa buổi này hay cả các buổi sau ạ?' : 'Sếp đồng ý không ạ?'}`, options: [{ label: series ? 'Chỉ xóa buổi này' : 'Đồng ý', run: () => commitHeld(ops) }, ...(series ? [{ label: 'Xóa cả các buổi sau', run: every }] : []), { label: 'Thôi, giữ nguyên', run: cancel }] };
    }
    function askChoice({ op, options }) {
        const pickOne = rec => {
            const o = { type: op.type, act: op.act, target: { k: op.target.k, id: rec.id, rec } }, bad = validate(o);
            pending = null;
            if (bad) return appendChatMessage('ai', 'Dạ, ' + bad + '.', [], true, null, { local: true });
            if (o.type === 'delete') { const a = askConfirm([o]); return showAsk(a); }
            commitHeld([o]);
        };
        pending = { kind: 'choice', at: Date.now(), options, pickOne, k: op.target.k };
        return { voice: true, say: `Có ${options.length} mục giống nhau: ${options.map((r, i) => `${i + 1}, ${describe(op.target.k, r)}`).join('; ')}. Sếp chọn mục số mấy ạ?`, options: [...options.map((r, i) => ({ label: `${i + 1}. ${describe(op.target.k, r)}`, run: () => pickOne(r) })), { label: 'Thôi', run: cancel }] };
    }
    function showAsk(ask) { appendChatMessage('ai', ask.say, [], true, null, { ask, local: true }); }

    // ---------- Câu trả lời và lệnh xử lý ngay trên máy, không gọi AI ----------
    const YES = /^(?:da |vang |uh |u |o )*(?:dong y|ok|oke|okay|co|dung|dung roi|duoc|duoc roi|lam di|xoa di|xoa|chac chan|u|uh|um|vang|da|nhat tri)(?: (?:em|di|nhe|nha|roi|luon))*$/;
    const NO = /^(?:khong|thoi|dung lai|huy|giu nguyen|bo qua|khoan)(?: (?:em|di|nhe|nha|can|xoa|dong y|phai|lam|nua))*$/;
    const ORD = [['nhat', 'dau', 'dau tien', '1', 'mot'], ['hai', '2', 'nhi'], ['ba', '3'], ['tu', 'bon', '4'], ['nam', '5']];
    const lookOn = d => events.filter(e => e.date === d && ThuKyCore.isLook(e)).sort((a, b) => a.time.localeCompare(b.time)), lookLine = e => `- ${e.time} ${title(e)}${e.gext.name ? ` (${e.gext.name})` : ''}`;
    const newsOn = d => events.filter(e => e.date === d && isNews(e) && !ThuKyCore.isLook(e)).sort((a, b) => a.time.localeCompare(b.time));
    function agenda(offset) {
        const day = addDaysISO(todayISO, offset), name = offset ? 'Ngày mai' : 'Hôm nay';
        const news = newsOn(day), ev = meetings().filter(e => e.date === day).sort((a, b) => a.time.localeCompare(b.time));
        const due = tasks.filter(t => t.status !== 'done' && t.dueDate === day), late = offset ? [] : tasks.filter(t => t.status !== 'done' && t.dueDate && t.dueDate < todayISO);
        const del = delegations.filter(d => d.status !== 'done' && (d.dueDate === day || (!offset && d.dueDate < todayISO)));
        const out = [], all = ThuKyDayCal.line(day), look = lookOn(day);
        if (all) out.push(`**Cả ngày:** ${all}`);
        const own = ev.filter(e => e.work), met = ev.filter(e => !e.work); if (met.length) out.push(`**${met.length} lịch họp**`, ...met.map(e => `- ${e.time} ${title(e)}`)); if (own.length) out.push('**Giờ đã giữ để làm việc**', ...own.map(e => `- ${e.time} ${title(e).replace(/^Làm: /, '')}`));
        if (news.length) out.push('**Tin cần theo dõi**', ...news.map(e => `- ${e.time} ${title(e)}`));
        if (late.length) out.push(`**${late.length} việc quá hạn**`, ...late.slice(0, 5).map(t => `- ${title(t)}`));
        if (due.length) out.push(`**${due.length} việc đến hạn**`, ...due.map(t => `- ${title(t)}`));
        if (del.length) out.push(`**${del.length} việc cần đôn đốc**`, ...del.slice(0, 5).map(d => `- ${d.assignee}: ${title(d)}`));
        if (look.length) out.push('**Lịch người khác**', ...look.slice(0, 5).map(lookLine));
        return out.length ? `${name}, tính theo dữ liệu trong Thư Ký:\n${out.join('\n')}` : `${name} trong Thư Ký chưa có lịch hay việc nào đến hạn ạ.`;
    }
    /** Câu đang nằm trong hàng chờ: hôm nay nói mà máy tự hiểu được thì làm luôn, khỏi chờ AI. Giờ tính từ lúc nói (at), không phải lúc làm */
    function replayLocal(text, at) {
        const said = at ? new Date(at).toTimeString().slice(0, 5) : nowHM();
        if (pending && Date.now() - pending.at < 180e3) return false; const u = Local.understand(text, { ...localCtx(), now: said }); if (u?.do !== 'add') return false;
        const r = runLocal(u, text); if (!r) return false;
        const day = u.act.date || u.act.dueDate, hm = u.act.time || u.act.deadline; if (day === todayISO && hm > said && hm <= nowHM()) r.reply += `\n⚠️ Sếp nhắn lúc ${said}, giờ mới tới em nên ${hm} đã qua rồi ạ. Cần dời thì Sếp bảo em.`;
        appendChatMessage('user', '↻ ' + text); appendChatMessage('ai', r.reply, r.badges || [], true, null, { local: true, txId: r.txId, ask: r.ask, redo: text }); return true;
    }
    /** Hiện câu trả lời của một mô-đun. {opened} là đã mở bảng, không có lời */
    function show(pl, text) {
        if (pl.opened) return true; if (pl.ask) expect(pl.ask); if (text) say(text);
        appendChatMessage('ai', pl.reply, pl.badges || [], true, null, { local: true, ask: pl.ask, priv: pl.priv, txId: pl.txId, tools: pl.tools }); return true;
    }
    const TOOLS = ['find', 'plan', 'shift', 'cancel', 'block', 'stats', 'clash', 'snooze', 'repeat', 'due'];
    const toolText = () => `CÔNG CỤ CỦA APP: app tính trên lịch thật của ${settings.userTitle}, bạn KHÔNG tự tính hay bịa giờ trống. Câu mới nhất cần đúng một trong các việc sau thì điền tool, để actions rỗng, reply một câu ngắn. Không cần thì bỏ trống tool.
- find: tìm giờ còn trống, gợi ý giờ để hẹn hoặc họp khi CHƯA có giờ cụ thể (from, to, part, minutes, count = số khung giờ, title = "Gặp Minh").
- plan: xếp các việc đang mở vào lịch, lên kế hoạch làm việc cho ngày hoặc tuần (from, to).
- shift: dời hoặc lùi NHIỀU lịch họp cùng lúc (from, to, part = nhóm lịch cần dời; newDate = ngày mới, hoặc minutes = số phút lùi, số âm là sớm lên). Chỉ một lịch thì dùng action update.
- cancel: hủy NHIỀU lịch họp cùng lúc (from, to, part). Một lịch thì dùng action delete.
- block: giữ chỗ trong lịch để tự làm một việc khi chưa rõ giờ (from, to, part, minutes, title).
- stats: đã hoặc sẽ họp bao nhiêu tiếng, mấy cuộc (from, to). clash: tìm lịch trùng giờ (from, to). due: việc nào sắp đến hạn, việc nào gấp (from, to).
- snooze: hẹn nhắc lại một việc đã có mà KHÔNG đổi hạn (title = tên việc, để trống nếu là việc vừa nhắc; minutes = sau mấy phút, hoặc from và time).
- repeat: nhắc lặp nhiều lần trong ngày tới khi xong (title, minutes = mỗi mấy phút, time = lần đầu nếu nói rõ).`;
    /** AI hiểu câu nói rồi gọi công cụ của app: app tính trên dữ liệu thật và trả lời. false = không dùng được */
    function tool(t) { const r = t && typeof t === 'object' && (ThuKySched.fromAI(t) || ThuKyNudge.fromAI(t)); if (!r) return false; if (r.opened) appendChatMessage('ai', 'Dạ, em mở bảng cho Sếp xem trước ạ.', [], true, null, { local: true }); return show(r); }
    /** true = đã xử lý xong trên máy */
    function handleLocal(text) {
        const f = fold(text).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
        if (pending && Date.now() - pending.at < 180e3) {
            const p = pending;
            if (NO.test(f)) { say(text); if (p.no) { pending = null; return p.no() || true; } cancel(); return true; }
            if (p.every && /^(?:da |vang |em )*(?:xoa |bo |huy )?(?:ca|het|tat ca|toan bo)(?: (?:chuoi|cac|nhung|buoi|sau|luon|di|em|nhe|nha|het|a|lich))*$/.test(f)) { say(text); p.every(); return true; }
            if (p.kind === 'confirm' && (YES.test(f) || p.every && /^(?:chi )?(?:xoa |bo |huy )?(?:chi |mot |moi )?buoi (?:nay|do|dau)(?: (?:thoi|em|nhe|nha|di|a))*$/.test(f))) { say(text); commitHeld(p.ops); return true; }
            if (p.kind === 'choice') {
                const m = f.match(/^(?:cai |muc |so |chon |lay |thu |cuoc |viec |lich )*(nhat|dau tien|dau|mot|hai|nhi|ba|tu|bon|nam|\d)(?: (?:nhe|em|di|nha))*$/);
                let i = m ? ORD.findIndex(o => o.includes(m[1])) : -1;
                if (i < 0) { const s = p.options.map(r => words(text + ' ').filter(w => ` ${fold(describe(p.k, r)).replace(/[^a-z0-9]+/g, ' ')} `.includes(` ${w} `)).length), max = Math.max(...s); if (max > 0 && s.filter(x => x === max).length === 1) i = s.indexOf(max); }
                if (p.options[i]) { say(text); p.pickOne(p.options[i]); return true; }
            }
            if (p.kind === 'slot') {   // vừa hỏi "mấy giờ ạ?"
                const pr = Local.pickRemind(Local.trim(text)); if (pr?.rest && !pr.hour) { if (pr.remind) p.act.remind = pr.remind; if (pr.travel) p.act.travel = pr.travel; }
                const ans = pr?.rest && !pr.hour ? pr.rest : text;
                const sp = Local.span(Local.trim(ans), localCtx()), day = p.act.allDay && !sp ? Local.slotFill(ans, '', localCtx()) : null;
                const all = sp ? !sp.bad && !sp.rest && (sp.date || p.act.date) && { date: sp.date || p.act.date, to: sp.date ? sp.to : p.act.date } : day?.date && !day.time && { date: day.date, to: day.date };
                if (all) { pending = null; say(text); const r = runLocal({ do: 'add', act: { ...p.act, ...all, allDay: true, time: '' } }, text); appendChatMessage('ai', r.reply, r.badges || [], true, null, { local: true, txId: r.txId, ask: r.ask }); return true; }
                const t = Local.slotFill(ans, p.part, localCtx());
                if (t) {
                    const act = { ...p.act, date: t.date || p.act.date, time: t.time || p.act.time, duration: t.dur || p.act.duration }; pending = null; say(text);
                    if (!act.date && act.time > nowHM()) act.date = todayISO;
                    const late = act.date === todayISO && !!act.time && act.time <= nowHM(); if (late) act.time = '';
                    const r = act.date && act.time ? runLocal({ do: 'add', act }, text) : askSlot({ act, part: t.part || p.part, late });
                    appendChatMessage('ai', r.reply, r.badges || [], true, null, { local: true, txId: r.txId, ask: r.ask }); return true;
                }
            }
            if (p.kind === 'quick') {   // câu hỏi kèm lựa chọn: trả lời bằng lời, bằng số thứ tự hoặc "đồng ý"
                const m = f.match(/^(?:cai |cuoc |so |chon |thu )*(nhat|dau tien|dau|mot|hai|ba|tu|bon|\d)(?: (?:nhe|em|di|nha))*$/), i = m ? ORD.findIndex(o => o.includes(m[1])) : -1;
                const o = p.options.find(x => x.re?.test(f)) || (YES.test(f) && p.options.find(x => x.yes)) || p.options[i];
                if (o) { pending = null; say(text); return o.run() || true; }
            }
            pending = null;   // Sếp nói sang chuyện khác
        }
        if (/^(?:hoan tac|quay lai|tra lai nhu cu|huy lenh vua roi)(?: (?:di|em|nhe|giup|lenh vua roi))*$/.test(f)) {
            say(text);
            appendChatMessage('ai', undoLog[0] && undo(undoLog[0].id) ? 'Dạ em đã hoàn tác thao tác vừa rồi.' : 'Dạ không có thao tác nào để hoàn tác ạ.', [], true, null, { local: true });
            return true;
        }
        const a = f.match(/^(?:thu ky oi |em oi |orion oi |orion )?(hom nay|ngay mai|mai)(?: (?:toi|anh|sep|minh))?(?: (?:co|phai lam|can lam))+ (?:gi|nhung gi|viec gi|lich gi|lich hop gi|nhung viec gi)(?: (?:khong|vay|the|nhi|em|a))*$/);
        if (a) { say(text); appendChatMessage('ai', agenda(a[1] === 'hom nay' ? 0 : 1), [], true, null, { local: true }); return true; }
        const pl = ThuKyReport.handleLocal(f) || ThuKyBell.handleLocal(f) || ThuKyRec.handleLocal(f, text) || ThuKyMinutes.handleLocal(f, text) || ThuKyKnow.handleLocal(f, text) || ThuKyScout.handleLocal(f, text) || ThuKyOffice.handleLocal(f, text) || ThuKyNudge.handleLocal(f, text) || ThuKySched.handleLocal(f, text) || ThuKyPlanner.handleLocal(f, text);
        if (pl) return show(pl, text);
        const last = undoLog[0], ch = last && Date.now() - last.at < 600e3 ? last.changes.filter(c => c.k !== 'C') : [], fixing = ch.length === 1 && ch[0].k === 'E' && ch[0].after && events.find(e => e.id === ch[0].id);
        const am = fixing && Local.amend(text, fixing.time, localCtx());
        if (am) {   // chữa giờ của lịch vừa đặt: làm ngay, không cần AI
            lastTouched = [fixing.id]; refs = new Map([['X1', { k: 'E', id: fixing.id }]]);
            const r = apply([{ type: 'update', ref: 'X1', ...(am.date ? { date: am.date } : {}), ...(am.time ? { time: am.time } : {}), ...(am.dur ? { duration: am.dur } : {}) }], text, { chat: true, fill: false });
            say(text); appendChatMessage('ai', r.say || (fixing.allDay ? `Dạ em sửa lại: "${title(fixing)}", ${wholeText(fixing)} ạ.` : '') || `Dạ em sửa lại: "${title(fixing)}" lúc ${fixing.time} ${dayName(fixing.date)} ạ.`, r.badges, true, null, { local: true, txId: r.txId, ask: r.ask, redo: text }); return true;
        }
        const u = Local.understand(text, localCtx()), r = u && runLocal(u, text);
        if (!r) {   // không phải lệnh: hỏi trong phạm vi kho tri thức thì lấy ở đó, khỏi gọi AI
            const nx = !u && ThuKyDocTalk.next(text); if (nx) { say(text); return nx(); }
            const k = !u && ThuKyKnow.answer(text); if (!k) return false;
            if (k.digest) { say(text); return k.digest(); }
            if (k.ask) expect(k.ask); say(text); appendChatMessage('ai', k.reply, [], true, null, { local: true, ask: k.ask, priv: k.priv }); return true;
        }
        say(text); appendChatMessage('ai', r.reply, r.badges || [], true, null, { local: true, txId: r.txId, ask: r.ask, redo: text });
        return true;
    }

    // ---------- Làm ngay trên máy những câu js/local.js hiểu chắc ----------
    const Local = window.ThuKyLocal, DAY = ['Chủ nhật', 'thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy'];
    const people = () => [...new Set([...contacts.map(c => c.name), ...delegations.map(d => d.assignee), ...tasks.map(t => t.promisedTo)].filter(Boolean))];
    const nowHM = () => new Date().toTimeString().slice(0, 5);
    const localCtx = () => ({ today: todayISO, now: nowHM(), people: people() });
    const dayName = d => d === todayISO ? 'hôm nay' : d === addDaysISO(todayISO, 1) ? 'ngày mai' : `${DAY[new Date(d + 'T12:00:00').getDay()]} ${fmtDateVN(d)}`;
    const partDay = (d, p) => !p ? dayName(d) : d === todayISO ? `${p} nay` : d === addDaysISO(todayISO, 1) ? `${p} mai` : `${p} ${dayName(d)}`;
    const up = s => s.charAt(0).toUpperCase() + s.slice(1), title = r => r.isConfidential ? 'một mục Mật' : r.title;
    const plain = b => b.replace(/^[^\p{L}\p{N}"]+/u, '');
    const live = r => r.status !== 'done';
    function targets({ kinds, q, at = {}, vow, who, verb }) {
        const ws = words(q), out = [], low = t => ` ${String(t || '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
        const name = !ws.length && q.trim().includes(' ') ? low(q) : '';   // "họp với Minh": chữ nào cũng là chữ thường gặp ("mình" bỏ dấu), nên so nguyên cụm, có dấu
        kinds.forEach(k => COLL[k].get().forEach(r => {
            if (k === 'E' && isNews(r)) return;
            if (k === 'E' ? ThuKyCore.lastDay(r) < todayISO : k !== 'N' && !live(r)) return;
            if (who && r.assignee !== who || verb && !Local.settles(verb, r.title)) return;
            if (vow && !r.promisedTo) return;
            if (name && !low(r.title).includes(name)) return;
            const h = hay(r); if (!ws.every(w => h.includes(` ${w} `))) return;
            const d = k === 'E' ? r.date : r.dueDate; if (at.date && k !== 'N' && d !== at.date && !(k === 'E' && r.allDay && r.date <= at.date && ThuKyCore.lastDay(r) >= at.date)) return;
            if (at.time && (k === 'E' ? r.time : normalizeTime(r.deadline || '')) !== at.time) return;
            if (at.part && k === 'E' && (r.allDay || !Local.inPart(r.time, at.part))) return;
            out.push({ k, r });
        }));
        if (!ws.length && !name && !(kinds.length === 1 && kinds[0] === 'E' && (at.date || at.time) && out.length === 1) && !(vow && out.length === 1)) return [];
        // Trùng nguyên cụm thì hơn trùng lẻ từng chữ: "đi Hải Phòng" không phải là lịch ở "Phòng họp"
        const flat = t => ` ${fold(t).replace(/[^a-z0-9]+/g, ' ').trim()} `, full = out.filter(x => ws.length && flat(x.r.title).includes(flat(q))); if (full.length) out.splice(0, out.length, ...full);
        // Chuỗi lặp: lấy buổi gần nhất
        return out.filter((x, i) => !(x.k === 'E' && x.r.seriesId && out.some((y, j) => j !== i && y.r.seriesId === x.r.seriesId && y.r.date < x.r.date)));
    }
    /** "họp này", "lịch vừa đặt": đúng một lịch hoặc việc vừa thao tác xong. Nhiều hơn một thì để AI hỏi */
    function touched() {
        const l = [...events.filter(r => ThuKyCore.lastDay(r) >= todayISO).map(r => ({ k: 'E', r })), ...tasks.filter(live).map(r => ({ k: 'T', r }))].filter(x => lastTouched.includes(x.r.id));
        const one = l.filter(x => !(x.r.seriesId && l.some(y => y !== x && y.r.seriesId === x.r.seriesId && y.r.date < x.r.date))); return one.length === 1 ? one : [];
    }
    /** Trường cần đổi, hoặc null nếu chưa đủ rõ */
    function patchFor({ k, r }, u) {
        if (u.type !== 'update') return {};
        if (u.shift) {
            if (u.shift.days) { const d = k === 'E' ? r.date : r.dueDate; return d ? { [k === 'E' ? 'date' : 'dueDate']: addDaysISO(d, u.shift.days) } : null; }
            if (k === 'E' && r.allDay) return null;
            const t = k === 'E' ? r.time : k === 'T' ? normalizeTime(r.deadline || '') : ''; if (!t) return null;
            const m = minOf(t) + u.shift.minutes; if (m < 0 || m >= 1440) return null;
            return { [k === 'E' ? 'time' : 'deadline']: `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` };
        }
        const p = u.patch; let t = p.time;
        if (p.remind || p.travel) return k === 'E' ? { ...p } : k === 'T' && p.remind && !p.travel && r.dueDate ? { remind: p.remind } : null;
        if (p.week) {   // "sang tuần sau": cùng thứ đó của tuần sau. Vốn đã ở tuần sau hoặc xa hơn thì chưa rõ ý, để AI hỏi
            const d = k === 'E' ? r.date : r.dueDate, wd = x => new Date(x + 'T12:00:00').getDay() || 7; if (!d) return null;
            const to = addDaysISO(todayISO, 7 - wd(todayISO) + wd(d)); return d < addDaysISO(todayISO, 8 - wd(todayISO)) ? { [k === 'E' ? 'date' : 'dueDate']: to } : null;
        }
        if (p.to) return k === 'E' && (r.allDay || p.to > p.date) ? { date: p.date, to: p.to, ...(r.allDay ? {} : { allDay: true }) } : null;
        if (k === 'E' && r.allDay && t && (t.startsWith('part:') || ThuKyCore.lastDay(r) > r.date)) return null;
        if (t.startsWith('part:')) { const part = t.slice(5); if (k === 'E') { if (!Local.inPart(r.time, part)) return null; t = ''; } else t = Local.PART[part]; }
        else if (t && !p.saidPart && k === 'E' && r.time >= '18:00' && t < '12:00') t = `${+t.slice(0, 2) + 12}${t.slice(2)}`;
        if (k === 'E') return { ...(p.date ? { date: p.date } : {}), ...(t ? { time: t } : {}) };
        if (k === 'T') return { ...(p.date || (t && !r.dueDate) ? { dueDate: p.date || todayISO } : {}), ...(t ? { deadline: t } : {}) };
        return p.date ? { dueDate: p.date, ...(t ? { content: `Trước ${t}` } : {}) } : null;
    }
    /** Lịch còn thiếu ngày hoặc giờ: hỏi đúng phần thiếu, giữ phần đã có */
    function askSlot({ act, part, late }) {
        if (act.allDay) { pending = { kind: 'slot', at: Date.now(), act, part }; return { reply: `Dạ, ${act.title.charAt(0).toLowerCase() + act.title.slice(1)}, cả ngày. Ngày nào ạ?` }; }
        pending = { kind: 'slot', at: Date.now(), act, part };
        const name = act.title.charAt(0).toLowerCase() + act.title.slice(1), when = act.date ? ' ' + partDay(act.date, part) : act.time ? ` lúc ${act.time}` : '';
        return { reply: late ? `Dạ giờ đó hôm nay qua rồi. Sếp muốn ${name} lúc mấy giờ, ngày nào ạ?` : `Dạ, ${name}${when}. ${act.date ? 'Mấy giờ' : act.time ? 'Ngày nào' : 'Ngày nào, mấy giờ'} ạ?${act.date ? ThuKySched.hint(act.date, part, act.duration) : ''}` };
    }
    /** Những ngày bận trọn này đã có lịch họp nào chưa */
    function inside(a) {
        const l = meetings().filter(e => e.date >= a.date && e.date <= a.to && !(e.date === todayISO && e.time < nowHM())).sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time));
        return l.length ? ` Trong thời gian đó Sếp đang có ${l.length} lịch họp: ${l.slice(0, 3).map(e => `${title(e)} lúc ${e.time} ${dayName(e.date)}`).join('; ')}${l.length > 3 ? '…' : ''}. Cần dời cái nào thì Sếp bảo em ạ.` : '';
    }
    function runLocal(u, text) {
        if (u.do === 'slot') return askSlot(u);
        if (u.do === 'who') {   // "giao Lan…" mà danh bạ có nhiều Lan
            const run = (name, isNew) => () => { const r = runLocal({ do: 'add', act: { ...u.act, assignee: name }, isNew }, text); appendChatMessage('ai', r.reply, r.badges || [], true, null, { local: true, txId: r.txId, ask: r.ask, redo: text }); };
            const ask = { voice: true, say: '', options: [...u.options.map(n => ({ label: n, run: run(n) })), { label: `${u.act.assignee} (người mới)`, run: run(u.act.assignee, true) }] }; expect(ask);
            return { reply: `Dạ, giao cho ai ạ: ${u.options.map((n, i) => `${i + 1}, ${n}`).join('; ')}; hay ${u.options.length + 1}, ${u.act.assignee} là người mới?`, ask };
        }
        if (u.do === 'ask') return answer(u);
        const go = (acts, list) => { refs = new Map(list.map((x, i) => ['X' + (i + 1), { k: x.k, id: x.r.id }])); return apply(acts, text, { chat: true }); };
        const wrap = (r, reply) => r.say ? { reply: r.ask && !r.badges.length ? r.say : (r.ask?.no && reply ? `${reply}\n${r.ask.say}` : r.say), badges: r.badges, txId: r.txId, ask: r.ask } : { reply, badges: r.badges, txId: r.txId };
        if (u.do === 'add') {
            if (u.old) { const l = targets(u.old); if (l.length === 1) return runLocal(u.old, text); }   // lịch đó có rồi: chỉ đổi mức nhắc
            if (u.bare && (u.act.allDay ? events.some(e => fold(e.title) === fold(u.act.title) && e.date <= u.act.to && ThuKyCore.lastDay(e) >= u.act.date) : u.act.type === 'create_event' ? events.some(e => e.date === u.act.date && e.time === u.act.time) : tasks.some(t => live(t) && fold(t.title) === fold(u.act.title)))) return null;   // có thể Sếp đang nói về lịch đã có: để AI xem
            const a = u.act, r = go([a], []), due = d => d ? `${dayName(d)}${a.deadline ? ' ' + a.deadline : ''}` : '';
            const loop = ThuKyPlanner.RULES[a.repeat] ? `, lặp ${ThuKyPlanner.RULES[a.repeat]}` : '';
            const own = Rem().say(a, Date.now(), a.type === 'create_task' ? ThuKyCore.timeInText(a.deadline) : a.time), tell = own ? ' ' + own : '';
            if (a.allDay) return wrap(r, `Dạ, em đặt "${a.title}" cả ngày${a.to > a.date ? ` từ ${dayName(a.date)} đến hết ${dayName(a.to)}` : ` ${dayName(a.date)}`}${loop} ạ.${tell}${inside(a)}`);
            if (a.type === 'create_event') return wrap(r, `Dạ, em đặt "${a.title}" lúc ${a.time} ${dayName(a.date)}${a.duration !== 60 ? `, ${durationLabel(a.duration)}` : ''}${a.location && !fold(a.title).endsWith(fold(a.location)) ? `, ở ${a.location}` : ''}${loop} ạ.${tell}`);
            if (a.type === 'create_note') return wrap(r, 'Dạ, em ghi vào Sổ tay rồi ạ.');
            if (a.type === 'create_delegation') { const d = delegations[0]; return wrap(r, `Dạ, em giao ${a.assignee}: ${a.title}, hạn ${dayName(d.dueDate)}${a.dueDate ? '' : ' (em tạm đặt, Sếp đổi thì bảo em)'} ạ.${u.isNew ? ` ${a.assignee} chưa có trong danh bạ nên em thêm mới.` : ''}`); }
            if (a.promisedTo) return wrap(r, a.dueDate ? `Dạ, em ghi lời hứa với ${a.promisedTo}: ${a.title}, hạn ${due(a.dueDate)} ạ.` : `Dạ, em ghi lời hứa với ${a.promisedTo}: ${a.title}. Sếp cho em ngày để em nhắc ạ.`);
            if (loop) return wrap(r, `Dạ, em ghi việc "${a.title}"${loop}, lần đầu ${due(a.dueDate)} ạ.${tell}`);
            return wrap(r, `Dạ, em ghi việc "${a.title}"${a.dueDate ? `, hạn ${due(a.dueDate)}` : ', chưa có hạn'} ạ.${tell}`);
        }
        if (u.do === 'all') {
            const list = tasks.filter(t => live(t) && t.dueDate === u.date).map(r => ({ k: 'T', r }));
            if (!list.length) return { reply: `Dạ, ${dayName(u.date)} không có việc nào đến hạn ạ.` };
            const r = go(list.map((x, i) => ({ type: u.type, ref: 'X' + (i + 1), ...(u.to ? { dueDate: u.to } : {}) })), list);
            return wrap(r, u.to ? `Dạ, em dời ${list.length} việc sang ${dayName(u.to)} ạ.` : `Dạ, em đánh dấu xong ${list.length} việc ạ.`);
        }
        const list = u.last ? touched() : targets(u); if (!list.length || list.length > 5) return null;
        const patches = list.map(x => patchFor(x, u)); if (patches.some(p => !p || (u.type === 'update' && !Object.keys(p).length))) return null;
        if (new Set(list.map(x => x.k)).size > 1) return null;   // vừa có lịch vừa có việc trùng tên: để AI hỏi
        const act = (x, i) => ({ type: u.type, ref: 'X1', ...patches[i] });
        if (list.length > 1) {
            const { k } = list[0], pickOne = rec => { pending = null; const i = list.findIndex(x => x.r.id === rec.id); lastTouched = [rec.id]; const r = go([act(list[i], i)], [list[i]]), w = wrap(r, `Dạ xong ạ. ${r.badges.map(plain).join('. ')}`); appendChatMessage('ai', w.reply, w.badges || [], true, null, { txId: w.txId, ask: w.ask, local: true }); };
            pending = { kind: 'choice', at: Date.now(), options: list.map(x => x.r), pickOne, k };
            return { reply: `Có ${list.length} mục khớp: ${list.map((x, i) => `${i + 1}, ${describe(k, x.r)}`).join('; ')}. Sếp chọn mục số mấy ạ?`, ask: { voice: true, say: '', options: [...list.map((x, i) => ({ label: `${i + 1}. ${describe(k, x.r)}`, run: () => pickOne(x.r) })), { label: 'Thôi', run: cancel }] } };
        }
        lastTouched = [list[0].r.id];   // đã tìm ra đúng một mục, không cần hỏi lại
        const r = go([act(list[0], 0)], list);
        if (u.patch?.remind || u.patch?.travel) { const x = list[0].r; if (r.txId) return wrap(r, `Dạ được ạ, "${title(x)}" ${list[0].k === 'E' ? when('E', x) : when('T', x)}. ${Rem().say(x, Date.now(), list[0].k === 'E' ? x.time : ThuKyCore.timeInText(x.deadline))}`); }
        return wrap(r, `Dạ xong ạ. ${r.badges.filter(b => !/^⚠/.test(b)).map(plain).join('. ')}.`);
    }
    const NOTE_CAL = { toString: () => settings.readMainCal ? ' (tính cả lịch Google của Sếp)' : ' (chỉ tính lịch trong Thư Ký)' };
    function dayText(date, part) {
        const news = newsOn(date).filter(e => Local.inPart(e.time, part)), ev = meetings().filter(e => e.date === date && Local.inPart(e.time, part)).sort((a, b) => a.time.localeCompare(b.time)), due = part ? [] : tasks.filter(t => live(t) && t.dueDate === date), del = part ? [] : delegations.filter(d => live(d) && d.dueDate === date);
        const name = up(partDay(date, part)), all = ThuKyDayCal.line(date), look = lookOn(date).filter(e => Local.inPart(e.time, part)).slice(0, 5);
        if (!ev.length && !due.length && !del.length && !news.length && !all && !look.length) return `${name} chưa có lịch hay việc nào ạ${NOTE_CAL}.`;
        return `${name}${ev.length ? `, ${ev.length} lịch` : ', không có lịch họp'}${due.length ? `, ${due.length} việc đến hạn` : ''}${NOTE_CAL}:\n${[...(all ? [`- Cả ngày: ${all}`] : []), ...ev.map(e => `- ${e.time} ${title(e)}`), ...news.map(e => `- Tin: ${e.time} ${title(e)}`), ...due.map(t => `- Việc: ${title(t)}`), ...del.map(d => `- ${d.assignee}: ${title(d)}`), ...(look.length ? ['- Lịch người khác:', ...look.map(lookLine)] : [])].join('\n')}`;
    }
    function freeText(date, part) {
        const opt = part === 'tối' || part === 'đêm' ? { from: '18:00', to: '22:00' } : part === 'sáng' ? { from: '08:00', to: '12:00' } : part === 'chiều' ? { from: '13:00', to: '18:00' } : part === 'trưa' ? { from: '11:30', to: '13:30', lunch: ['00:00', '00:00'] } : {};
        const add = (t, m) => { const x = minOf(t) + m; return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
        const s = ThuKyPlanner.freeSlots(meetings(), date, { ...opt, now: date === todayISO ? nowHM() : '' });
        const all = ThuKyDayCal.on(date).filter(x => !x.look), away = all.length ? `, nhưng cả ngày có ${ThuKyDayCal.lineOf(all, date, { max: 2 })}` : '';
        return `${up(partDay(date, part))} ${s.length ? `Sếp rảnh ${s.map(x => `${x.time} đến ${add(x.time, x.minutes)}`).join(', ')}${away}` : 'không còn khoảng trống nào từ 30 phút'}`;
    }
    function answer(u) {
        const today = todayISO, now = nowHM();
        if (u.q === 'clock') return { reply: `Bây giờ là ${now} ạ.` };
        if (u.q === 'date') { const d = new Date(u.date + 'T12:00:00'); return { reply: `${u.date === today ? 'Hôm nay' : 'Ngày mai'} là ${DAY[d.getDay()]}, ngày ${d.getDate()} tháng ${d.getMonth() + 1} năm ${d.getFullYear()} ạ.` }; }
        if (u.q === 'day') return { reply: !u.part && u.date <= addDaysISO(today, 1) && u.date >= today ? agenda(u.date === today ? 0 : 1) : dayText(u.date, u.part) };
        if (u.q === 'week') {
            const wd = new Date(today + 'T12:00:00').getDay() || 7, from = u.next ? addDaysISO(today, 8 - wd) : today, to = addDaysISO(today, u.next ? 14 - wd : 7 - wd), l = meetings().filter(e => e.date >= from && e.date <= to).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
            const name = u.next ? 'Tuần sau' : 'Từ giờ đến Chủ nhật', all = ThuKyDayCal.on(from, to).slice(0, 8).map(x => `- Cả ngày ${dayName(x.date > from ? x.date : from)}: ${ThuKyDayCal.label(x, x.date > from ? x.date : from)}`).join('\n'); if (!l.length && all) return { reply: `${name} không có lịch họp${NOTE_CAL}:\n${all}` }; if (!l.length) return { reply: `${name} chưa có lịch nào ạ${NOTE_CAL}.` };
            return { reply: `${name} có ${l.length} lịch${NOTE_CAL}:\n${all ? all + '\n' : ''}${l.slice(0, 12).map(e => `- ${up(dayName(e.date))} ${e.time}: ${title(e)}`).join('\n')}${l.length > 12 ? `\n- và ${l.length - 12} lịch nữa` : ''}` };
        }
        if (u.q === 'free') {
            if (u.time) { const hit = overlap({ id: '', date: u.date || today, time: u.time, duration: 60 }), d = u.date || today, all = ThuKyDayCal.on(d).filter(x => !x.look && !x.fest); if (!hit.length && all.length) return { reply: `Dạ ${u.time} ${dayName(d)} Sếp không có lịch họp, nhưng cả ngày có ${ThuKyDayCal.lineOf(all, d, { max: 2 })} ạ${NOTE_CAL}.` }; return { reply: hit.length ? `Dạ ${u.busy ? 'có' : 'không'}, ${u.time} ${dayName(d)} Sếp có "${title(hit[0])}" lúc ${hit[0].time}. ${freeText(d, '')}${NOTE_CAL}.` : `Dạ ${u.busy ? 'không, ' : ''}${u.time} ${dayName(d)} Sếp rảnh ạ${NOTE_CAL}.` }; }
            return { reply: (u.date ? freeText(u.date, u.part) : `${freeText(today, '')}. ${freeText(addDaysISO(today, 1), '')}`) + NOTE_CAL + '.' };
        }
        const late = tasks.filter(t => live(t) && t.dueDate && t.dueDate < today).sort((a, b) => a.dueDate.localeCompare(b.dueDate)), slow = delegations.filter(d => live(d) && d.dueDate < today).sort((a, b) => a.dueDate.localeCompare(b.dueDate)), ago = r => `trễ ${Math.abs(getDaysDiff(r.dueDate))} ngày`;
        if (u.q === 'overdue') { const n = late.length + slow.length; return { reply: n ? `Có ${n} việc quá hạn:\n${[...late.map(t => `- ${title(t)}, ${ago(t)}`), ...slow.map(d => `- ${d.assignee}: ${title(d)}, ${ago(d)}`)].slice(0, 12).join('\n')}${n > 12 ? `\n- và ${n - 12} việc nữa` : ''}` : 'Dạ không có việc nào quá hạn ạ.' }; }
        if (u.q === 'late') { const who = [...new Set(slow.map(d => d.assignee))]; return { reply: who.length ? `${who.length} người đang trễ:\n${who.map(n => { const l = slow.filter(d => d.assignee === n); return `- ${n}: ${l.length} việc, lâu nhất là ${title(l[0])}, ${ago(l[0])}`; }).join('\n')}` : 'Dạ không ai đang trễ việc Sếp giao ạ.', ask: null }; }
        if (u.q === 'count') { const o = tasks.filter(live), d = delegations.filter(live), n = o.filter(t => t.dueDate === today).length; return { reply: `Sếp còn ${o.length} việc của mình${n ? `, ${n} việc đến hạn hôm nay` : ''}${late.length ? `, ${late.length} việc quá hạn` : ''}; và ${d.length} việc đang chờ người khác ạ.` }; }
        if (u.q === 'next') { const e = meetings().filter(x => x.date > today || (x.date === today && x.time > now)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0]; return { reply: e ? `Cuộc tiếp theo là ${title(e)}, ${e.time} ${dayName(e.date)}${e.location && !e.isConfidential ? `, ở ${e.location}` : ''} ạ.` : `Dạ chưa có cuộc nào sắp tới ạ${NOTE_CAL}.` }; }
        if (u.q === 'phone') { const c = contacts.find(x => x.name.toLowerCase() === u.who.toLowerCase()), n = String(c?.phone || '').trim(); return { reply: n ? `Số của ${u.who} là ${n} ạ.` : `Em chưa có số của ${u.who} ạ. Sếp thêm trong mục Giao, phần Danh bạ giúp em.` }; }
        if (u.q === 'find') {
            const ws = fold(u.what).split(/[^a-z0-9]+/).filter(w => w && !/^(?:ve|cua|cac|nhung|voi|trong)$/.test(w)); if (!ws.length) return null;
            const l = notes.filter(n => { const h = ` ${fold(`${n.title} ${n.tags || ''} ${n.isConfidential ? '' : n.content}`).replace(/[^a-z0-9]+/g, ' ')} `; return ws.every(w => h.includes(` ${w} `)); }).sort((a, b) => ws.filter(w => fold(b.title).includes(w)).length - ws.filter(w => fold(a.title).includes(w)).length);
            if (!l.length) return null;
            return { reply: `Có ${l.length} ghi chú khớp:\n${l.slice(0, 3).map(n => `- **${n.title}**${n.isConfidential ? ' (Mật)' : `: ${String(n.content || '').replace(/[*#\s]+/g, ' ').trim().slice(0, 140)}`}`).join('\n')}`, ask: l.length ? { voice: true, say: '', options: l.slice(0, 3).map(n => ({ label: `Mở "${n.title}"`, run: () => { ThuKyVoice.end(); switchWorkspaceTab('notes'); openNoteEditorById(n.id); } })) } : null };
        }
        return null;
    }
    /** Chữ do bộ nghe chép: sửa cho đúng tên và câu lệnh. Trả về {text, ask} */
    function hearFix(text) {
        const ctx = localCtx(), PH = new Set(Local.phrases(ctx.people).map(x => fold(x.p)));
        if (pending && Date.now() - pending.at < 180e3) {   // đang trả lời một câu hỏi thì để nguyên
            const f = fold(text).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
            if (pending.kind !== 'quick' || YES.test(f) || NO.test(f) || /^(?:cai |cuoc |so |chon |thu )*(?:nhat|dau tien|dau|mot|hai|ba|tu|bon|\d)$/.test(f) || pending.options.some(o => o.re?.test(f))) return { text, ask: false };
        }
        return Local.fixHeard(text, { people: ctx.people, known: t => { const f = fold(Local.trim(t)).replace(/[^a-z0-9 ]+/g, ' ').trim(); return PH.has(f) || ThuKyOffice.knows(f, t) || ThuKyScout.knows(t) || ThuKyRec.knows(t) || ThuKyMinutes.knows(t) || ThuKyNudge.knows(t) || ThuKySched.knows(t) || ThuKyKnow.knows(t) || !!Local.understand(t, ctx); } });
    }
    function askHeard(was, fixed) {
        const ask = { voice: true, say: `Em nghe là "${fixed}", đúng không ạ?`, no: () => appendChatMessage('ai', 'Dạ, Sếp nói lại giúp em.', [], true, null, { local: true }), options: [
            { label: `Đúng, "${fixed}"`, yes: true, run: () => handleChatSubmit(null, { text: fixed }) }, { label: `Không, câu gốc là "${was}"`, run: () => handleChatSubmit(null, { text: was }) }] };
        say(was); expect(ask); appendChatMessage('ai', ask.say, [], true, null, { local: true, ask });
    }
    function say(text) { appendChatMessage('user', text); }
    /** Chờ câu trả lời bằng lời cho một câu hỏi có sẵn lựa chọn */
    function expect(ask) { if (ask?.options?.some(o => o.re || o.yes) || ask?.options?.length > 1) pending = { kind: 'quick', at: Date.now(), options: ask.options, no: ask.no }; }

    /** AI nói "đã đặt, đã ghi…" cho một câu lệnh mà app không có gì thay đổi → không được nói như vậy */
    /** Lời AI nói phải khớp với điều vừa ghi: giờ, ngày, người nhận, xóa hay xong. Khớp thì trả '', lệch thì trả câu đúng sự thật */
    const V = '(?<!\\p{L})(?:đã|vừa)(?: \\p{L}+){0,2} ', END = '(?!\\p{L})', re = s => new RegExp(s, 'iu');
    const CLAIM_T = re(V + '(?:đặt|chốt|lên lịch|dời|đổi|chuyển|sửa|thêm)' + END), CLAIM_DEL = re(V + '(?:xóa|xoá|hủy|huỷ)' + END), CLAIM_DONE = re('đánh dấu(?: \\p{L}+){0,4} (?:xong|hoàn thành|hoàn tất)' + END);
    const CLAIM_REC = re(V + '(?:ghi(?! (?:nhận|nhớ))|thêm|tạo|lưu(?! ý)|giao|đặt|chốt|lên lịch|dời|chuyển)(?: \\p{L}+){0,6} (?:việc|lịch|hẹn|hạn|nhắc|ghi chú|sổ tay|lời hứa|danh sách)' + END);
    function truth(reply, done, text = '') {
        const R = Local.clocks(reply), ctx = localCtx(), at = t => minOf(t) % 720, tx = done.txId && undoLog[0]?.id === done.txId ? undoLog[0] : null;
        if (tx) {
            const ch = tx.changes.filter(c => c.k !== 'C'), fixed = `Dạ, em nói lại cho đúng: ${done.badges.map(plain).join('. ')}. Chưa đúng ý thì Sếp nói lại giúp em ạ.`;
            if (CLAIM_DEL.test(reply) && !ch.some(c => !c.after) || CLAIM_DONE.test(reply) && !ch.some(c => c.after?.status === 'done')) return fixed;
            const recs = ch.filter(c => c.after && 'ETD'.includes(c.k) && !(c.before && c.before.status !== c.after.status)); if (!recs.length || recs.length !== ch.length) return '';
            const timeOf = c => c.k === 'E' ? c.after.time : ThuKyCore.timeInText(c.k === 'T' ? c.after.deadline : c.after.note), dayOf = c => c.k === 'E' ? c.after.date : c.after.dueDate;
            if (R.length && !recs.some(c => timeOf(c) && R.includes(at(timeOf(c))))) return fixed;
            const says = recs.map(c => Local.saysDay(reply, dayOf(c), ctx)); if (says.includes(false) && !says.includes(true)) return fixed;
            const given = recs.filter(c => c.k === 'D'), said = ` ${fold(reply).replace(/[^a-z0-9]+/g, ' ')} `, has = n => said.includes(` ${fold(n).replace(/[^a-z0-9]+/g, ' ').trim()} `);
            if (given.length === recs.length && people().some(n => has(n) && !fold(given.map(c => `${c.after.assignee} ${c.after.title} ${c.after.note}`).join(' ')).includes(fold(n))) && !given.some(c => has(c.after.assignee))) return fixed;
            return '';
        }
        if (done.badges.length) return '';
        const real = R.length && (events.some(e => e.time && R.includes(at(e.time))) || tasks.some(t => { const x = ThuKyCore.timeInText(t.deadline); return x && R.includes(at(x)); }));
        if (R.length && !real && CLAIM_T.test(reply)) {
            const t = R[0]; return `Dạ, em nói lại cho đúng: em chưa ghi gì từ câu này, và trong lịch chưa có mục nào lúc ${Math.floor(t / 60) || 12}:${String(t % 60).padStart(2, '0')} ạ. Sếp nói lại giúp em tên, ngày và giờ nhé.`;
        }
        // Nói đã ghi mà không ghi gì, cũng không nhắc tới mục nào đang có. Sếp đang hỏi thì thôi, đó là câu trả lời
        // Vừa ghi xong mà Sếp chỉ đáp ngắn ("cảm ơn em") thì AI đang nhắc lại việc vừa ghi
        const justDid = undoLog[0] && Date.now() - undoLog[0].at < 6e5 && String(text).trim().split(/\s+/).length <= 6;
        if (!real && !justDid && CLAIM_REC.test(reply) && !Local.asking(text)) {
            const f = ` ${fold(reply).replace(/[^a-z0-9]+/g, ' ')} `, known = r => { const w = words(r.title); return w.length && w.filter(x => f.includes(` ${x} `)).length * 2 >= w.length; };
            if (![...events, ...tasks, ...delegations, ...notes].some(known)) return 'Dạ, em nói lại cho đúng: em chưa ghi gì từ câu này ạ. Sếp muốn em ghi việc hay đặt lịch thì nói lại tên và ngày giúp em nhé.';
        }
        return '';
    }
    const CLAIM = /(?<!\p{L})(?:đã|vừa)(?: \p{L}+){0,2} (?:đặt|thêm|tạo|lên lịch|ghi|lưu|giao|dời|đổi|chuyển|xóa|xoá|hủy|huỷ|đánh dấu|cập nhật|sửa|chốt)(?!\p{L})/iu, ORDER = /^(?:đặt|sửa|chốt|thêm|tạo|lên|xếp|ghi|lưu|giao|nhờ|nhắc|dời|đổi|chuyển|hoãn|lùi|đẩy|xóa|xoá|hủy|huỷ|bỏ|đánh dấu)(?!\p{L})/iu;
    const emptyClaim = (reply, text) => CLAIM.test(reply) && ORDER.test(Local.trim(text));
    window.ThuKyCommands = { truth, emptyClaim, buildContext, apply, transact, edit, tool, TOOLS, toolText, undo, renderAll, handleLocal, replayLocal, agenda, score, expect, hearFix, askHeard, understand: t => Local.understand(t, localCtx()), get pending() { return pending; }, get last() { return undoLog[0] && Date.now() - undoLog[0].at < 6e5 ? undoLog[0].changes.filter(c => 'TDE'.includes(c.k) && c.after).map(c => ({ k: c.k, id: c.id })) : []; } };
})();
