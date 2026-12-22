/*!
 * Thư Ký — Ra lệnh bằng lời (v4.0): sửa, dời, hoàn thành, mở lại, xóa.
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
    const when = (k, r) => k === 'E' ? `${r.time} ${fmtDateVN(r.date)}` : (r.dueDate ? `hạn ${fmtDateVN(r.dueDate)}${r.deadline ? ' ' + r.deadline : ''}` : 'chưa có hạn');
    const describe = (k, r) => `"${r.title}"${k === 'D' ? ` (@${r.assignee})` : ''}${k === 'N' ? '' : ', ' + when(k, r)}`;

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
            if (k === 'E') lines.E.push(`${ref} ${r.date} ${r.time} (${r.duration || 60}p) ${title}${r.repeat || r.repeatShown ? ' (lặp lại)' : ''}${hit}${last}`);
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
        const nT = pick('T', t => t.status !== 'done', 22), nD = pick('D', d => d.status !== 'done', 20), nE = pick('E', e => e.date >= todayISO, 16);
        pick('N', () => false, 5);
        return `Việc cá nhân (${nT} việc đang mở, liệt kê việc gấp và việc khớp câu nói): ${lines.T.join('; ') || 'Không có'}
Việc đã giao (${nD} đang chờ): ${lines.D.join('; ') || 'Không có'}
Lịch họp (${nE} sắp tới, chỉ tính lịch trong Thư Ký): ${lines.E.join('; ') || 'Trống'}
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
        if (op.type === 'delete') return null;
        if (op.type === 'complete') return t.k === 'T' || t.k === 'D' ? null : `${describe(t.k, r)} là ${COLL[t.k].label}, không có trạng thái hoàn thành`;
        if (op.type === 'reopen') return t.k === 'T' || t.k === 'D' ? null : `không mở lại được ${COLL[t.k].label}`;
        const p = {};
        if (a.title) p.title = String(a.title).trim();
        const rawDate = a.dueDate || a.date;
        if (rawDate) { const d = normalizeISODate(rawDate); if (!d) return `em chưa rõ ngày mới của ${describe(t.k, r)}`; if (t.k !== 'N') p[t.k === 'E' ? 'date' : 'dueDate'] = d; }
        const rawTime = a.time || (t.k === 'T' ? a.deadline : '');
        if (rawTime) {
            const tm = normalizeTime(rawTime);
            if (t.k === 'E') { if (!tm) return `em chưa rõ giờ mới của ${describe(t.k, r)}`; p.time = tm; }
            else if (t.k === 'T') p.deadline = tm || String(rawTime);
        }
        if (t.k === 'E') { if (a.duration > 0) p.duration = Math.max(15, a.duration); if (a.location) p.location = a.location; }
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
        if (op.type === 'delete') { list.splice(list.indexOf(r), 1); return `🗑 Đã xóa ${COLL[k].label} "${r.title}"`; }
        if (op.type === 'complete') { r.status = 'done'; r.completedAt = new Date().toISOString(); const n = k === 'T' && ThuKyPlanner.onTaskDone(r); return `✅ Đã xong: "${r.title}"${k === 'D' ? ` (@${r.assignee})` : ''}${n ? `, kỳ sau ${fmtDateVN(n.dueDate)}` : ''}`; }
        if (op.type === 'reopen') { r.status = k === 'D' ? 'waiting' : 'todo'; r.completedAt = ''; if (k === 'T') ThuKyPlanner.onTaskReopen(r); return `↺ Đã mở lại: "${r.title}"`; }
        const old = clone(r), p = { ...op.patch }, rule = p.repeat; delete p.repeat;
        if (k === 'T' && p.dueDate && r.dueDate && p.dueDate > r.dueDate) r.rescheduleCount = (r.rescheduleCount || 0) + 1;
        if (p.assignee || p.promisedTo) ensureContactExists(p.assignee || p.promisedTo);
        Object.assign(r, p);
        if (k === 'N') r.updatedAt = nowLabel();
        const parts = [];
        if (rule === 'none') { const gone = k === 'E' ? ThuKyPlanner.stopSeries(r) : 0; delete r.repeat; parts.push(`đã dừng lặp${gone ? `, bỏ ${gone} buổi sau` : ''}`); }
        else if (rule) { if (k === 'E') ThuKyPlanner.stopSeries(r); r.repeat = rule; delete r.repeatDay; delete r.seriesId; parts.push(`lặp ${ThuKyPlanner.RULES[rule]}`); }
        if (p.date || p.time || p.dueDate || p.deadline) parts.push(`${when(k, old)} → ${when(k, r)}`);
        Object.keys(p).filter(f => FIELD[f]).forEach(f => parts.push(f === 'content' ? 'đã viết thêm vào cuối' : (f === 'title' ? `tên mới "${r.title}"` : `${FIELD[f]}: ${f === 'priority' ? { high: 'cao', medium: 'vừa', low: 'thấp' }[r[f]] : r[f]}`)));
        return `${icon} "${old.title}": ${parts.join('; ')}`;
    }
    /** Hai mục giống nhau theo lời nói → phải hỏi. */
    function rivals(target, text) {
        const s = score(target.rec, text);
        if (s <= 0 || lastTouched.includes(target.id)) return [];
        const open = r => target.k === 'E' ? r.date >= todayISO : r.status !== 'done';
        const live = target.k !== 'N' && open(target.rec);
        return COLL[target.k].get().filter(r => r.id !== target.id && (!live || open(r)) && score(r, text) >= s).slice(0, 4);
    }
    /** Trả về {badges, txId, say, ask}. say: câu phải nói thay cho lời AI (khi có việc chưa làm được). */
    function apply(actions, text, { allowEdits = true, before: first = null } = {}) {
        const before = snapshot(), badges = first ? first() : [], problems = [], held = [];
        let choice = null;
        actions = Array.isArray(actions) ? actions.filter(Boolean) : [];
        const ready = [];
        actions.filter(a => EDIT.has(a.type)).forEach(a => {
            if (!allowEdits) { problems.push('Lệnh sửa hoặc xóa lấy từ ảnh thì em không tự làm, Sếp nói trực tiếp giúp em'); return; }
            const ref = refs.get(String(a.ref || '').toUpperCase().trim()), rec = ref && COLL[ref.k].get().find(r => r.id === ref.id);
            if (!rec) { problems.push('Em chưa rõ Sếp muốn nói mục nào'); return; }
            const op = { type: a.type, act: a, target: { k: ref.k, id: rec.id, rec } };
            const bad = validate(op);
            if (bad) { problems.push(bad.charAt(0).toUpperCase() + bad.slice(1)); return; }
            const others = rivals(op.target, text);
            if (others.length && !choice) { choice = { op, options: [rec, ...others] }; return; }
            ready.push(op);
        });
        const many = ready.length >= 3;
        ready.forEach(op => { if (op.type === 'delete' || many) held.push(op); else badges.push(run(op)); });
        badges.push(...applyAIActions(actions.filter(a => !EDIT.has(a.type))));
        const txId = finish(before, badges);
        problems.forEach(p => badges.push('❓ ' + p + '.'));
        let ask = null;
        if (choice) ask = askChoice(choice); else if (held.length) ask = askConfirm(held);
        const say = [badges.length && (ask || problems.length) ? badges.map(b => b.replace(/^\S+\s/, '')).join('. ') + '.' : '', ask ? ask.say : ''].filter(Boolean).join('\n');
        return { badges, txId, say: ask || problems.length ? say : '', ask };
    }
    /** Cho js/planner.js: chạy fn (tự sửa dữ liệu, trả về các dòng kết quả) như một thao tác có Hoàn tác. */
    function transact(fn) { const before = snapshot(), badges = fn(); return { badges, txId: finish(before, badges) }; }
    function finish(before, badges) {
        ThuKyPlanner.extendSeries();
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
        pending = { kind: 'confirm', at: Date.now(), ops };
        return { voice: true, say: `Em xác nhận lại: ${list.join('; ')}. Sếp đồng ý không ạ?`, options: [{ label: 'Đồng ý', run: () => commitHeld(ops) }, { label: 'Thôi, giữ nguyên', run: cancel }] };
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
    function agenda(offset) {
        const day = addDaysISO(todayISO, offset), name = offset ? 'Ngày mai' : 'Hôm nay';
        const ev = events.filter(e => e.date === day).sort((a, b) => a.time.localeCompare(b.time));
        const due = tasks.filter(t => t.status !== 'done' && t.dueDate === day), late = offset ? [] : tasks.filter(t => t.status !== 'done' && t.dueDate && t.dueDate < todayISO);
        const del = delegations.filter(d => d.status !== 'done' && (d.dueDate === day || (!offset && d.dueDate < todayISO)));
        const out = [];
        if (ev.length) out.push(`**${ev.length} lịch họp**`, ...ev.map(e => `- ${e.time} ${e.title}`));
        if (late.length) out.push(`**${late.length} việc quá hạn**`, ...late.slice(0, 5).map(t => `- ${t.title}`));
        if (due.length) out.push(`**${due.length} việc đến hạn**`, ...due.map(t => `- ${t.title}`));
        if (del.length) out.push(`**${del.length} việc cần đôn đốc**`, ...del.slice(0, 5).map(d => `- ${d.assignee}: ${d.title}`));
        return out.length ? `${name}, tính theo dữ liệu trong Thư Ký:\n${out.join('\n')}` : `${name} trong Thư Ký chưa có lịch hay việc nào đến hạn ạ.`;
    }
    /** true = đã xử lý xong trên máy */
    function handleLocal(text) {
        const f = fold(text).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
        if (pending && Date.now() - pending.at < 180e3) {
            const p = pending;
            if (NO.test(f)) { say(text); cancel(); return true; }
            if (p.kind === 'confirm' && YES.test(f)) { say(text); commitHeld(p.ops); return true; }
            if (p.kind === 'choice') {
                const m = f.match(/^(?:cai |muc |so |chon |lay |thu |cuoc |viec |lich )*(nhat|dau tien|dau|mot|hai|nhi|ba|tu|bon|nam|\d)(?: (?:nhe|em|di|nha))*$/);
                let i = m ? ORD.findIndex(o => o.includes(m[1])) : -1;
                if (i < 0) { const s = p.options.map(r => words(text + ' ').filter(w => ` ${fold(describe(p.k, r)).replace(/[^a-z0-9]+/g, ' ')} `.includes(` ${w} `)).length), max = Math.max(...s); if (max > 0 && s.filter(x => x === max).length === 1) i = s.indexOf(max); }
                if (p.options[i]) { say(text); p.pickOne(p.options[i]); return true; }
            }
            if (p.kind === 'quick') {   // câu hỏi kèm lựa chọn: trả lời bằng lời, bằng số thứ tự hoặc "đồng ý"
                const m = f.match(/^(?:cai |cuoc |so |chon |thu )*(nhat|dau tien|dau|mot|hai|ba|tu|bon|\d)(?: (?:nhe|em|di|nha))*$/), i = m ? ORD.findIndex(o => o.includes(m[1])) : -1;
                const o = p.options.find(x => x.re?.test(f)) || (YES.test(f) && p.options.find(x => x.yes)) || p.options[i];
                if (o) { pending = null; say(text); o.run(); return true; }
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
        const pl = ThuKyOffice.handleLocal(f, text) || ThuKyPlanner.handleLocal(f, text);
        if (pl?.opened) return true;
        if (pl) { if (pl.ask) expect(pl.ask); say(text); appendChatMessage('ai', pl.reply, [], true, null, { local: true, ask: pl.ask }); return true; }
        return false;
    }
    function say(text) { appendChatMessage('user', text); }
    /** Chờ câu trả lời bằng lời cho một câu hỏi có sẵn lựa chọn */
    function expect(ask) { if (ask?.options?.some(o => o.re || o.yes) || ask?.options?.length > 1) pending = { kind: 'quick', at: Date.now(), options: ask.options }; }

    window.ThuKyCommands = { buildContext, apply, transact, undo, handleLocal, agenda, score, expect, get pending() { return pending; } };
})();
