/*!
 * Thư Ký — Kế hoạch & thói quen (v5.0)
 *  Thẻ Hôm nay, Kế hoạch sáng, Khép ngày, cảnh báo quá tải, gợi ý giờ trống, Xả việc, Biên bản đọc bằng giọng, Đôn đốc theo người, việc và lịch lặp lại.
 *  Phần tính toán (calc) chạy trên máy, không gọi AI và kiểm thử được bằng Node.
 */
(function (root) {
    'use strict';
    const pad2 = n => String(n).padStart(2, '0');
    const iso = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
    const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
    const mins = t => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + m; };
    const hhmm = m => `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
    const RULES = { daily: 'hằng ngày', weekdays: 'thứ 2–6', weekly: 'hằng tuần', biweekly: '2 tuần một lần', monthly: 'hằng tháng' };

    // ---------- Tính toán thuần ----------
    /** Lần kế tiếp sau ngày s. anchor: ngày gốc trong tháng, để 31/1 → 28/2 → 31/3. */
    function nextDate(s, rule, anchor) {
        if (rule === 'daily') return addDays(s, 1);
        if (rule === 'weekly') return addDays(s, 7);
        if (rule === 'biweekly') return addDays(s, 14);
        if (rule === 'weekdays') { let n = addDays(s, 1); while ([0, 6].includes(parse(n).getDay())) n = addDays(n, 1); return n; }
        if (rule === 'monthly') { const d = parse(s), day = anchor || d.getDate(), last = new Date(d.getFullYear(), d.getMonth() + 2, 0).getDate(); return iso(new Date(d.getFullYear(), d.getMonth() + 1, Math.min(day, last))); }
        return '';
    }
    /** Khoảng trống trong giờ làm, bỏ giờ trưa. */
    function freeSlots(events, date, { from = '08:00', to = '17:30', lunch = ['12:00', '13:00'], min = 30, now = '' } = {}) {
        const busy = events.filter(e => e.date === date && e.time).map(e => [mins(e.time), mins(e.time) + (e.duration || 60)]);
        busy.push(lunch.map(mins)); busy.sort((a, b) => a[0] - b[0]);
        let cur = Math.max(mins(from), now ? Math.ceil(mins(now) / 15) * 15 : 0); const end = mins(to), out = [];
        busy.forEach(([a, b]) => { if (a - cur >= min) out.push([cur, Math.min(a, end)]); cur = Math.max(cur, b); });
        if (end - cur >= min) out.push([cur, end]);
        return out.filter(([a, b]) => b - a >= min).map(([a, b]) => ({ time: hhmm(a), minutes: b - a }));
    }
    /** Tổng phút họp (không cộng trùng) và phút việc ước tính. */
    function dayLoad(events, tasks, date) {
        const own = events.filter(e => e.date === date && e.time && e.work), iv = events.filter(e => e.date === date && e.time && !e.work).map(e => [mins(e.time), mins(e.time) + (e.duration || 60)]).sort((a, b) => a[0] - b[0]);   // ô làm việc tính vào phần việc
        let meet = 0, end = -1; iv.forEach(([a, b]) => { if (b > end) { meet += b - Math.max(a, end); end = b; } });
        const due = tasks.filter(t => t.status !== 'done' && t.dueDate === date), work = due.filter(t => !events.some(e => e.work === t.id)).reduce((s, t) => s + (t.minutes || 30), own.reduce((s, e) => s + (e.duration || 60), 0));
        return { meet, work, due, over: meet + work > 480 || meet > 300 };
    }
    /** Xếp từng việc vào khoảng trống; chỉ là đề xuất. */
    function suggest(tasks, events, date, opt) {
        const slots = freeSlots(events, date, opt).map(s => ({ at: mins(s.time), left: s.minutes })), out = [];
        tasks.forEach(t => { const need = t.minutes || 30, s = slots.find(x => x.left >= need); if (s) { out.push({ task: t, time: hhmm(s.at), minutes: need }); s.at += need; s.left -= need; } });
        return out;
    }
    const calc = { RULES, nextDate, freeSlots, dayLoad, suggest, addDays };
    if (typeof module !== 'undefined' && module.exports) { module.exports = calc; return; }

    // ---------- Từ đây dùng dữ liệu và giao diện của app ----------
    const Core = root.ThuKyCore, fold = Core.fold, esc = t => escapeHTML(t);
    const open = t => t.status !== 'done', rank = { high: 0, medium: 1, low: 2 };
    const byUrgency = (a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999') || rank[a.priority] - rank[b.priority];
    const nowHM = () => { const d = new Date(); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
    const hours = m => { const h = Math.floor(m / 60), r = m % 60; return [h ? h + ' tiếng' : '', r ? r + ' phút' : ''].filter(Boolean).join(' ') || '0 phút'; };
    const plan = () => (settings.dayPlan && settings.dayPlan.date === todayISO ? settings.dayPlan : null);
    const topTasks = () => (plan()?.top || []).map(id => tasks.find(t => t.id === id)).filter(Boolean);
    /** Chạy một nhóm thay đổi, ghi lại để hoàn tác, trả lời trong chat. */
    function change(fn, message) { const r = ThuKyCommands.transact(fn); appendChatMessage('ai', message, r.badges, true, null, { txId: r.txId, local: true }); renderCard(); return r; }

    // ---------- Lặp lại ----------
    /** Mã của kỳ sau tính từ mã gốc và ngày: hai máy cùng sinh thì ra một mục, không bị đôi */
    const nextId = (base, day, list, kind) => { const id = `${base.replace(/_r\d{8}$/, '')}_r${day.replace(/-/g, '')}`; return list.some(x => x.id === id) ? uid(kind) : id; };
    function onTaskDone(t) {
        root.ThuKySched.free(t.id);   // các ô làm việc còn lại của việc này hết cần
        if (!t.repeat || !t.dueDate || (t.nextId && tasks.some(x => x.id === t.nextId))) return null;
        const anchor = t.repeatDay || +t.dueDate.slice(8);
        let due = nextDate(t.dueDate, t.repeat, anchor), guard = 0;
        while (due && due <= todayISO && guard++ < 800) due = nextDate(due, t.repeat, anchor);   // bỏ qua các kỳ đã lỡ
        if (!due) return null;
        const n = { ...JSON.parse(JSON.stringify(t)), id: nextId(t.id, due, tasks, 't'), status: 'todo', dueDate: due, repeatDay: anchor, rescheduleCount: 0, completedAt: '', createdAt: new Date().toISOString(), subtasks: (t.subtasks || []).map(s => ({ ...s, done: false })) };
        ['gcal', 'gcalPending', 'gcalError', 'nextId', 'modifiedAt', 'sourceId', 'snooze', 'quiet'].forEach(k => delete n[k]);
        t.nextId = n.id; tasks.unshift(n);
        return n;
    }
    function onTaskReopen(t) {   // mở lại thì gỡ kỳ kế tiếp vừa sinh, nếu chưa ai động vào
        const n = t.nextId && tasks.find(x => x.id === t.nextId);
        if (n && n.status === 'todo' && !n.gcalTouched && n.title === t.title) tasks.splice(tasks.indexOf(n), 1);
        delete t.nextId;
    }
    /** Lịch lặp: luôn có sẵn các buổi trong 5 tuần tới. Buổi cuối cùng giữ quy tắc lặp. */
    function extendSeries() {
        const horizon = addDays(todayISO, 35); let added = 0;
        events.filter(e => e.repeat).forEach(e => {
            let cur = e, g = 0;
            while (cur.repeat && g++ < 60) {
                const d = nextDate(cur.date, cur.repeat, cur.repeatDay || +cur.date.slice(8));
                if (!d || d > horizon) break;
                const n = { ...cur, id: nextId(cur.seriesId || cur.id, d, events, 'e'), date: d, ...(cur.allDay ? { to: addDays(d, Math.round((parse(Core.lastDay(cur)) - parse(cur.date)) / 864e5)) } : {}), seriesId: cur.seriesId || cur.id, repeatDay: cur.repeatDay || +cur.date.slice(8) };
                ['gcal', 'gcalPending', 'gcalError', 'modifiedAt', 'createdAt'].forEach(k => delete n[k]);
                cur.seriesId = n.seriesId; cur.repeatShown = cur.repeat; n.repeatShown = cur.repeat; delete cur.repeat;
                const had = events.find(x => x.seriesId === n.seriesId && x.date === d);   // buổi đó có sẵn (máy kia sinh trước): giao quy tắc cho nó, đừng để chuỗi đứt
                if (!had) { events.push(n); added++; } else if (!had.repeat) { had.repeat = n.repeat; had.repeatDay = n.repeatDay; }
                cur = had || n;
            }
        });
        return added;
    }
    /** Buổi giữ quy tắc lặp sắp bị dời hoặc xóa: giao quy tắc cho buổi kế, để chuỗi không bị kéo theo hoặc đứt */
    function handOver(cur) {
        if (!cur.repeat) return null; const day = cur.repeatDay || +cur.date.slice(8), nd = nextDate(cur.date, cur.repeat, day); if (!nd) return null;
        const k = { ...cur, id: nextId(cur.seriesId || cur.id, nd, events, 'e'), date: nd, ...(cur.allDay ? { to: addDays(nd, Math.round((parse(Core.lastDay(cur)) - parse(cur.date)) / 864e5)) } : {}), seriesId: cur.seriesId || cur.id, repeatDay: day };
        ['gcal', 'gcalPending', 'gcalError', 'modifiedAt', 'createdAt'].forEach(x => delete k[x]);
        cur.seriesId = k.seriesId; cur.repeatShown = k.repeatShown = cur.repeat; delete cur.repeat; events.push(k); return k;
    }
    const inSeries = ev => !!ev && (!!ev.repeat || !!ev.seriesId && events.some(e => e.seriesId === ev.seriesId && e.date > ev.date));
    /** Xóa một buổi của lịch lặp: hỏi xóa buổi này hay cả các buổi sau. false = lịch thường */
    function dropSeries(id) {
        const ev = events.find(e => e.id === id); if (!inSeries(ev)) return false;
        const go = all => { closeSheet(); const r = ThuKyCommands.transact(() => cut(id, all)); showToast(r.badges[0].replace(/^\S+ /, ''), 'info', { label: 'Hoàn tác', fn: () => ThuKyCommands.undo(r.txId) }); };
        const box = sheet('Xóa lịch lặp lại'); row(box, ev.title, `${fmtDateVN(ev.date)}${ev.time ? ' ' + ev.time : ''}`);
        acts(box, btn('Chỉ xóa buổi này', () => go(false), 'p'), btn('Xóa cả các buổi sau', () => go(true)), btn('Thôi', closeSheet)); return true;
    }
    /** all: bỏ luôn các buổi sau. Trả về dòng kết quả */
    function cut(id, all) {
        const ev = events.find(e => e.id === id); if (!ev) return ['Lịch này không còn nữa']; const more = inSeries(ev); let n = 0;
        if (all) n = stopSeries(ev); else handOver(ev); events.splice(events.indexOf(ev), 1); sortEvents();
        return [`🗑 Đã xóa lịch "${ev.title}"${all ? n ? ` và ${n} buổi sau` : '' : more ? ` ${fmtDateVN(ev.date)}, các buổi sau vẫn giữ` : ''}`];
    }
    function stopSeries(ev) {   // giữ buổi này, bỏ các buổi sau
        const id = ev.seriesId || ev.id, gone = events.filter(e => e.seriesId === id && e.date > ev.date);
        gone.forEach(e => events.splice(events.indexOf(e), 1));
        events.filter(e => e.seriesId === id || e.id === id).forEach(e => { delete e.repeat; delete e.repeatShown; });
        return gone.length;
    }

    // ---------- Khung nội dung trượt lên ----------
    let sheetClose = null;
    function sheet(title, body = '') {
        closeSheet();
        if (!document.getElementById('pl-style')) {
            const s = document.createElement('style'); s.id = 'pl-style';
            s.textContent = `#pl-sheet{position:fixed;inset:0;z-index:55;background:rgba(3,18,33,.6);display:flex;align-items:flex-end;justify-content:center}
#pl-sheet .box{background:#fff;color:#1e293b;width:100%;max-width:620px;max-height:92dvh;border-radius:22px 22px 0 0;display:flex;flex-direction:column;padding-bottom:env(safe-area-inset-bottom)}
.dark #pl-sheet .box,.dark #pl-today{background:#0f172a;color:#e2e8f0}#pl-sheet header{display:flex;justify-content:space-between;align-items:center;padding:16px 18px 8px;font-weight:800;font-size:17px}#pl-sheet .x{border:0;background:transparent;font-size:26px;line-height:1;padding:4px 10px;color:inherit}
#pl-sheet .in{overflow-y:auto;padding:4px 18px 18px;font-size:15px;line-height:1.5}.pl-row{display:flex;gap:10px;align-items:center;padding:10px 0;border-top:1px solid rgba(100,116,139,.25)}.pl-row .g{flex:1;min-width:0;overflow-wrap:anywhere}.pl-row small{display:block;color:#64748b;font-size:12.5px}.dark .pl-row small{color:#94a3b8}
.pl-b{border:1px solid rgba(100,116,139,.4);background:transparent;color:inherit;border-radius:11px;padding:10px 13px;font-weight:700;font-size:14px;min-height:42px}.pl-b.p{background:#0B4A7A;color:#fff;border-color:#0B4A7A}.pl-b.on{background:#DBEEFE;color:#0B4A7A;border-color:#1F86DB}.pl-acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.pl-warn{background:#fef3c7;color:#78350f;border-radius:12px;padding:10px 12px;margin:8px 0;font-weight:600;font-size:14px}.pl-h{font-weight:800;margin:14px 0 2px;font-size:14px}#pl-sheet textarea,#pl-sheet input:not([type=checkbox]),#pl-sheet select{width:100%;border:1px solid rgba(100,116,139,.45);border-radius:11px;padding:10px;font-size:16px;background:transparent;color:inherit}#pl-sheet input[type=checkbox]{width:22px;height:22px;accent-color:#0B4A7A;flex:none}
#pl-today{background:#fff;border-bottom:1px solid rgba(100,116,139,.2);padding:10px 14px;font-size:13.5px;line-height:1.45}#pl-today summary{font-weight:800;list-style:none;cursor:pointer;display:flex;justify-content:space-between;gap:8px}#pl-today .pl-row{padding:7px 0}#pl-today .pl-b{padding:6px 10px;font-size:12.5px;min-height:36px}#pl-today .bd{max-height:38dvh;overflow-y:auto}.pl-live{min-height:56px;color:#64748b;font-style:italic}`;
            document.head.appendChild(s);
        }
        const el = document.createElement('div'); el.id = 'pl-sheet'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', title);
        el.innerHTML = `<div class="box"><header><span>${esc(title)}</span><button type="button" class="x" aria-label="Đóng">×</button></header><div class="in">${body}</div></div>`;
        el.querySelector('.x').onclick = closeSheet; document.body.appendChild(el);
        return el.querySelector('.in');
    }
    function closeSheet() { const f = sheetClose; sheetClose = null; f?.(); document.getElementById('pl-sheet')?.remove(); }
    const btn = (label, fn, cls = '') => { const b = document.createElement('button'); b.type = 'button'; b.className = 'pl-b ' + cls; b.textContent = label; b.onclick = fn; return b; };
    const acts = (box, ...bs) => { const d = document.createElement('div'); d.className = 'pl-acts'; d.append(...bs); box.appendChild(d); return d; };
    const head = (box, t) => { const d = document.createElement('div'); d.className = 'pl-h'; d.textContent = t; box.appendChild(d); };
    const row = (box, text, sub, ...bs) => { const d = document.createElement('div'); d.className = 'pl-row'; d.innerHTML = `<div class="g">${esc(text)}${sub ? `<small>${esc(sub)}</small>` : ''}</div>`; d.append(...bs); box.appendChild(d); return d; };

    // ---------- Thẻ Hôm nay ----------
    const promise = t => t.promisedTo ? `Hứa với ${t.promisedTo} · ` : '';
    function renderCard() {
        const chat = document.getElementById('chat-messages'); if (!chat) return;
        let el = document.getElementById('pl-today');
        if (!el) { sheetStyle(); el = document.createElement('details'); el.id = 'pl-today'; el.open = settings.todayOpen !== false; el.addEventListener('toggle', () => { if (el.dataset.auto) { delete el.dataset.auto; return; } if (settings.todayOpen !== el.open) { settings.todayOpen = el.open; persistLocal(); } }); chat.before(el); }
        const news = events.filter(e => e.date === todayISO && isNews(e) && !Core.isLook(e) && mins(e.time) + 60 > mins(nowHM())).sort((a, b) => a.time.localeCompare(b.time));
        const ev = meetings().filter(e => e.date === todayISO).sort((a, b) => a.time.localeCompare(b.time)), late = tasks.filter(t => open(t) && t.dueDate && t.dueDate < todayISO).sort(byUrgency), due = tasks.filter(t => open(t) && t.dueDate === todayISO), chase = delegations.filter(d => open(d) && d.dueDate <= todayISO), load = dayLoad(meetings(), tasks, todayISO), now = nowHM();
        el.innerHTML = `<summary><span style="white-space:nowrap">Hôm nay</span><span style="font-weight:600;color:#64748b">${ev.length} họp · ${due.length} đến hạn${late.length ? ` · <b style="color:#be123c">${late.length} quá hạn</b>` : ''}${chase.length ? ` · ${chase.length} đôn đốc` : ''}</span></summary>`;
        const bd = document.createElement('div'); bd.className = 'bd'; el.appendChild(bd);
        if (load.over) bd.insertAdjacentHTML('beforeend', `<div class="pl-warn">Hôm nay ${hours(load.meet)} họp và khoảng ${hours(load.work)} việc. Nên dời bớt.</div>`);
        const top = topTasks(); if (top.length) row(bd, '⭐ ' + top.map(t => (open(t) ? '' : '✓ ') + t.title).join('  ·  '), 'Việc chính hôm nay');
        const whole = ThuKyDayCal.line(todayISO); if (whole) row(bd, '📅 ' + whole, 'Cả ngày hôm nay', btn('Xem', () => switchWorkspaceTab('schedule')));
        const next = ev.find(e => mins(e.time) + (e.duration || 60) > mins(now));
        if (next) row(bd, `${next.time} ${next.title}`, next.location || 'Lịch họp kế tiếp', btn('Chuẩn bị', () => ThuKyOffice.prep(next)));
        if (news.length) row(bd, `📰 ${news[0].time} ${news[0].isConfidential ? 'một mục Mật' : news[0].title}`, `Tin cần theo dõi${news.length > 1 ? `, còn ${news.length - 1} tin nữa hôm nay` : ''}`, btn('Xem', () => switchWorkspaceTab('schedule')));
        root.ThuKyBell?.card(bd); root.ThuKyScout?.card(bd);
        late.slice(0, 3).forEach(t => row(bd, t.title, `${promise(t)}Quá hạn ${Math.abs(getDaysDiff(t.dueDate))} ngày`, btn('Xong', () => done(t)), btn('Dời mai', () => move([t], addDays(todayISO, 1)))));
        due.slice(0, 3).forEach(t => row(bd, t.title, promise(t) + 'Hạn hôm nay' + (t.deadline ? ' ' + t.deadline : ''), btn('Xong', () => done(t)), btn('Dời mai', () => move([t], addDays(todayISO, 1)))));
        [...new Set(chase.map(d => d.assignee))].slice(0, 3).forEach(n => row(bd, `${n}: ${chase.filter(d => d.assignee === n).length} việc cần đôn đốc`, '', btn('Nhắn nhắc', () => chaseSheet(n))));
        const held = root.ThuKyOutbox?.list() || [];
        const fresh = held.length && !held[0].tries;
        if (held.length) row(bd, fresh ? `🎙 ${held.length} câu nhắn qua Siri` : `⏳ ${held.length} câu chưa gửi được cho AI`, held[0].old ? `"${held[0].text}" đã lâu, Sếp còn cần không?` : fresh ? 'Em đang làm' : 'Có mạng là em làm tiếp', btn('Làm ngay', () => ThuKyOutbox.retry()), ...(held[0].old ? [btn('Bỏ', () => ThuKyOutbox.remove(held[0].id))] : []));
        root.ThuKyInbox?.card(bd);
        if (root.ThuKySync?.twins) row(bd, 'Google đang có hai lịch Thư Ký nên bị nhắc đôi', `Em xóa ${ThuKySync.twins} mục trùng ở lịch cũ. Lịch đang dùng giữ nguyên`, btn('Dọn luôn', () => { ThuKySync.tidyTwins(); renderCard(); }), btn('Để sau', () => { settings.twinsAsk = Date.now() + 7 * 864e5; saveAllData(); renderCard(); }));
        if (root.ThuKySync?.askMain) row(bd, 'Cho em đọc lịch Google của Sếp?', 'Để em báo trùng giờ và nhắc chuẩn bị họp. Em chỉ xem, không sửa', btn('Cho phép', () => { ThuKySync.toggleMain(true); renderCard(); }), btn('Để sau', () => { settings.mainAsk = Date.now() + 7 * 864e5; saveAllData(); renderCard(); }));
        if (root.ThuKyTwin?.ask) row(bd, 'Đồng bộ điện thoại với máy tính?', 'Ghi ở máy này thì máy kia cũng có. Cần cập nhật mã một lần, khoảng 2 phút trên máy tính', btn('Làm luôn', () => ThuKyTwin.open()), btn('Để sau', () => { settings.twinAsk = Date.now() + 7 * 864e5; saveAllData(); renderCard(); }));
        const bk = root.ThuKyVault?.needBackup(), later = btn('Tuần sau', () => { settings.backupSnooze = Date.now() + 7 * 864e5; saveAllData(); renderCard(); });
        if (bk === 'off') row(bd, 'Chưa bật sao lưu', 'Mất máy là mất hết dữ liệu, không lấy lại được', btn('Bật', openBackup), later);
        if (bk === 'old') row(bd, 'Bản sao lưu đã cũ', ThuKyVault.lastAt ? `Lần gần nhất cách đây ${Math.floor((Date.now() - ThuKyVault.lastAt) / 864e5)} ngày` : 'Chưa có bản nào trên Drive', btn('Sao lưu', () => ThuKyVault.backupNow()), later);
        const evening = new Date().getHours() >= 16;
        acts(bd, evening ? btn('🌙 Khép ngày', evening_, 'p') : btn(plan() ? '☀️ Xem lại kế hoạch' : '☀️ Lên kế hoạch', morning, plan() ? '' : 'p'));
    }
    function openBackup() { openSettingsModal(); setTimeout(() => document.getElementById('set-vault-pass')?.closest('div')?.scrollIntoView({ block: 'center' }), 250); }
    /** Nhường chỗ cho khung chat; không đổi lựa chọn mở/đóng của người dùng */
    function collapse() { const el = document.getElementById('pl-today'); if (el?.open) { el.dataset.auto = 1; el.open = false; } }
    const sheetStyle = () => { sheet(''); closeSheet(); };
    function related(ev) { return [...notes.filter(n => !n.isConfidential), ...delegations.filter(open)].map(r => ({ r, s: ThuKyCommands.score(r, ev.title) })).filter(x => x.s >= 1).sort((a, b) => b.s - a.s).slice(0, 4).map(x => x.r); }
    const done = t => change(() => { t.status = 'done'; t.completedAt = new Date().toISOString(); const n = onTaskDone(t); return [`✅ Đã xong: "${t.title}"${n ? `, kỳ sau ${fmtDateVN(n.dueDate)}` : ''}`]; }, 'Dạ xong ạ.');
    const move = (list, date) => change(() => list.map(t => { const o = t.dueDate; if (date > o) t.rescheduleCount = (t.rescheduleCount || 0) + 1; t.dueDate = date; return `✅ "${t.title}": hạn ${fmtDateVN(o)} → ${fmtDateVN(date)}`; }), 'Dạ em đã dời ạ.');

    // ---------- Kế hoạch sáng: chọn tối đa 3 việc chính, xem giờ trống ----------
    function morning() {
        const box = sheet('Kế hoạch hôm nay'), load = dayLoad(meetings(), tasks, todayISO), ev = meetings().filter(e => e.date === todayISO).sort((a, b) => a.time.localeCompare(b.time));
        if (load.over) box.insertAdjacentHTML('beforeend', `<div class="pl-warn">${hours(load.meet)} họp, khoảng ${hours(load.work)} việc: hơi quá sức. Dời bớt việc ít gấp nhé.</div>`);
        const whole = ThuKyDayCal.line(todayISO, { show: true });
        head(box, 'Lịch họp trong Thư Ký'); if (whole) row(box, '📅 ' + whole, 'Cả ngày'); ev.length ? ev.forEach(e => row(box, `${e.time} ${e.title}`, `${e.duration || 60} phút`)) : row(box, 'Chưa có lịch họp nào');
        head(box, 'Chọn tối đa 3 việc chính');
        const list = tasks.filter(open).sort(byUrgency).slice(0, 12), pick = new Set(plan()?.top || []);
        list.forEach(t => { const c = document.createElement('input'); c.type = 'checkbox'; c.checked = pick.has(t.id); c.setAttribute('aria-label', t.title); c.onchange = () => { if (c.checked && pick.size >= 3) { c.checked = false; return showToast('Ba việc chính là đủ cho một ngày ạ.', 'info'); } c.checked ? pick.add(t.id) : pick.delete(t.id); }; const r = row(box, t.title, t.dueDate ? (t.dueDate < todayISO ? 'Quá hạn ' + fmtDateVN(t.dueDate) : 'Hạn ' + fmtDateVN(t.dueDate)) : 'Chưa có hạn'); r.prepend(c); });
        if (!list.length) row(box, 'Không còn việc nào đang mở');
        acts(box, btn('Chốt kế hoạch', () => { settings.dayPlan = { date: todayISO, top: [...pick] }; saveAllData(); closeSheet(); renderCard(); slots([...pick].map(id => tasks.find(t => t.id === id)).filter(t => t && open(t))); }, 'p'), btn('Để sau', closeSheet));
    }
    function slots(list) {
        const s = suggest(list, meetings(), todayISO, { now: nowHM() });
        if (!s.length) return showToast(list.length ? 'Hôm nay không còn khoảng trống đủ dài trong giờ làm.' : 'Đã chốt kế hoạch.', 'info');
        const box = sheet('Gợi ý giờ làm'); box.insertAdjacentHTML('beforeend', '<p>Em tính mỗi việc 30 phút, quanh lịch họp. Bỏ chọn cái Sếp không muốn.</p>');
        const on = new Set(s); s.forEach(x => { const c = document.createElement('input'); c.type = 'checkbox'; c.checked = true; c.setAttribute('aria-label', x.task.title); c.onchange = () => c.checked ? on.add(x) : on.delete(x); row(box, x.task.title, `${x.time}, ${x.minutes} phút`).prepend(c); });
        acts(box, btn('Đặt vào lịch', () => { closeSheet(); if (on.size) change(() => [...on].map(x => { events.push({ id: uid('e'), title: 'Làm: ' + x.task.title, date: todayISO, time: x.time, duration: x.minutes, location: '', isConfidential: !!x.task.isConfidential, work: x.task.id }); return `📅 ${x.time} Làm: "${x.task.title}"`; }), 'Dạ em đã giữ chỗ trong lịch.'); }, 'p'), btn('Không cần', closeSheet));
    }

    // ---------- Khép ngày ----------
    function evening_() {
        const box = sheet('Khép ngày'), today = tasks.filter(t => t.completedAt && iso(new Date(t.completedAt)) === todayISO && !open(t)), left = tasks.filter(t => open(t) && t.dueDate && t.dueDate <= todayISO).sort(byUrgency), top = topTasks(), tm = addDays(todayISO, 1);
        box.insertAdjacentHTML('beforeend', `<p><b>Hôm nay xong ${today.length} việc</b>${top.length ? `, việc chính đạt ${top.filter(t => !open(t)).length}/${top.length}` : ''}.</p>`);
        today.slice(0, 6).forEach(t => row(box, '✓ ' + t.title));
        if (left.length) { head(box, `Còn dở ${left.length} việc`); left.slice(0, 10).forEach(t => { const r = row(box, t.title, (t.rescheduleCount || 0) >= 3 ? `Đã dời ${t.rescheduleCount} lần, nên giao lại hoặc bỏ` : '', btn('Xong', () => { done(t); r.remove(); }), btn('Dời mai', () => { move([t], tm); r.remove(); })); }); acts(box, btn('Dời hết sang mai', () => { closeSheet(); move(left.filter(open), tm); }, 'p')); }
        const said = tasks.filter(t => open(t) && t.promisedTo && t.dueDate > todayISO && t.dueDate <= addDays(todayISO, 2)).sort(byUrgency);
        head(box, 'Lời Sếp đã hứa'); said.forEach(t => row(box, t.title, `${promise(t)}hạn ${fmtDateVN(t.dueDate)}`));
        row(box, 'Hôm nay Sếp có hứa thêm gì với ai không?', '', btn('🎙 Nói cho em ghi', ramble));
        const ev = meetings().filter(e => e.date === tm).sort((a, b) => a.time.localeCompare(b.time)), l = dayLoad(meetings(), tasks, tm);
        head(box, 'Ngày mai'); if (l.over) box.insertAdjacentHTML('beforeend', `<div class="pl-warn">Mai đã ${hours(l.meet)} họp và khoảng ${hours(l.work)} việc.</div>`);
        const whole = ThuKyDayCal.line(tm, { show: true }); if (whole) row(box, '📅 ' + whole, 'Cả ngày');
        ev.length ? ev.forEach(e => row(box, `${e.time} ${e.title}`)) : row(box, 'Chưa có lịch họp trong Thư Ký');
        acts(box, btn('Xong ngày hôm nay', () => { settings.lastShutdown = todayISO; saveAllData(); closeSheet(); showToast('Sếp nghỉ ngơi nhé. Mọi việc em đã giữ.', 'success'); }));
    }

    // ---------- Đôn đốc theo người ----------
    function people() { return [...new Set([...delegations.map(d => d.assignee), ...contacts.map(c => c.name)])].filter(Boolean); }
    function findPerson(text) { const f = ` ${fold(text).replace(/[^a-z0-9]+/g, ' ')} `; return people().filter(n => f.includes(` ${fold(n).replace(/[^a-z0-9]+/g, ' ').trim()} `)).sort((a, b) => b.length - a.length)[0]; }
    const owes = name => delegations.filter(d => open(d) && d.assignee.toLowerCase() === name.toLowerCase()).sort(byUrgency);
    function owesText(name) { const l = owes(name); return l.length ? `${name} còn ${l.length} việc:\n${l.map(d => { const n = getDaysDiff(d.dueDate); return `- ${d.title}, ${n < 0 ? `quá hạn ${-n} ngày` : n === 0 ? 'hạn hôm nay' : 'hạn ' + fmtDateVN(d.dueDate)}`; }).join('\n')}` : `${name} không còn việc nào đang chờ trong Thư Ký ạ.`; }
    function chaseText(list, you, me, tone) {
        const one = list.length === 1, items = one ? `việc "${list[0].title}" (hạn ${fmtDateVN(list[0].dueDate)})` : `mấy việc sau:\n${list.map((d, i) => `${i + 1}. ${d.title} (hạn ${fmtDateVN(d.dueDate)})`).join('\n')}`, Me = me.charAt(0).toUpperCase() + me.slice(1), You = you.charAt(0).toUpperCase() + you.slice(1);
        if (tone === 'urgent') return `${You} ơi, ${me} cần gấp ${items}\n${You} báo ${me} giờ xong trong hôm nay nhé, vướng ở đâu thì gọi ${me} ngay.`;
        if (tone === 'clear') return `Chào ${you}, ${me} xin cập nhật tiến độ ${items}\n${You} cho ${me} biết đã xong đến đâu và ngày hoàn thành nhé.`;
        return `Chào ${you}, ${me} hỏi thăm ${items}\nKhi nào tiện ${you} nhắn ${me} tình hình nhé. Có gì khó cứ nói, ${me} hỗ trợ. ${Me} cảm ơn!`;
    }
    function chaseSheet(name) {
        const list = owes(name), box = sheet(`Nhắc ${name}`); if (!list.length) { row(box, `${name} không còn việc nào đang chờ`); return; }
        const c = contacts.find(x => x.name.toLowerCase() === name.toLowerCase()) || {}; let tone = 'soft';
        const on = new Set(list.filter(d => d.dueDate <= addDays(todayISO, 1)).map(d => d.id)); if (!on.size) list.forEach(d => on.add(d.id));
        list.forEach(d => { const k = document.createElement('input'); k.type = 'checkbox'; k.checked = on.has(d.id); k.setAttribute('aria-label', d.title); k.onchange = () => { k.checked ? on.add(d.id) : on.delete(d.id); fill(); }; row(box, d.title, `Hạn ${fmtDateVN(d.dueDate)}, đã nhắc ${d.remindCount || 0} lần`).prepend(k); });
        box.insertAdjacentHTML('beforeend', `<div style="display:flex;gap:8px;margin:12px 0"><label style="flex:1;font-size:13px">Gọi người nhận là<input id="pl-you" value="${esc(c.callAs || name)}"></label><label style="flex:1;font-size:13px">Xưng là<input id="pl-me" value="${esc(c.callMe || 'mình')}"></label></div>`);
        const ta = document.createElement('textarea'); ta.rows = 7; ta.setAttribute('aria-label', 'Tin nhắn');
        const fill = () => { ta.value = on.size ? chaseText(list.filter(d => on.has(d.id)), box.querySelector('#pl-you').value.trim() || name, box.querySelector('#pl-me').value.trim() || 'mình', tone) : ''; };
        const tb = [['soft', 'Nhẹ nhàng'], ['clear', 'Rõ ràng'], ['urgent', 'Gấp']].map(([k, l]) => btn(l, e => { tone = k; tb.forEach(b => b.classList.remove('on')); e.currentTarget.classList.add('on'); fill(); }, k === tone ? 'on' : ''));
        acts(box, ...tb).style.marginBottom = '10px'; box.appendChild(ta); box.querySelectorAll('#pl-you,#pl-me').forEach(i => { i.oninput = fill; }); fill();
        const after = acts(box, btn('Sao chép và mở Zalo', async () => {
            if (!ta.value.trim()) return showToast('Chọn ít nhất một việc.', 'info');
            if (c.id) { c.callAs = box.querySelector('#pl-you').value.trim(); c.callMe = box.querySelector('#pl-me').value.trim(); saveAllData(); }
            const phone = String(c.phone || '').replace(/\D/g, '');
            const w = window.open(phone ? 'https://zalo.me/' + phone : 'https://zalo.me/', '_blank', 'noopener');
            try { await navigator.clipboard.writeText(ta.value); showToast('Đã sao chép. Dán vào Zalo rồi gửi.', 'success'); } catch (e) { ta.select(); showToast('Chưa sao chép được, Sếp giữ vào ô tin để sao chép.', 'error'); }
            if (!after.querySelector('.sent')) after.append(btn('Đã gửi rồi', () => { closeSheet(); change(() => list.filter(d => on.has(d.id)).map(d => { d.remindCount = (d.remindCount || 0) + 1; d.lastRemindedAt = nowLabel(); return `🤝 Đã nhắc ${name} lần ${d.remindCount}: "${d.title}"`; }), 'Dạ em đã ghi nhận.'); }, 'sent'));
        }, 'p'));
        if (!c.phone) box.insertAdjacentHTML('beforeend', '<p style="font-size:12.5px;color:#64748b;margin-top:8px">Thêm số điện thoại vào hồ sơ người này để mở đúng cuộc chat Zalo.</p>');
    }

    // ---------- Nghe liên tục (xả việc, biên bản) ----------
    /** Nghe nhiều lượt nối nhau tới khi stop(). onPiece nhận từng đoạn đã nói xong. */
    function longListen({ silenceMs, onLive, onPiece, onState }) {
        let on = true, cur = null, quiet = 0;
        const go = () => { if (!on) return; onState('on'); cur = ThuKyVoice.listen({ flow: true, silenceMs, noSpeechMs: 25000, onText: onLive, done: ({ text, reason }) => { cur = null; if (text) { quiet = 0; onPiece(text); } if (!on) return; if (reason === 'ok' || (reason === 'silent' && ++quiet < 3)) return setTimeout(go, 200); onState('off', reason); } }); };
        go();
        return { stop() { on = false; const c = cur; if (c) c.stop(); onState('off'); }, kill() { on = false; cur?.cancel(); }, resume() { if (!cur) { on = true; quiet = 0; go(); } } };
    }
    const DONE_RE = /^(?:xong|hết|xong rồi|hết rồi|thế thôi|vậy thôi|lưu lại|thôi)(?: (?:nhé|em|đi|rồi|ạ))*[.!]?$/iu;

    // ---------- Xả việc: nói một mạch, danh sách hiện dần, sửa bằng lời ----------
    const ITEM_SCHEMA = { type: 'ARRAY', items: { type: 'OBJECT', properties: { type: { type: 'STRING', enum: ['task', 'event', 'delegation', 'note'] }, title: { type: 'STRING' }, date: { type: 'STRING' }, time: { type: 'STRING' }, assignee: { type: 'STRING' }, promisedTo: { type: 'STRING' }, priority: { type: 'STRING' }, repeat: { type: 'STRING', enum: ['none', ...Object.keys(RULES)] } }, required: ['type', 'title'] } };
    function itemsToActions(list, sourceId) { return list.map(x => x.type === 'event' ? { type: 'create_event', title: x.title, date: x.date, time: x.time, repeat: x.repeat, location: ' ' } : x.type === 'delegation' && x.assignee ? { type: 'create_delegation', title: x.title, assignee: x.assignee, dueDate: x.date, priority: x.priority } : x.type === 'note' ? { type: 'create_note', title: x.title } : { type: 'create_task', title: x.title, dueDate: x.date, deadline: x.time, priority: x.priority, repeat: x.repeat, promisedTo: x.promisedTo, isConfidential: x.secret }).map(a => ({ ...a, sourceId })); }
    function drawItems(host, list, redraw) {
        host.innerHTML = ''; const icon = { task: '✅', event: '📅', delegation: '🤝', note: '📝' };
        list.forEach((x, i) => {
            const r = row(host, `${x.secret ? '🔒' : icon[x.type]} ${x.title}`, [x.assignee && '@' + x.assignee, x.promisedTo && '🤝 hứa với ' + x.promisedTo, x.repeat && x.repeat !== 'none' && '🔁 ' + RULES[x.repeat]].filter(Boolean).join(' '), btn('Bỏ', () => { list.splice(i, 1); redraw(); }));
            if (x.type === 'note') return;
            const w = document.createElement('div'); w.style.cssText = 'display:flex;gap:6px;margin-top:6px';
            const d = document.createElement('input'); d.type = 'date'; d.value = Core.validISODate(x.date) ? x.date : ''; d.setAttribute('aria-label', 'Ngày'); d.onchange = () => { x.date = d.value; redraw(); }; w.appendChild(d);
            if (x.type === 'event') { const t = document.createElement('input'); t.type = 'time'; t.value = Core.parseTime(x.time); t.setAttribute('aria-label', 'Giờ'); t.onchange = () => { x.time = t.value; redraw(); }; w.appendChild(t); if (!d.value || !t.value) w.style.outline = '2px solid #f59e0b'; }
            r.querySelector('.g').appendChild(w);
        });
    }
    function save(list, text, message) {
        const bad = list.filter(x => x.type === 'event' && !(Core.validISODate(x.date) && Core.parseTime(x.time)));
        if (bad.length) { showToast(`"${bad[0].title}" chưa có ngày giờ, Sếp điền ô viền vàng giúp em.`, 'error'); return false; }
        const r = ThuKyCommands.apply(itemsToActions(list), text);
        closeSheet(); appendChatMessage('ai', message(list.length), r.badges, true, null, { txId: r.txId, local: true }); renderCard(); return true;
    }
    function ramble(old) {
        ThuKyVoice.end();
        const box = sheet('Xả việc'), list = Array.isArray(old) ? old : []; box.insertAdjacentHTML('beforeend', '<p>Sếp cứ nói một mạch mọi thứ trong đầu. Nói "bỏ cái đó", "à không, thứ sáu" để sửa. Nói "xong rồi" để dừng.</p><div class="pl-live" aria-live="polite"></div><div class="pl-list"></div>');
        const live = box.querySelector('.pl-live'), host = box.querySelector('.pl-list'), draw = () => { drawItems(host, list, draw); saveB.disabled = saving || !list.length; saveB.textContent = list.length ? `Lưu ${list.length} mục` : 'Chưa có mục nào'; };
        const queue = []; let busy = false, said = '', saving = false, done = false;
        async function work() {
            if (busy) return; busy = true;
            while (queue.length) {
                const text = queue.shift(); said += ' ' + text;
                if (askFirst() && Core.needsConfirmSpoken(text)) { list.push({ type: 'task', title: text, secret: true }); showToast('Đoạn có dữ liệu khách hàng được lưu thành việc Mật, không gửi AI.', 'info'); draw(); continue; }
                live.textContent = 'Em đang sắp xếp…';
                try {
                    const secret = list.filter(x => x.secret), cur = list.filter(x => !x.secret);
                    const res = await callGeminiAPI({ contents: [{ role: 'user', parts: [{ text: `Bây giờ: ${new Date().toLocaleString('vi-VN')}. Lịch: ${buildDateContext()}. Người đã biết: ${contacts.map(c => aiSafeText(c.name)).join(', ')}.\nDANH SÁCH HIỆN CÓ: ${JSON.stringify(cur)}\nLỜI NÓI MỚI (nhận bằng giọng, có thể sai chữ): "${text}"\nTrả về TOÀN BỘ danh sách sau khi cập nhật: thêm các mục mới; nếu lời nói là sửa hoặc bỏ mục cũ thì sửa hoặc bỏ. Giữ nguyên các mục không được nhắc tới. type: task = việc của tôi, event = lịch họp hoặc hẹn có giờ, delegation = giao cho người khác (assignee), note = điều cần nhớ. date dạng YYYY-MM-DD, time HH:MM, chỉ điền khi được nói tới, KHÔNG đoán. title ngắn gọn, không chứa ngày giờ. "Tôi hứa gửi Lan…", "nhận với Hùng sẽ…" → type=task, promisedTo = tên người được hứa.` }] }], generationConfig: { responseMimeType: 'application/json', responseSchema: { type: 'OBJECT', properties: { items: ITEM_SCHEMA }, required: ['items'] } } }, 1, { fast: true });
                    const out = safeParseJSON(getAIText(res))?.items; if (!Array.isArray(out)) throw new Error('empty');
                    list.splice(0, list.length, ...out.filter(x => x && x.title), ...secret);
                } catch (e) { list.push({ type: 'task', title: text }); showToast('AI chưa trả lời, em giữ nguyên câu nói thành một việc.', 'info'); }   // không bao giờ làm mất lời đã nói
                live.textContent = ''; draw();
            }
            busy = false;
        }
        const micB = btn('⏸ Dừng nghe', () => micB.dataset.on ? L.stop() : L.resume()), saveB = btn('', async () => { if (saving) return; saving = true; saveB.disabled = true; L.kill(); while (busy || queue.length) await sleep(120); if (!box.isConnected) return; done = true; if (!save(list, said, n => `Dạ em đã ghi ${n} mục ạ.`)) { saving = done = false; draw(); } }, 'p'); acts(box, saveB, micB); draw();
        const L = longListen({ silenceMs: 1800, onLive: t => { live.textContent = t; }, onPiece: t => { if (DONE_RE.test(t.trim())) return L.stop(); queue.push(t); work(); }, onState: (s, why) => { micB.dataset.on = s === 'on' ? '1' : ''; micB.textContent = s === 'on' ? '⏸ Dừng nghe' : '🎙 Nói tiếp'; if (s === 'on') live.textContent = 'Em đang nghe…'; else if (!busy) live.textContent = why && why !== 'cancel' ? 'Micrô đã dừng. Chạm "Nói tiếp" nếu còn.' : ''; } });
        sheetClose = () => { L.kill(); if (!done && list.length) showToast(`Còn ${list.length} mục chưa lưu.`, 'info', { label: 'Mở lại', fn: () => ramble(list) }); };   // lỡ bấm đóng thì không mất lời đã nói
    }

    // ---------- Biên bản đọc bằng giọng ----------
    function minutes(ev) {
        ThuKyVoice.end(); if (!ev?.title) ev = meetings().find(e => !e.work && e.date === todayISO && mins(e.time) <= mins(nowHM()) && mins(e.time) + (e.duration || 60) + 60 > mins(nowHM()));
        const box = sheet('Đọc biên bản'); box.insertAdjacentHTML('beforeend', `<input id="pl-mt" aria-label="Tên cuộc họp" value="${esc(ev ? ev.title : 'Biên bản ' + nowLabel())}"><p style="margin:8px 0">Đọc các ý chính sau cuộc họp. Lời Sếp đọc luôn được giữ nguyên văn. Có thể gõ sửa trực tiếp.</p><textarea rows="9" aria-label="Nội dung"></textarea><div class="pl-live" aria-live="polite"></div>`);
        const ta = box.querySelector('textarea'), live = box.querySelector('.pl-live'), title = () => box.querySelector('#pl-mt').value.trim() || 'Biên bản';
        const met = t => ({ title: t, date: ev?.date || todayISO, ...(ev?.id ? { eventId: ev.id } : {}), ...(ev?.seriesId ? { seriesId: ev.seriesId } : {}) });
        const add = t => { ta.value = (ta.value.trim() + '\n' + t.charAt(0).toUpperCase() + t.slice(1)).trim(); ta.scrollTop = 1e6; };
        const micB = btn('⏸ Dừng nghe', () => micB.dataset.on ? L.stop() : L.resume());
        let doing = false;   // đang chờ nghe nốt câu cuối: bấm lần nữa hoặc đóng khung thì không lưu hai lần
        const raw = async () => { if (doing) return; doing = true; L.stop(); await sleep(1700); doing = false; if (!box.isConnected) return; if (!ta.value.trim()) return showToast('Chưa có nội dung.', 'info'); const text = ta.value.trim(), secret = Core.needsConfirmSpoken(title() + ' ' + text), t = title(); box.dataset.ok = 1; delete settings.minutesDraft; closeSheet(); change(() => { const absorb = root.ThuKyMinutes?.absorb; notes.unshift({ id: uid('n'), title: t, tags: 'Biên bản', content: text, pinned: false, isConfidential: secret, meeting: met(t), updatedAt: nowLabel() }); absorb?.(notes[0]); return [`📝 Đã lưu nguyên văn: "${t}"${secret ? ' (Mật)' : ''}`]; }, 'Dạ em đã lưu biên bản.'); };
        const ai = async force => {
            if (doing) return; doing = true; L.stop(); await sleep(1700); doing = false; if (!box.isConnected) return; const text = ta.value.trim(), t = title(); if (!text) return showToast('Chưa có nội dung.', 'info');
            if (force !== true && askFirst() && Core.needsConfirmSpoken(t + ' ' + text)) return showToast('Biên bản có vẻ chứa dữ liệu khách hàng. Nên chọn "Lưu nguyên văn". Vẫn gửi cho AI?', 'error', { label: 'Vẫn gửi', fn: () => ai(true) });
            live.textContent = 'Em đang viết biên bản…'; doing = true;
            try {
                const res = await callGeminiAPI({ contents: [{ role: 'user', parts: [{ text: `Bây giờ: ${new Date().toLocaleString('vi-VN')}. Lịch: ${buildDateContext()}.\nViết biên bản họp "${t}" từ lời đọc sau (nhận bằng giọng, có thể sai chữ). Gồm các phần có nội dung: Kết luận, Nội dung chính, Vấn đề còn mở. CHỈ dùng thông tin trong lời đọc, không thêm. Chỗ không chắc ghi [?].\nitems: các việc cần làm. Có người làm rõ ràng thì type="delegation" và assignee; việc của người đọc thì type="task", nếu người đọc hứa với ai thì thêm promisedTo = tên người đó. date YYYY-MM-DD chỉ khi được nói tới.\n${root.ThuKyMinutes?.context(met(t)) || ''}LỜI ĐỌC:\n${text}` }] }], generationConfig: { responseMimeType: 'application/json', responseSchema: { type: 'OBJECT', properties: { minutes: { type: 'STRING' }, items: ITEM_SCHEMA }, required: ['minutes', 'items'] } } });
                const p = safeParseJSON(getAIText(res)); if (!p?.minutes) throw new Error('empty'); if (!box.isConnected) return;   // Sếp đã đóng khung: bản nháp vẫn còn
                review(t, text, p.minutes, (Array.isArray(p.items) ? p.items : []).filter(x => x && x.title), met(t));
            } catch (e) { doing = false; live.textContent = 'AI chưa trả lời. Nội dung vẫn còn nguyên. Sếp bấm "Chia mục trên máy", em lập biên bản không cần AI.'; }
        };
        const own = async () => { if (doing) return; doing = true; L.stop(); await sleep(1700); doing = false; if (!box.isConnected) return; const text = ta.value.trim(), t = title(); if (!text) return showToast('Chưa có nội dung.', 'info'); root.ThuKyMinutes.local(t, text, met(t)); };
        acts(box, btn('Viết biên bản', () => ai(), 'p'), btn('Chia mục trên máy', own), btn('Lưu nguyên văn', raw), micB);
        const jots = root.ThuKyMinutes?.jotText(ev); if (jots) ta.value = jots;
        const L = longListen({ silenceMs: 4000, onLive: t => { live.textContent = t; }, onPiece: t => { live.textContent = ''; if (DONE_RE.test(t.trim())) return L.stop(); add(t); }, onState: s => { micB.dataset.on = s === 'on' ? '1' : ''; micB.textContent = s === 'on' ? '⏸ Dừng nghe' : '🎙 Đọc tiếp'; if (s === 'on') live.textContent = 'Em đang nghe…'; } });
        sheetClose = () => { L.kill(); const left = ta.value.trim(); if (left && !box.dataset.ok) { settings.minutesDraft = { title: title(), text: left, at: Date.now() }; saveAllData(); } };
        const dr = settings.minutesDraft; if (dr && Date.now() - dr.at < 864e5 && !(jots && dr.title !== ev?.title)) { ta.value = jots && !dr.text.includes(jots.split('\n')[0]) ? `${jots}\n${dr.text}` : dr.text; box.querySelector('#pl-mt').value = dr.title; showToast('Em mở lại bản nháp chưa lưu lúc trước.', 'info'); }
    }
    /** secret: biên bản lập trên máy từ lời có dữ liệu nhạy cảm thì đánh dấu Mật */
    function review(title, raw, text, items, meeting, { secret = false } = {}) {
        const box = sheet('Xem lại biên bản'); box.insertAdjacentHTML('beforeend', `<b>${esc(title)}</b><textarea rows="10" aria-label="Biên bản">${esc(text)}</textarea>`); const ta = box.querySelector('textarea'), host = document.createElement('div'); head(box, 'Việc cần làm'); box.appendChild(host);
        const draw = () => drawItems(host, items, draw); draw();   // bản nháp lời đọc còn giữ tới khi lưu xong
        acts(box, btn('Lưu biên bản và việc', () => {
            delete settings.minutesDraft;
            const note = { id: uid('n'), title, tags: 'Biên bản', content: ta.value.trim(), originalContent: raw, pinned: false, isConfidential: secret, meeting, updatedAt: nowLabel() };
            const r = ThuKyCommands.apply(itemsToActions(items, note.id), title, { before: () => { notes.unshift(note); root.ThuKyMinutes?.absorb(note); return [`📝 Đã lưu biên bản "${title}", giữ cả bản gốc${secret ? ' (Mật)' : ''}`]; } });
            box.dataset.ok = 1; sheetClose = null; closeSheet(); appendChatMessage('ai', 'Dạ em đã lưu biên bản ạ.', r.badges, true, null, { txId: r.txId, local: true, tools: root.ThuKyMinutes?.after(note.id) }); renderCard();
        }, 'p'), btn('Bỏ', () => { settings.minutesDraft = { title, text: raw, at: Date.now() }; saveAllData(); closeSheet(); }));
    }

    // ---------- Câu nói mở tính năng, trả lời trên máy ----------
    function handleLocal(f, text) {
        const go = fn => { ThuKyVoice.end(); fn(); return { opened: true }; };
        if (/^(?:em oi |thu ky oi |orion oi |orion )?(?:len |lap |xem )?ke hoach (?:hom nay|ngay)(?: (?:di|em|nhe|giup|cho|anh|toi))*$/.test(f)) return go(morning);
        if (/^(?:em oi |orion oi |orion )?(?:khep ngay|tong ket (?:ngay|hom nay)|ket thuc ngay)(?: (?:di|em|nhe|hom nay))*$/.test(f)) return go(evening_);
        if (/^(?:em oi |orion oi |orion )?(?:xa viec|ghi viec nhanh|toi xa viec)(?: (?:di|em|nhe))*$/.test(f)) return go(ramble);
        if (/^(?:em oi |orion oi |orion )?(?:doc|ghi) bien ban(?: (?:di|em|nhe|hop|cuoc hop))*$/.test(f)) return go(() => minutes());
        if (/^(?:em oi |orion oi |orion )?(?:(?:lam|viet|tao|lap) )?(?:bien ban (?:hop )?(?:tu|bang) (?:file|ban|doan)? ?ghi am|(?:file )?ghi am (?:cuoc )?hop|(?:file )?ghi am (?:thanh|ra) bien ban)(?: (?:di|em|nhe|giup|cho|anh|toi))*$/.test(f)) return go(() => root.ThuKyMeet.open());
        if (/(?:nợ|còn thiếu|chưa làm|chưa xong)(?!\p{L}).*(?<!\p{L})gì(?!\p{L})/iu.test(text.normalize('NFC')) || /^(?:viec|cong viec|tinh hinh) cua\b/.test(f)) { const n = findPerson(text); if (n) return { reply: owesText(n), ask: owes(n).length ? { voice: true, say: owesText(n), options: [{ label: `Soạn tin nhắc ${n}`, run: () => { ThuKyVoice.end(); chaseSheet(n); } }] } : null }; }
        const m = f.match(/^(?:em )?(?:soan tin |nhan )?(?:nhac|don doc|nhan nhac) (.+)$/); if (m && m[1].split(' ').length <= 3) { const n = findPerson(text); if (n && owes(n).length && fold(n) === m[1].replace(/ (?:di|em|nhe|giup)$/, '')) return go(() => chaseSheet(n)); }
        return null;
    }
    /** Nội dung nhắc 7h45 trên Google Calendar: chỉ có SỐ LƯỢNG, không có tên việc. */
    function digest(date) {
        const e = meetings().filter(x => x.date === date).length, d = tasks.filter(t => open(t) && t.dueDate === date).length, l = tasks.filter(t => open(t) && t.dueDate && t.dueDate < date).length, c = delegations.filter(x => open(x) && x.dueDate <= date).length, w = root.ThuKyScout?.countFor(date) || 0;
        return '☀️ Giao ban: ' + ([e && `${e} họp`, d && `${d} việc đến hạn`, l && `${l} quá hạn`, c && `${c} việc cần đôn đốc`, w && `${w} lịch nên xem lại`].filter(Boolean).join(', ') || 'chưa có gì, mở Thư Ký lên kế hoạch');
    }
    function init() { if (extendSeries()) { sortEvents(); saveAllData(); renderSchedule(); } renderCard(); let day = todayISO; setInterval(() => { if (day !== todayISO) { day = todayISO; if (extendSeries()) { sortEvents(); saveAllData(); renderSchedule(); } } if (!document.querySelector('#pl-today:hover')) renderCard(); }, 60000); }
    root.ThuKyPlanner = { ...calc, init, renderCard, collapse, morning, evening: evening_, ramble, minutes, review, chase: chaseSheet, onTaskDone, onTaskReopen, extendSeries, stopSeries, handOver, inSeries, dropSeries, cut, handleLocal, digest, chaseText, closeSheet, ui: { drawItems, save, ITEM_SCHEMA, onClose: f => { sheetClose = f; }, sheet, btn, acts, head, row, change, done, findPerson, related } };
})(typeof window !== 'undefined' ? window : globalThis);
