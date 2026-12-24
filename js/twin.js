/*!
 * Thư Ký — Đồng bộ điện thoại với máy tính (v7.2)
 * Các máy dùng chung một liên kết "Kết nối vĩnh viễn" (js/glink.js) thì dùng chung một bản dữ liệu, nằm trong kho riêng
 * của đoạn mã Google Apps Script thuộc CHÍNH tài khoản của người dùng.
 *  - Ghép theo từng mục, không chép đè cả gói: mục nào sửa sau thì bản đó thắng, mục chỉ có ở một máy thì giữ lại.
 *  - Mục đã xóa để lại dấu xóa 180 ngày để máy kia xóa theo thay vì gửi ngược về.
 *  - Ghi có số thứ tự: máy kia vừa ghi trước thì đọc lại, ghép lại rồi mới ghi, nên hai máy ghi cùng lúc không mất mục nào.
 *  - Không đồng bộ: lịch Google chính (máy nào tự đọc máy đó), trò chuyện, file ghi âm, cài đặt, khóa AI.
 */
(function (root) {
    'use strict';
    const LS = 'thuky_twin', FORMAT = 1, KEEP_MS = 180 * 864e5, EVERY = 60e3, FIRST = '2000-01-01T00:00:00.000Z';

    // ---------- Phần tính toán thuần (tests/twin.test.js) ----------
    const text = s => String(s || '').normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');
    /** Hai mục khác mã nhưng cùng nội dung: ghi tay ở cả hai máy trước khi đồng bộ */
    const twinOf = {
        events: v => v.date && (v.time || v.allDay) && [text(v.title), v.date, v.time || '', v.allDay ? v.to || v.date : ''],
        tasks: v => [text(v.title), v.dueDate || '', v.status || ''],
        delegations: v => [text(v.title), text(v.assignee), v.dueDate || '', v.status || ''],
        contacts: v => [text(v.name)],
        notes: v => [text(v.title), text(v.content)],
        mem: v => [text(v.text)]
    };
    const collOf = key => key.slice(0, key.indexOf(':'));
    const empty = x => x === undefined || x === null || x === '' || (Array.isArray(x) && !x.length);
    /** Ghép bản của máy này với bản chung. now: giờ ISO dùng cho mục phải sửa khi gộp hai mục trùng */
    function merge(mine, shared, now) {
        const r = {}, d = {}, floor = new Date(Date.parse(now) - KEEP_MS).toISOString();
        for (const s of [shared, mine]) for (const [k, at] of Object.entries(s.d || {})) if (at > floor && !(d[k] >= at)) d[k] = at;
        for (const s of [shared, mine]) for (const [k, x] of Object.entries(s.r || {})) if (!r[k] || x.m > r[k].m) r[k] = x;   // cùng giờ thì theo bản chung
        for (const k of Object.keys(r)) if (d[k] !== undefined) { if (d[k] >= r[k].m) delete r[k]; else delete d[k]; }
        // Mục trùng nội dung: giữ mục của bản chung, bù vào đó những ô còn trống, bỏ mục của máy này
        const have = new Map(), sign = k => { const f = twinOf[collOf(k)], x = f && f(r[k].v); return x && x[0] ? collOf(k) + JSON.stringify(x) : ''; };
        for (const k of Object.keys(shared.r || {})) if (r[k] && !mine.r?.[k]) { const s = sign(k); if (s && !have.has(s)) have.set(s, k); }
        for (const k of Object.keys(mine.r || {})) if (r[k] && !shared.r?.[k]) {
            const s = sign(k), to = s && have.get(s); if (!to) continue;
            have.delete(s);
            const add = Object.entries(r[k].v).filter(([f, x]) => !['id', 'gcal', 'gcalPending', 'modifiedAt', 'deviceId', 'createdAt', 'seriesId', 'nextId'].includes(f) && empty(r[to].v[f]) && !empty(x));
            if (add.length) r[to] = { m: now, v: { ...r[to].v, ...Object.fromEntries(add), ...(r[to].v.modifiedAt ? { modifiedAt: now } : {}) } };
            delete r[k]; d[k] = now;
        }
        return { r, d };
    }
    /** Những gì máy này phải đổi để giống bản đã ghép */
    function diff(mine, all) {
        return {
            put: Object.entries(all.r).filter(([k, x]) => !mine.r[k] || mine.r[k].m !== x.m || mine.r[k].v.deviceId !== x.v.deviceId || (k.startsWith('set:') && JSON.stringify(mine.r[k].v) !== JSON.stringify(x.v))).map(([k, x]) => [k, x.v, x.m]),
            del: Object.keys(mine.r).filter(k => !all.r[k]).map(k => [k, all.d[k]])
        };
    }
    /** Dấu vân tay của một bản dữ liệu: đổi khi có mục thêm, sửa hoặc xóa */
    const sign = s => Object.keys(s.r).sort().map(k => k + s.r[k].m + (s.r[k].v.deviceId || '')).join() + '|' + Object.keys(s.d || {}).sort().map(k => k + s.d[k]).join();

    // ---------- Đóng gói ----------
    const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); return btoa(s); };
    const un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
    const pipe = async (u8, how) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(how)).arrayBuffer());
    async function pack(doc) {
        const raw = new TextEncoder().encode(JSON.stringify(doc));
        return typeof CompressionStream === 'function' ? 'g' + b64(await pipe(raw, new CompressionStream('gzip'))) : 'u' + b64(raw);
    }
    async function unpack(s) {
        if (!s) return { f: FORMAT, r: {}, d: {}, p: {} };
        const u8 = un64(s.slice(1));
        return JSON.parse(new TextDecoder().decode(s[0] === 'g' ? await pipe(u8, new DecompressionStream('gzip')) : u8));
    }

    // ---------- Trạng thái ----------
    let st = {}, ver = 0, lastSign = '', busyNow = false, again = false, timer = null, state = '', why = '', typedAt = 0, oldAt = 0;
    const S = () => root.ThuKySync, G = () => root.ThuKyGLink, link = () => G()?.load() || null, clone = o => JSON.parse(JSON.stringify(o));
    const save = () => { try { localStorage.setItem(LS, JSON.stringify(st)); } catch (e) { /* đầy bộ nhớ: lần sau ghép lại từ đầu, không mất gì */ } };
    const on = () => !st.off && !!link() && !!S()?.meta;
    const name = () => /iPhone|iPod/.test(navigator.userAgent) ? 'iPhone' : /iPad/.test(navigator.userAgent) ? 'iPad' : /Android/.test(navigator.userAgent) ? 'Android' : 'Máy tính';
    const hash = s => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31) ^ c; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };

    // Trí nhớ, báo cáo tuần, kế hoạch hôm nay không có giờ sửa sẵn: tự ghi giờ khi thấy nội dung đổi
    const iso = t => { const d = new Date(t); return isNaN(d) ? FIRST : d.toISOString(); };
    function extras() {
        const out = {};
        memories.forEach(m => { out['mem:' + m.id] = [m, iso(m.updatedAt || m.createdAt || 0)]; });
        weeklyReviews.forEach(w => { if (w?.id) out['wk:' + w.id] = [w, iso(+String(w.id).slice(3) || 0)]; });
        if (settings.calPick) out['set:calPick'] = [{ x: settings.calPick }, iso(settings.calPick.at)];
        for (const k of ['dayPlan', 'lastShutdown']) if (settings[k]) out['set:' + k] = [{ x: settings[k] }, iso(settings[k].date || settings[k])];
        if (S().meta.calendarId) out['set:cal'] = [{ x: S().meta.calendarId }, FIRST];
        return out;
    }
    function mineNow() {
        const s = S().shareState(), now = new Date().toISOString(), ex = st.ex || (st.ex = {}), dead = st.dead || (st.dead = {}), cur = extras();
        for (const k of Object.keys(s.d)) if (st.skip && s.d[k] <= st.skip) delete s.d[k];
        for (const [k, [v, born]] of Object.entries(cur)) {
            const h = hash(JSON.stringify(v));
            if (!ex[k] || ex[k].h !== h) ex[k] = { h, m: ex[k] || dead[k] ? now : born };
            delete dead[k]; s.r[k] = { m: ex[k].m, v };
        }
        for (const k of Object.keys(ex)) if (!cur[k]) { delete ex[k]; if (!k.startsWith('set:')) dead[k] = now; }
        for (const k of Object.keys(dead)) if (dead[k] < iso(Date.now() - KEEP_MS)) delete dead[k];
        Object.assign(s.d, dead);
        return s;
    }
    function take({ put, del }) {
        const isEx = k => /^(mem|wk|set):/.test(k), gone = S().applyShared(put.filter(x => !isEx(x[0])).map(x => [x[0], x[1]]), del.filter(x => !isEx(x[0])));
        let mem = false;
        for (const [k, v, m] of put.filter(x => isEx(x[0]))) {
            const id = k.slice(k.indexOf(':') + 1), o = clone(v), c = collOf(k);
            if (c === 'set') { if (id === 'cal') S().adoptCalendar(o.x); else if (['dayPlan', 'lastShutdown', 'calPick'].includes(id)) { settings[id] = o.x; if (id === 'calPick') S().pullMain(true); } }
            else { const l = c === 'mem' ? memories : weeklyReviews, i = l.findIndex(x => x.id === id); if (i < 0) l.push(o); else l[i] = o; mem = mem || c === 'mem'; }
            st.ex[k] = { h: hash(JSON.stringify(v)), m }; delete st.dead[k];
        }
        for (const [k, at] of del.filter(x => isEx(x[0]))) {
            const l = collOf(k) === 'mem' ? memories : weeklyReviews, i = l.findIndex(x => collOf(k) + ':' + x.id === k); if (i >= 0) l.splice(i, 1);
            mem = mem || collOf(k) === 'mem'; delete st.ex[k]; st.dead[k] = at;
        }
        memories.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)); weeklyReviews.sort((a, b) => String(b.id).localeCompare(String(a.id)));
        if (memories.length > MEM_MAX) memories.length = MEM_MAX;
        if (weeklyReviews.length > 10) weeklyReviews.length = 10;
        if (mem) { saveMemories(); if (!document.getElementById('settings-modal')?.classList.contains('hidden')) renderMemoryList(); }
        saveAllData(); root.ThuKyCommands.renderAll();
        return gone;
    }
    /** Đang gõ dở trong một tab danh sách thì chờ: vẽ lại sẽ mất chữ đang gõ */
    const typing = () => Date.now() - typedAt < 20e3 && !!document.activeElement?.matches?.('input,textarea,select') && !!document.activeElement.closest('#workspace-tasks,#workspace-delegation,#workspace-schedule,#workspace-notes,#workspace-weekly');

    // ---------- Vòng đồng bộ ----------
    const wait = ms => new Promise(ok => setTimeout(ok, ms));
    async function sync(l) {
        for (let turn = 0; turn < 5; turn++) {
            const quiet = ver && !st.fix && sign(mineNow()) === lastSign, got = await G().store(l, { x: 'lay', v: quiet ? ver : -1 });
            if (!on() || link()?.u !== l.u) return;
            if (quiet && got.d === undefined) return;
            let shared;
            if (st.fix) shared = await unpack('');
            else { try { shared = await unpack(got.d); if (!shared.r) throw new Error(); } catch (e) { throw Object.assign(new Error('hỏng'), { broken: true }); } }
            if (shared.f > FORMAT) throw Object.assign(new Error('mới'), { ahead: true });
            if (typing()) { again = true; return; }
            // Từ đây tới hết phần nhận là liền một mạch: không có thay đổi nào của Sếp chen vào giữa
            const mine = mineNow(), all = merge(mine, shared, new Date(Math.max(Date.now(), S().meta.clock || 0)).toISOString()), chg = diff(mine, all), first = !st.joined;
            if (chg.put.length || chg.del.length) {
                if (first) root.ThuKyVault?.dailySnap(true, 'trước khi gộp hai máy').catch(() => {});   // giữ một bản trước khi gộp lần đầu
                const gone = take(chg), dup = chg.del.filter(([k]) => !shared.d?.[k]).length;
                if (!first && gone.length - dup >= 5) showToast(`Máy kia vừa xóa ${gone.length} mục nên máy này xóa theo.`, 'info', { label: 'Hoàn tác', fn: () => bring(gone) });
                if (first) { const n = chg.put.filter(x => !/^set:/.test(x[0])).length; if (n) showToast(`Đã gộp hai máy: máy này nhận thêm ${n} mục.`, 'success'); }
            }
            const mark = sign(mineNow()); lastSign = '';   // chỉ coi là đã gửi khi Google ghi xong
            const me = S().meta.deviceId, p = { ...(shared.p || {}) }, stale = !p[me] || Date.now() - p[me].t > 12 * 3600e3;
            if (sign(all) !== sign({ r: shared.r, d: shared.d || {} }) || stale || st.fix) {
                p[me] = { n: name(), t: Date.now() }; for (const k of Object.keys(p)) if (Date.now() - p[k].t > 60 * 864e5) delete p[k];
                const put = await G().store(l, { x: 'ghi', v: got.v, d: await pack({ f: FORMAT, r: all.r, d: all.d, p }) });
                if (put.day) throw Object.assign(new Error('đầy'), { full: true });
                if (put.cu) { ver = 0; await wait(200 + Math.random() * 800); continue; }   // máy kia vừa ghi: đọc lại rồi ghép lại
                ver = put.v;
            } else ver = got.v;
            lastSign = mark;
            st.peers = p; st.joined = st.joined || Date.now(); delete st.fix;
            return;
        }
        again = true;
    }
    function bring(gone) {
        const all = { tasks, events, notes, delegations, contacts };
        gone.forEach(([c, rec]) => { delete rec.modifiedAt; if (all[c] && !all[c].some(x => x.id === rec.id)) all[c].unshift(rec); });
        saveAllData(); root.ThuKyCommands.renderAll(); showToast('Đã lấy lại, cả hai máy.', 'success');
    }
    async function run() {
        clearTimeout(timer);
        const l = link(); if (!on()) return render();
        if (busyNow) { again = true; return; }
        if (st.u !== l.u) { st = { off: st.off, ex: st.ex, dead: st.dead, u: l.u }; ver = 0; }   // liên kết khác là kho khác
        busyNow = true; again = false; state = 'sync'; render();
        try { await sync(l); if (on()) { st.at = Date.now(); delete st.old; } state = 'ok'; why = ''; if (on()) setTimeout(() => root.ThuKyBell?.touch(), 0); }
        catch (e) {
            if (e.old) { const news = !st.old; st.old = 1; oldAt = Date.now(); state = 'old'; if (news) root.ThuKyPlanner?.renderCard(); }
            else { state = 'err'; why = e.full ? 'Dữ liệu đã quá lớn cho kho chung. Sếp xóa bớt ghi chú dài đã cũ giúp em.' : e.broken ? 'Bản dữ liệu chung trên Google không đọc được.' : e.ahead ? 'Máy kia dùng bản app mới hơn. Sếp cập nhật app trên máy này.' : e.reach ? (navigator.onLine === false ? 'Máy đang mất mạng, có mạng là em làm tiếp.' : 'Chưa gọi được Google, em sẽ thử lại.') : e.code === 503 ? 'Google đang bận, em sẽ thử lại.' : G().explain(e); st.broken = !!e.broken; }
        } finally { busyNow = false; save(); render(); }
        if (again && state === 'ok') later(5000);
    }
    const later = ms => { clearTimeout(timer); timer = setTimeout(run, ms); };
    /** Gọi mỗi lần app lưu: chờ Sếp ghi xong rồi mới gửi */
    function touch() { if (!on() || st.old || busyNow) { again = again || busyNow; return; } later(3000); }

    // ---------- Giao diện ----------
    const hm = t => new Date(t).toLocaleString('vi-VN', Date.now() - t < 20 * 3600e3 ? { hour: '2-digit', minute: '2-digit' } : { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
    const others = () => Object.entries(st.peers || {}).filter(([k]) => k !== S().meta?.deviceId);
    function status() {
        if (!link()) return 'Chưa bật. Cần làm Kết nối vĩnh viễn trước.';
        if (st.off) return 'Đang tắt trên máy này.';
        if (st.old) return 'Cần cập nhật mã một lần, khoảng 2 phút trên máy tính.';
        if (state === 'err') return why;
        if (!st.at) return 'Đang đồng bộ lần đầu…';
        return `Đã đồng bộ lúc ${hm(st.at)}. ` + (others().length ? 'Máy kia: ' + others().map(([, p]) => p.n).join(', ') + '.' : 'Mới có một máy. Dán liên kết vào máy kia là xong.');
    }
    function render() {
        const el = document.getElementById('set-twin-status'); if (el) el.textContent = status();
        const t = document.getElementById('sync-text'), dot = document.getElementById('sync-dot');
        if (t && dot && link() && (st.off || st.old)) { t.textContent = 'Lưu trên máy này'; dot.className = 'w-2 h-2 rounded-full bg-amber-400'; }
        else if (t && dot && link()) { t.textContent = state === 'err' ? 'Chưa đồng bộ được' : st.at ? `Đã đồng bộ (${hm(st.at)})` : 'Đang đồng bộ...'; dot.className = 'w-2 h-2 rounded-full ' + (state === 'err' || !st.at ? 'bg-amber-400' : 'bg-emerald-400'); }
        const s = document.getElementById('tw-st'); if (s) s.textContent = status();
    }
    function open() {
        if (!link()) { showToast('Đồng bộ hai máy dùng chung Kết nối vĩnh viễn. Sếp làm phần đó trước nhé.', 'info'); return G().open(); }
        if (st.old && !st.off) return G().update();
        const { sheet, btn } = root.ThuKyPlanner.ui, box = sheet('Đồng bộ hai máy', '<p id="tw-st" role="status" style="font-weight:700"></p><p style="margin-top:8px">Ghi, sửa, xóa ở máy này thì máy kia cũng đổi theo, thường trong khoảng một phút khi app đang mở. Cùng một mục mà hai máy cùng sửa lúc mất mạng thì bản sửa sau được giữ.</p>');
        const d = document.createElement('div'); d.className = 'pl-acts'; box.append(d); const again = () => { root.ThuKyPlanner.closeSheet(); open(); };
        if (st.off) d.append(btn('Bật lại', () => { join(); again(); }, 'p'));
        else {
            d.append(btn('Đồng bộ ngay', () => run(), 'p'));
            if (!others().length) d.append(btn('Chép liên kết cho máy kia', () => navigator.clipboard.writeText(G().share(link())).then(() => showToast('Đã chép. Mở app trên máy kia, vào Kết nối vĩnh viễn rồi dán vào. Giữ kín như mật khẩu.', 'success'), () => showToast('Máy không cho chép tự động.', 'error'))));
            if (st.broken) d.append(btn('Ghi lại từ máy này', () => { st.fix = 1; run(); }));
            d.append(btn('Tắt trên máy này', () => { st.off = 'tat'; save(); render(); again(); }));
        }
        render();
    }
    /** Bật (lại) đồng bộ. Sau khi xóa sạch máy này thì bỏ qua các dấu xóa đó: lấy dữ liệu về, không xóa máy kia */
    function join() {
        if (st.off === 'xoa') { st.skip = new Date(Math.max(Date.now(), S().meta.clock || 0)).toISOString(); st.dead = {}; }
        delete st.off; delete st.old; ver = 0; save(); return run();
    }
    /** Sếp xóa sạch dữ liệu máy này: rời nhóm, máy kia và lịch trên Google giữ nguyên. Trả về false nếu chưa đồng bộ */
    function leave() {
        if (!on() || !st.joined) return false;
        S().keepGoogle(); st.off = 'xoa'; clearTimeout(timer); save(); render(); return true;
    }
    function start() { ver = 0; delete st.old; return run(); }
    function init() {
        try { st = JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { st = {}; }
        document.addEventListener('input', () => { typedAt = Date.now(); }, true);
        document.addEventListener('visibilitychange', () => { if (!on()) return; if (!document.hidden) { if (!st.old || Date.now() - oldAt > 600e3) run(); } else if (!st.old && ver && sign(mineNow()) !== lastSign) run(); });
        window.addEventListener('online', () => { if (on()) run(); });
        setInterval(() => { if (!document.hidden && on() && (!st.old || Date.now() - oldAt > 600e3)) run(); }, EVERY);
        render(); if (on()) later(1200);
    }
    root.ThuKyTwin = {
        init, run, touch, open, join, leave, start, status, refresh: render, get on() { return on() && !!st.joined; }, get at() { return st.at || 0; },
        /** Hỏi trong thẻ Hôm nay: đã nối vĩnh viễn nhưng Google còn chạy mã cũ */
        get ask() { return !!st.old && !st.off && !!link() && !(settings.twinAsk > Date.now()); },
        _: { merge, diff, sign, pack, unpack }
    };
})(typeof window !== 'undefined' ? window : globalThis);
