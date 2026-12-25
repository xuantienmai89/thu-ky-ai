/*!
 * Thư Ký — Kho dữ liệu (v4.0)
 *  - Lưu TOÀN BỘ lịch sử trò chuyện trên máy (IndexedDB), không cắt ở 40 tin; tự giữ bản sao 14 ngày gần nhất.
 *  - Sao lưu lên Google Drive của người dùng, mã hóa trên máy trước khi gửi (AES-256-GCM, khóa từ mật khẩu qua PBKDF2).
 *    Google chỉ thấy một file không đọc được. App chỉ có quyền với file do chính nó tạo (scope drive.file).
 */
(function () {
    'use strict';
    const DB = 'thuky_vault', ITER = 600000, KEEP_SNAPS = 14, KEEP_DRIVE = 30, FOLDER = 'Thư Ký - Sao lưu';
    const API = 'https://www.googleapis.com/drive/v3', UP = 'https://www.googleapis.com/upload/drive/v3';
    let dbp = null, busy = false, lastSnap = 0, lastAt = 0;

    // ---------- IndexedDB ----------
    function db() {
        return dbp || (dbp = new Promise((ok, no) => {
            const r = indexedDB.open(DB, 1);
            r.onupgradeneeded = () => { r.result.createObjectStore('chat', { keyPath: 'id' }); r.result.createObjectStore('snaps', { keyPath: 'day' }); r.result.createObjectStore('kv'); };
            r.onsuccess = () => ok(r.result);
            r.onerror = () => { dbp = null; no(r.error); };
        }));
    }
    async function tx(store, mode, fn) {
        const d = await db();
        return new Promise((ok, no) => { const t = d.transaction(store, mode), q = fn(t.objectStore(store)); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); });
    }
    const all = store => tx(store, 'readonly', s => s.getAll());
    const kvGet = k => tx('kv', 'readonly', s => s.get(k)), kvSet = (k, v) => tx('kv', 'readwrite', s => v === undefined ? s.delete(k) : s.put(v, k));

    // ---------- Lịch sử trò chuyện đầy đủ ----------
    let seq = 0;
    const slim = m => ({ id: m.id || `${String(m.ts || Date.now()).padStart(14, '0')}_${String(seq++).padStart(4, '0')}`, role: m.role, text: m.text, badges: m.badges || [], ts: m.ts || Date.now(), sources: m.sources, priv: m.priv });
    function archive(entry) { const m = slim(entry); entry.id = m.id; return tx('chat', 'readwrite', s => s.put(m)).catch(e => console.warn('Chưa lưu được lịch sử chat:', e)); }
    async function archiveMany(list) { if (!list?.length) return; await tx('chat', 'readwrite', s => { list.forEach(m => { const x = slim(m); m.id = x.id; s.put(x); }); }); }
    async function older(beforeId, n = 40) {
        const list = (await all('chat')).filter(m => !beforeId || m.id < beforeId);
        return { items: list.slice(-n), more: list.length > n };
    }

    // ---------- Gói dữ liệu ----------
    async function collect() {
        return { format: 'thuky-backup', version: 4, savedAt: new Date().toISOString(), workspace: window.getWorkspaceSnapshot(), memories, chat: await all('chat').catch(() => chatHistory), meets: await window.ThuKyMeet?.texts().catch(() => []) || [], know: await window.ThuKyKnow?.texts().catch(() => []) || [] };
    }
    async function restore(data) {
        const ws = data?.workspace || data;   // file sao lưu cũ (v3) không có lớp workspace
        if (!ws || (!Array.isArray(ws.tasks) && !Array.isArray(ws.events) && !Array.isArray(ws.notes))) throw new Error('File sao lưu không hợp lệ');
        const undoData = JSON.parse(JSON.stringify(await collect()));
        const keep = { driveBackup: settings.driveBackup, gcalPush: settings.gcalPush };
        // Đang đồng bộ hai máy: bản Sếp chọn khôi phục phải thắng, kể cả với dữ liệu mới hơn ở máy kia
        if (window.ThuKyTwin?.on) ['tasks', 'events', 'notes', 'delegations', 'contacts'].forEach(k => (ws[k] || []).forEach(r => { if (!r.gext) delete r.modifiedAt; }));
        window.applyWorkspaceSnapshot(ws);
        Object.assign(settings, keep);
        if (Array.isArray(data.memories)) { memories = data.memories; saveMemories(); }
        if (Array.isArray(data.chat)) await archiveMany(data.chat);
        if (Array.isArray(data.meets)) await window.ThuKyMeet?.addTexts(data.meets).catch(e => console.warn('Chưa khôi phục được lời chép cuộc họp:', e));
        if (Array.isArray(data.know)) await window.ThuKyKnow?.addTexts(data.know).catch(e => console.warn('Chưa khôi phục được kho tri thức:', e));
        saveAllData();
        return undoData;
    }
    /** tag: bản đặc biệt trong ngày (vd trước khi gộp hai máy), để bản thường cùng ngày không ghi đè lên */
    async function dailySnap(force, tag) {
        if (!force && Date.now() - lastSnap < 600e3) return;
        lastSnap = Date.now();
        const day = getOffsetDateISO(0) + (tag ? ' ' + tag : '');
        const { workspace, memories: mem } = { workspace: JSON.parse(JSON.stringify(window.getWorkspaceSnapshot())), memories: memories.slice() };
        if (!workspace.tasks.length && !workspace.events.length && !workspace.notes.length && !workspace.delegations.length) return;   // không để bản trống đè lên bản tốt
        await tx('snaps', 'readwrite', s => s.put({ day, savedAt: new Date().toISOString(), workspace, memories: mem }));
        const days = (await all('snaps')).map(s => s.day).sort();
        if (days.length > KEEP_SNAPS) await tx('snaps', 'readwrite', s => { days.slice(0, days.length - KEEP_SNAPS).forEach(d => s.delete(d)); });
    }
    async function wipe() {
        const saved = { chat: await all('chat'), snaps: await all('snaps'), meet: await window.ThuKyMeet?.wipe().catch(() => null), know: await window.ThuKyKnow?.wipe().catch(() => null), rec: await window.ThuKyRec?.wipe().catch(() => null) };
        await tx('chat', 'readwrite', s => s.clear()); await tx('snaps', 'readwrite', s => s.clear());
        return saved;
    }
    async function putBack(saved) { if (saved.know) await window.ThuKyKnow?.addTexts(saved.know).catch(() => {}); if (saved.meet) await window.ThuKyMeet?.putBack(saved.meet).catch(() => {}); if (saved.rec) await window.ThuKyRec?.putBack(saved.rec).catch(() => {}); await archiveMany(saved.chat); await tx('snaps', 'readwrite', s => { saved.snaps.forEach(x => s.put(x)); }); }

    // ---------- Mã hóa ----------
    const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768)); return btoa(s); };
    const un64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
    async function deriveKey(password, salt, iter = ITER) {
        const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
        return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    }
    async function encrypt(obj, key, salt) {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
        return JSON.stringify({ format: 'thuky-encrypted', v: 1, kdf: 'PBKDF2-SHA256', iter: ITER, salt: b64(salt), iv: b64(iv), data: b64(new Uint8Array(data)) });
    }
    async function decrypt(text, password) {
        const f = JSON.parse(text);
        if (f.format !== 'thuky-encrypted') throw new Error('Không phải file sao lưu của Thư Ký');
        const key = await deriveKey(password, un64(f.salt), f.iter);
        try { return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(f.iv) }, key, un64(f.data)))); }
        catch (e) { throw new Error('Sai mật khẩu hoặc file bị hỏng'); }
    }

    // ---------- Google Drive ----------
    async function api(url, opt = {}) {
        const token = window.ThuKySync?.driveToken;
        if (!token) throw Object.assign(new Error('Cần đăng nhập Google'), { auth: true });
        let r;
        try { r = await fetch(url, { ...ThuKyCore.within(180000), ...opt, headers: { Authorization: 'Bearer ' + token, ...(opt.headers || {}) } }); } catch (e) { throw new Error('Mất kết nối mạng'); }
        if (r.status === 401) throw Object.assign(new Error('Phiên Google đã hết hạn'), { auth: true });
        if (!r.ok) {
            const msg = (await r.json().catch(() => null))?.error?.message || 'HTTP ' + r.status;
            throw new Error(/has not been used|disabled|accessNotConfigured/i.test(msg) ? 'Dự án Google chưa bật Google Drive API' : msg);
        }
        return r;
    }
    const q = s => encodeURIComponent(s);
    async function folderId() {
        const r = await (await api(`${API}/files?q=${q(`name='${FOLDER}' and mimeType='application/vnd.google-apps.folder' and trashed=false`)}&fields=files(id)`)).json();
        if (r.files?.[0]) return r.files[0].id;
        return (await (await api(`${API}/files?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: FOLDER, mimeType: 'application/vnd.google-apps.folder' }) })).json()).id;
    }
    async function listDrive(folder) {
        return (await (await api(`${API}/files?q=${q(`'${folder}' in parents and trashed=false`)}&orderBy=name desc&pageSize=100&fields=files(id,name,size,modifiedTime)`)).json()).files || [];
    }
    async function backupNow({ quiet = false } = {}) {
        if (busy) return false; busy = true;   // giữ chỗ ngay, trước mọi bước chờ
        try {
            const k = await kvGet('key');
            if (!k) { if (!quiet) showToast('Hãy đặt mật khẩu sao lưu trước.', 'error'); return false; }
            renderStatus('Đang sao lưu…');
            const body = await encrypt(await collect(), k.key, k.salt), folder = await folderId(), files = await listDrive(folder), name = `ThuKy ${getOffsetDateISO(0)}.tkbak`;
            const old = files.find(f => f.name === name), form = '----thuky' + Math.random().toString(36).slice(2);
            const multi = `--${form}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(old ? { name } : { name, parents: [folder] })}\r\n--${form}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${form}--`;
            const res = await (await api(`${UP}/files${old ? '/' + old.id : ''}?uploadType=multipart&fields=id,size`, { method: old ? 'PATCH' : 'POST', headers: { 'Content-Type': `multipart/related; boundary=${form}` }, body: multi })).json();
            if (Number(res.size) !== new TextEncoder().encode(body).length) throw new Error('File trên Drive không khớp, sẽ thử lại');
            for (const f of files.filter(x => /^ThuKy \d{4}-\d{2}-\d{2}\.tkbak$/.test(x.name) && x.name !== name).slice(KEEP_DRIVE - 1)) await api(`${API}/files/${f.id}`, { method: 'DELETE' });
            await kvSet('last', { at: Date.now() }); lastAt = Date.now();
            if (!quiet) showToast('Đã sao lưu lên Google Drive.', 'success');
            return true;
        } catch (e) {
            await kvSet('error', e.message);
            if (!quiet) showToast('Chưa sao lưu được: ' + e.message, 'error', e.auth ? { label: 'Đăng nhập', fn: () => ThuKySync.connect(true) } : null);
            return false;
        } finally { busy = false; renderStatus(); }
    }
    // Gọi khi vừa có phiên Google: tối đa mỗi 6 giờ một lần
    async function auto() {
        if (!settings.driveBackup || !window.ThuKySync?.driveToken) return;
        const last = await kvGet('last');
        if (!last || Date.now() - last.at > 6 * 3600e3) await backupNow({ quiet: true });
    }
    async function enable() {
        const el = document.getElementById('set-vault-pass'), el2 = document.getElementById('set-vault-pass2');
        const has = await kvGet('key');
        if (!has || el.value) {
            if (el.value.length < 8) return showToast('Mật khẩu sao lưu cần ít nhất 8 ký tự.', 'error');
            if (el.value !== el2.value) return showToast('Hai ô mật khẩu chưa giống nhau.', 'error');
            const salt = crypto.getRandomValues(new Uint8Array(16));
            await kvSet('key', { key: await deriveKey(el.value, salt), salt });   // chỉ giữ khóa không xuất ra được, không giữ mật khẩu
            el.value = el2.value = '';
        }
        settings.driveBackup = true; saveAllData(); renderStatus();
        if (window.ThuKySync.driveToken) return backupNow();
        showToast('Đã đặt mật khẩu. Bước cuối: cho phép Thư Ký lưu file vào Drive.', 'info', { label: 'Đăng nhập', fn: () => ThuKySync.connect(true) });
    }
    function disable() { settings.driveBackup = false; saveAllData(); renderStatus(); showToast('Đã tắt sao lưu Drive. Các bản đã có vẫn nằm trên Drive.', 'info'); }
    async function openRestore() {
        const box = document.getElementById('vault-list');
        box.classList.remove('hidden'); box.textContent = 'Đang tìm bản sao lưu…';
        const local = (await all('snaps')).sort((a, b) => b.day.localeCompare(a.day));
        let files = [], note = '';
        try { files = await listDrive(await folderId()); } catch (e) { note = 'Drive: ' + e.message + (e.auth ? '. Bấm "Kết nối Google" ở trên rồi mở lại.' : ''); }
        const row = (label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'w-full text-left px-3 py-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-semibold'; b.textContent = label; b.onclick = fn; box.appendChild(b); };
        box.textContent = note;
        files.slice(0, 10).forEach(f => row(`☁️ ${f.name.replace('.tkbak', '')}`, () => fromDrive(f)));
        local.slice(0, 7).forEach(s => row(`📱 Trên máy ${fmtDateVN(s.day.slice(0, 10))}${s.day.slice(10)} (${s.workspace.tasks.length} việc, ${s.workspace.events.length} lịch, ${s.workspace.notes.length} ghi chú)`, () => doRestore(s)));
        if (!files.length && !local.length) box.append(' Chưa có bản sao lưu nào.');
    }
    async function fromDrive(f) {
        const pass = document.getElementById('set-vault-pass').value;
        if (!pass) return showToast('Gõ mật khẩu sao lưu vào ô phía trên rồi chọn lại bản này.', 'info');
        try { const text = await (await api(`${API}/files/${f.id}?alt=media`)).text(); await doRestore(await decrypt(text, pass)); document.getElementById('set-vault-pass').value = ''; }
        catch (e) { showToast(e.message, 'error'); }
    }
    async function doRestore(data) {
        try {
            const undoData = await restore(data);
            closeModal('settings-modal');
            showToast('Đã khôi phục dữ liệu.', 'success', { label: 'Hoàn tác', fn: () => restore(undoData).then(() => showToast('Đã hoàn tác khôi phục.', 'info')) });
        } catch (e) { showToast(e.message, 'error'); }
    }
    async function renderStatus(text) {
        const el = document.getElementById('set-vault-status');
        if (!el) return;
        if (text) { el.textContent = text; return; }
        const last = await kvGet('last').catch(() => null), n = (await all('chat').catch(() => [])).length;
        el.textContent = `${settings.driveBackup ? 'Đang bật' : 'Chưa bật sao lưu Drive'} • ${last ? 'Bản mới nhất: ' + new Date(last.at).toLocaleString('vi-VN') : 'chưa có bản nào trên Drive'} • ${n} tin nhắn lưu trên máy`;
    }
    async function init() {
        try {
            if (!await kvGet('imported')) { await archiveMany(chatHistory); await kvSet('imported', 1); }
            else await archiveMany(chatHistory.filter(m => !m.id));
            await dailySnap(true);
            lastAt = (await kvGet('last'))?.at || 0; ThuKyPlanner.renderCard();
        } catch (e) { console.warn('Kho dữ liệu chưa sẵn sàng:', e); }
    }
    /** Cần nhắc sao lưu không? 'off' chưa bật · 'old' bản gần nhất quá 8 ngày · '' ổn hoặc chưa tới lúc nhắc */
    function needBackup() {
        const now = Date.now(); if (tasks.length + events.length + notes.length + delegations.length < 3) return '';
        if ((settings.backupSnooze || 0) > now || now - (settings.lastExportAt || 0) < 7 * 864e5) return '';
        return !settings.driveBackup ? 'off' : now - lastAt > 8 * 864e5 ? 'old' : '';
    }
    window.ThuKyVault = { needBackup, get lastAt() { return lastAt; }, init, archive, older, collect, restore, dailySnap, wipe, putBack, encrypt, decrypt, deriveKey, backupNow, auto, enable, disable, openRestore, renderStatus };
})();
