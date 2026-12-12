/*!
 * Thư Ký — Đồng bộ Google Calendar (Phase 1a: đẩy lịch họp & hạn chót lên lịch phụ "Thư Ký")
 *
 * Thiết kế (Council 2026-12-12, design.md):
 *  - Schema v3: mỗi bản ghi tự có modifiedAt (đồng hồ lai) + deviceId, xóa → tombstone.
 *  - Outbox: bản ghi đổi → gcalPending=true; đẩy khi có token (không bao giờ thất bại âm thầm).
 *  - OAuth: Google Identity Services token client, scope calendar.app.created
 *    (chỉ đụng tới lịch do app tạo — không đọc/sửa lịch chính). Token CHỈ nằm trong RAM.
 *  - Id sự kiện tất định (idempotent): tạo lại không bao giờ sinh bản trùng.
 *  - Việc nhạy cảm (T3) → tiêu đề che: bí danh do người dùng đặt, hoặc "Việc #xxxx".
 *
 * Phụ thuộc biến toàn cục của index.html: tasks, events, notes, delegations, contacts,
 * settings, persistLocal, showToast, openSettingsModal, lucide.
 */
(function () {
    'use strict';

    const META_KEY = 'thuky_sync_meta_v3';
    const DATA_KEY = 'thuky_workspace_v2';
    const SCOPE = 'https://www.googleapis.com/auth/calendar.app.created';
    const API = 'https://www.googleapis.com/calendar/v3';
    const TZ = 'Asia/Ho_Chi_Minh';
    const CAL_NAME = 'Thư Ký';
    const STAMP_FIELDS = new Set(['modifiedAt', 'deviceId', 'gcal', 'gcalPending', 'gcalError']);
    const TOMBSTONE_TTL_MS = 90 * 24 * 3600 * 1000;
    const T3_PATTERN = /(\bMST\b|tờ trình|hạn mức|\bTSBĐ\b|\bCIC\b|dư nợ|giải ngân|khoản vay|hồ sơ vay|\b\d{10}(-\d{3})?\b|\b\d{12}\b|\b\d{9,16}\b|\d+([.,]\d+)?\s?(tỷ|triệu|tr\b|VND|vnđ))/i;

    let meta = null;
    const baseline = new Map();   // "coll:id" → hash nội dung lần lưu trước
    const pushed = new Set();     // "coll:id" đã từng có sự kiện trên Google
    let token = null, tokenExp = 0, tokenClient = null, tokenClientFor = '', gisPromise = null;
    let state = 'off';            // off | ok | syncing | pending | needs_auth | error
    let flushing = false, flushTimer = null, lastError = '', authToastShown = false;

    // ---------- tiện ích ----------
    const nowISO = () => new Date().toISOString();
    const pad2 = n => String(n).padStart(2, '0');
    function uuid() {
        if (crypto.randomUUID) return crypto.randomUUID();
        const b = crypto.getRandomValues(new Uint8Array(16));
        return Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
    }
    function loadMeta() { try { return JSON.parse(localStorage.getItem(META_KEY)) || null; } catch (e) { return null; } }
    function saveMeta() { try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch (e) { /* đầy bộ nhớ: bỏ qua */ } }
    function collections() { return { tasks, events, notes, delegations, contacts }; }
    function stableHash(rec) {
        const o = {};
        Object.keys(rec).sort().forEach(k => { if (!STAMP_FIELDS.has(k)) o[k] = rec[k]; });
        return JSON.stringify(o);
    }
    // Đồng hồ lai: không bao giờ lùi, chống máy chạy sai giờ "thắng" mọi lần
    function hybridNow() {
        const t = Math.max(Date.now(), (meta.clock || 0) + 1);
        meta.clock = t;
        return new Date(t).toISOString();
    }
    function hexOf(str) { return Array.from(new TextEncoder().encode(str), b => b.toString(16).padStart(2, '0')).join(''); }
    // Id sự kiện Google phải thuộc bảng base32hex (a–v, 0–9): chuỗi hex luôn hợp lệ
    function eventIdFor(key) { return 'tk' + hexOf(key); }
    // Client ID OAuth của app (không phải bí mật — Google công khai nó trên trang đăng nhập)
    const DEFAULT_CLIENT_ID = '856627698523-lbdqrk8i5ms9drdf5b2ju5669kjiei9s.apps.googleusercontent.com';
    function clientId() { return (settings.gcalClientId || '').trim() || DEFAULT_CLIENT_ID; }
    function enabled() { return !!settings.gcalPush && !!clientId(); }
    function tokenValid() { return !!token && Date.now() < tokenExp; }

    function isPushTarget(coll, rec) {
        if (coll === 'events') return !!(rec.date && rec.time);
        if (coll === 'tasks') return !!rec.dueDate && rec.status !== 'done';
        if (coll === 'delegations') return settings.gcalDelegations !== false && !!rec.dueDate && rec.status !== 'done';
        return false;
    }
    function isT3(rec) { return !!rec.isConfidential || T3_PATTERN.test(`${rec.title || ''} ${rec.location || ''}`); }
    function shortId(id) { return String(id).replace(/[^a-z0-9]/gi, '').slice(-4).toUpperCase(); }

    // ---------- Schema v3 & outbox ----------
    function migrateIfNeeded() {
        if (meta && meta.schemaVersion === 3) return;
        try {
            const raw = localStorage.getItem(DATA_KEY);
            if (raw) localStorage.setItem('thuky_backup_v2_' + Date.now(), raw); // sao lưu trước khi nâng cấp
        } catch (e) { /* bỏ qua */ }
        meta = { schemaVersion: 3, deviceId: uuid(), calendarId: '', tombstones: [], clock: 0, consented: false, migratedAt: nowISO() };
        const stamp = nowISO();
        Object.values(collections()).forEach(arr => arr.forEach(rec => {
            if (!rec || !rec.id) return;
            if (!rec.createdAt) rec.createdAt = stamp;
            if (!rec.modifiedAt) rec.modifiedAt = stamp;
            if (!rec.deviceId) rec.deviceId = meta.deviceId;
        }));
        saveMeta();
        persistLocal();
    }

    function rebuildBaseline() {
        baseline.clear(); pushed.clear();
        Object.entries(collections()).forEach(([coll, arr]) => arr.forEach(rec => {
            if (!rec || !rec.id) return;
            const key = coll + ':' + rec.id;
            baseline.set(key, stableHash(rec));
            if (rec.gcal) pushed.add(key);
        }));
    }

    // Gọi mỗi lần app lưu dữ liệu: gắn tem thay đổi, sinh tombstone, xếp hàng đẩy lên Google
    function onSave() {
        if (!meta) return;
        const seen = new Set();
        let changed = false;
        Object.entries(collections()).forEach(([coll, arr]) => arr.forEach(rec => {
            if (!rec || !rec.id) return;
            const key = coll + ':' + rec.id;
            seen.add(key);
            const h = stableHash(rec);
            if (baseline.get(key) !== h) {
                rec.modifiedAt = hybridNow();
                rec.deviceId = meta.deviceId;
                if (!rec.createdAt) rec.createdAt = rec.modifiedAt;
                if (coll === 'tasks' || coll === 'events' || coll === 'delegations') rec.gcalPending = true;
                baseline.set(key, h);
                // Bản ghi "sống lại" (Hoàn tác) → hủy lệnh xóa đang chờ
                meta.tombstones = meta.tombstones.filter(t => t.key !== key);
                changed = true;
            }
            if (rec.gcal) pushed.add(key);
        }));
        [...baseline.keys()].forEach(key => {
            if (seen.has(key)) return;
            baseline.delete(key);
            const wasPushed = pushed.has(key);
            pushed.delete(key);
            if (!meta.tombstones.some(t => t.key === key)) {
                meta.tombstones.push({ key, deletedAt: hybridNow(), deviceId: meta.deviceId, pending: wasPushed });
            }
            changed = true;
        });
        const cutoff = Date.now() - TOMBSTONE_TTL_MS;
        meta.tombstones = meta.tombstones.filter(t => t.pending || Date.parse(t.deletedAt) > cutoff);
        if (changed) { saveMeta(); scheduleFlush(); }
        renderChip();
    }

    function pendingCount() {
        let n = 0;
        events.forEach(e => { if (e.gcalPending) n++; });
        tasks.forEach(t => { if (t.gcalPending && (t.gcal || isPushTarget('tasks', t))) n++; });
        delegations.forEach(d => { if (d.gcalPending && (d.gcal || isPushTarget('delegations', d))) n++; });
        n += (meta?.tombstones || []).filter(t => t.pending).length;
        return n;
    }

    // ---------- Google Identity Services ----------
    function loadGIS() {
        if (window.google?.accounts?.oauth2) return Promise.resolve();
        if (gisPromise) return gisPromise;
        gisPromise = new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = 'https://accounts.google.com/gsi/client';
            s.async = true;
            s.onload = () => resolve();
            s.onerror = () => { gisPromise = null; reject(new Error('Không tải được Google Sign-In')); };
            document.head.appendChild(s);
        });
        return gisPromise;
    }

    function getTokenClient() {
        const cid = clientId();
        if (!window.google?.accounts?.oauth2 || !cid) return null;
        if (tokenClient && tokenClientFor === cid) return tokenClient;
        tokenClient = google.accounts.oauth2.initTokenClient({
            client_id: cid,
            scope: SCOPE,
            callback: onToken,
            error_callback: err => {
                setState(pendingCount() ? 'needs_auth' : 'off');
                if (err && err.type === 'popup_closed') return;
                showToast('Không mở được cửa sổ đăng nhập Google. Kiểm tra trình duyệt có chặn popup không.', 'error');
            }
        });
        tokenClientFor = cid;
        return tokenClient;
    }

    // PHẢI gọi trực tiếp từ một lần chạm của người dùng (trình duyệt chặn popup nếu không)
    function connect() {
        const cid = clientId();
        if (!cid) {
            showToast('Chưa nhập Google OAuth Client ID — mở Cài đặt.', 'error', { label: 'Cài đặt', fn: openSettingsModal });
            return;
        }
        const client = getTokenClient();
        if (!client) {
            showToast('Đang tải Google Sign-In… chạm lại sau 1–2 giây.', 'info');
            loadGIS().catch(e => showToast(e.message, 'error'));
            return;
        }
        client.requestAccessToken({ prompt: meta.consented ? '' : 'consent' });
    }

    function onToken(resp) {
        if (!resp || resp.error) {
            showToast('Đăng nhập Google thất bại: ' + (resp?.error_description || resp?.error || 'không rõ'), 'error');
            setState(pendingCount() ? 'needs_auth' : 'off');
            return;
        }
        if (google.accounts.oauth2.hasGrantedAllScopes && !google.accounts.oauth2.hasGrantedAllScopes(resp, SCOPE)) {
            showToast('Cần cấp quyền "Lịch do Thư Ký tạo" để đồng bộ. Hãy kết nối lại và tick quyền.', 'error');
            return;
        }
        token = resp.access_token;
        tokenExp = Date.now() + Math.max(60, (Number(resp.expires_in) || 3600) - 60) * 1000;
        authToastShown = false;
        meta.consented = true;
        if (!settings.gcalPush) {
            settings.gcalPush = true;
            // Lần đầu bật: xếp hàng toàn bộ lịch họp & hạn chót hiện có
            events.forEach(e => { e.gcalPending = true; });
            tasks.forEach(t => { if (isPushTarget('tasks', t)) t.gcalPending = true; });
            delegations.forEach(d => { if (isPushTarget('delegations', d)) d.gcalPending = true; });
            persistLocal();
        }
        saveMeta();
        showToast('Đã kết nối Google Calendar!', 'success');
        flush();
    }

    function disconnect() {
        try { if (token && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(token, () => {}); } catch (e) { /* bỏ qua */ }
        token = null; tokenExp = 0;
        settings.gcalPush = false;
        persistLocal();
        setState('off');
        showToast('Đã ngắt kết nối Google Calendar. Lịch "Thư Ký" trên Google vẫn giữ nguyên.', 'info');
    }

    // ---------- Calendar REST ----------
    async function gapi(method, path, body, allow = []) {
        let res;
        try {
            res = await fetch(API + path, {
                method,
                headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
                body: body ? JSON.stringify(body) : undefined
            });
        } catch (e) {
            throw Object.assign(new Error('Mất kết nối mạng'), { code: 0 });
        }
        if (res.status === 401) { token = null; throw Object.assign(new Error('Phiên đăng nhập Google đã hết hạn'), { code: 401 }); }
        if (!res.ok && !allow.includes(res.status)) {
            let msg = '';
            try { msg = (await res.json())?.error?.message || ''; } catch (e) { /* bỏ qua */ }
            throw Object.assign(new Error(msg || 'HTTP ' + res.status), { code: res.status });
        }
        let data = null;
        if (res.status !== 204) { try { data = await res.json(); } catch (e) { /* rỗng */ } }
        return { status: res.status, data };
    }

    async function ensureCalendar() {
        if (meta.calendarId) return meta.calendarId;
        // Máy thứ hai: tìm lại lịch "Thư Ký" đã tạo trước đó (nếu Google cho liệt kê)
        try {
            const r = await gapi('GET', '/users/me/calendarList?minAccessRole=owner&maxResults=250', null, [403]);
            const found = (r.data?.items || []).find(c => c.summary === CAL_NAME);
            if (found) { meta.calendarId = found.id; saveMeta(); return found.id; }
        } catch (e) { if (e.code === 401 || e.code === 0) throw e; }
        const r = await gapi('POST', '/calendars', {
            summary: CAL_NAME,
            description: 'Lịch do app Thư Ký tạo: lịch họp và hạn chót công việc (để điện thoại nhắc cả khi app đóng).',
            timeZone: TZ
        });
        meta.calendarId = r.data.id;
        saveMeta();
        return meta.calendarId;
    }

    function localDateTime(date, time, addMin = 0) {
        const [y, m, d] = date.split('-').map(Number);
        const [hh, mm] = (time || '08:30').split(':').map(Number);
        const dt = new Date(y, m - 1, d, hh, mm + addMin, 0);
        return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}T${pad2(dt.getHours())}:${pad2(dt.getMinutes())}:00`;
    }
    function timeFromDeadline(text) {
        const m = String(text || '').match(/(\d{1,2})\s*(?::|h|giờ)\s*(\d{2})?/i);
        if (!m) return '';
        const hh = Math.min(23, parseInt(m[1], 10)), mm = Math.min(59, parseInt(m[2] || '0', 10));
        return `${pad2(hh)}:${pad2(mm)}`;
    }
    function appLink() { return location.origin + location.pathname; }

    function buildBody(coll, rec, key) {
        const t3 = isT3(rec);
        const alias = (rec.calendarAlias || '').trim();
        const desc = `Mở trong Thư Ký: ${appLink()}`;
        const common = {
            id: eventIdFor(key),
            status: 'confirmed',
            description: desc,
            extendedProperties: { private: { thukyId: key, app: 'thuky' } },
            reminders: { useDefault: false, overrides: [] }
        };
        if (coll === 'events') {
            const dur = Math.max(15, parseInt(rec.duration, 10) || 60);
            return {
                ...common,
                summary: t3 ? (alias || `Lịch #${shortId(rec.id)}`) : rec.title,
                location: t3 ? '' : (rec.location || ''),
                start: { dateTime: localDateTime(rec.date, rec.time, 0), timeZone: TZ },
                end: { dateTime: localDateTime(rec.date, rec.time, dur), timeZone: TZ },
                reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: Number(settings.gcalReminderMin) || 15 }] }
            };
        }
        if (coll === 'delegations') {
            // Nhắc đôn đốc việc đã giao: 08:30 ngày đến hạn, nhắc trước 1 ngày và đúng giờ
            const who = rec.assignee ? `@${rec.assignee}` : 'Việc giao';
            return {
                ...common,
                summary: `📌 ${who}: ` + (t3 ? (alias || `Việc giao #${shortId(rec.id)}`) : rec.title),
                start: { dateTime: localDateTime(rec.dueDate, '08:30', 0), timeZone: TZ },
                end: { dateTime: localDateTime(rec.dueDate, '08:30', 15), timeZone: TZ },
                reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 0 }, { method: 'popup', minutes: 1440 }] }
            };
        }
        const time = timeFromDeadline(rec.deadline) || '08:30';
        return {
            ...common,
            summary: '⏰ Hạn: ' + (t3 ? (alias || `Việc #${shortId(rec.id)}`) : rec.title),
            start: { dateTime: localDateTime(rec.dueDate, time, 0), timeZone: TZ },
            end: { dateTime: localDateTime(rec.dueDate, time, 15), timeZone: TZ },
            reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 0 }, { method: 'popup', minutes: Number(settings.gcalTaskLeadMin) || 60 }] }
        };
    }

    async function upsert(coll, rec, retryCalendar = true) {
        const key = coll + ':' + rec.id;
        const cid = await ensureCalendar();
        const body = buildBody(coll, rec, key);
        const eid = body.id;
        const base = `/calendars/${encodeURIComponent(cid)}/events`;
        let r;
        if (!rec.gcal) {
            r = await gapi('POST', base, body, [404, 409]);
            if (r.status === 409) r = await gapi('PUT', `${base}/${eid}`, body, [404]);   // đã tồn tại (tạo lặp) → cập nhật
        } else {
            r = await gapi('PUT', `${base}/${eid}`, body, [404]);
            if (r.status === 404 && rec.gcal.calendarId === cid) r = await gapi('POST', base, body, [404, 409]);
        }
        if (r.status === 404) {
            // Lịch "Thư Ký" đã bị xóa trên Google → tạo lại một lần
            if (!retryCalendar) throw Object.assign(new Error('Không tìm thấy lịch "Thư Ký"'), { code: 404 });
            meta.calendarId = ''; saveMeta();
            delete rec.gcal;
            return upsert(coll, rec, false);
        }
        rec.gcal = { calendarId: cid, eventId: eid, etag: r.data?.etag || '', updated: r.data?.updated || '' };
        pushed.add(key);
    }

    async function removeRemote(key) {
        const cid = meta.calendarId;
        if (!cid) return;
        await gapi('DELETE', `/calendars/${encodeURIComponent(cid)}/events/${eventIdFor(key)}`, null, [404, 410]);
    }

    // ---------- Vòng đồng bộ ----------
    function scheduleFlush(delay = 1200) {
        if (!enabled()) return;
        clearTimeout(flushTimer);
        flushTimer = setTimeout(() => flush(), delay);
    }

    async function flush() {
        if (!meta || !enabled() || flushing) { renderChip(); return; }
        if (!pendingCount()) { setState('ok'); return; }
        if (!tokenValid()) {
            setState('needs_auth');
            if (!authToastShown) {
                authToastShown = true;
                showToast(`Có ${pendingCount()} mục chưa đẩy lên Google Calendar — cần đăng nhập lại.`, 'info', { label: 'Đăng nhập', fn: connect });
            }
            return;
        }
        flushing = true;
        setState('syncing');
        let fatal = null;
        try {
            const jobs = [];
            events.forEach(e => { if (e.gcalPending) jobs.push(['events', e]); });
            tasks.forEach(t => { if (t.gcalPending) jobs.push(['tasks', t]); });
            delegations.forEach(d => { if (d.gcalPending) jobs.push(['delegations', d]); });
            for (const [coll, rec] of jobs) {
                try {
                    if (isPushTarget(coll, rec)) {
                        await upsert(coll, rec);
                    } else if (rec.gcal) {
                        await removeRemote(coll + ':' + rec.id);   // hoàn thành / bỏ ngày hạn → gỡ khỏi lịch
                        delete rec.gcal;
                        pushed.delete(coll + ':' + rec.id);
                    }
                    rec.gcalPending = false;
                    delete rec.gcalError;
                } catch (e) {
                    if (e.code === 401 || e.code === 0 || e.code === 429 || e.code >= 500) throw e;
                    rec.gcalError = e.message;   // lỗi riêng bản ghi: ghi lại, đi tiếp
                    rec.gcalPending = false;
                }
            }
            for (const t of meta.tombstones.filter(x => x.pending)) {
                await removeRemote(t.key);
                t.pending = false;
            }
            meta.lastSyncAt = nowISO();
        } catch (e) {
            fatal = e;
        } finally {
            flushing = false;
            saveMeta();
            persistLocal();
        }
        if (!fatal) { lastError = ''; setState(pendingCount() ? 'pending' : 'ok'); return; }
        if (fatal.code === 401) {
            setState('needs_auth');
            if (!authToastShown) { authToastShown = true; showToast('Phiên Google đã hết hạn — chạm để đăng nhập lại.', 'info', { label: 'Đăng nhập', fn: connect }); }
        } else {
            lastError = fatal.message;
            setState('error');
        }
    }

    // ---------- Giao diện trạng thái ----------
    // Tự đăng nhập lại khi có mục chờ: Google chỉ cho mở cửa sổ đăng nhập sau một lần chạm của người dùng,
    // nên gắn vào lần chạm kế tiếp bất kỳ (đã đồng ý quyền rồi thì cửa sổ tự đóng ngay). Tối đa 1 lần / 10 phút.
    let autoArmed = false, lastAutoAuth = 0;
    function armAutoReauth() {
        if (autoArmed || !meta?.consented || Date.now() - lastAutoAuth < 600e3) return;
        autoArmed = true;
        document.addEventListener('click', function handler(ev) {
            autoArmed = false;
            if (ev.target?.closest?.('#gcal-chip')) return; // chạm vào chip đã tự xử lý
            if (tokenValid() || !enabled() || !pendingCount()) return;
            lastAutoAuth = Date.now();
            const client = getTokenClient();
            if (client) client.requestAccessToken({ prompt: '' });
        }, { capture: true, once: true });
    }
    function setState(s) { state = s; if (s === 'needs_auth') armAutoReauth(); renderChip(); renderSettingsStatus(); }

    function renderChip() {
        const chip = document.getElementById('gcal-chip');
        if (!chip) return;
        if (!enabled()) { chip.classList.add('hidden'); return; }
        const n = pendingCount();
        let s = state;
        if (s === 'ok' && n) s = tokenValid() ? 'pending' : 'needs_auth';
        const view = {
            ok: ['✓ Lịch đã đồng bộ', 'bg-emerald-950/70 text-emerald-100 border-emerald-500/40'],
            syncing: ['⟳ Đang đồng bộ…', 'bg-sky-900/70 text-sky-100 border-sky-400/40'],
            pending: [`⏸ Chưa đồng bộ (${n})`, 'bg-amber-900/70 text-amber-100 border-amber-400/50'],
            needs_auth: [`⚠ Đăng nhập lại Google (${n})`, 'bg-amber-500 text-emerald-950 border-amber-300 animate-pulse'],
            error: ['⚠ Lỗi đồng bộ lịch', 'bg-rose-700 text-white border-rose-300'],
            off: [`⏸ Chưa đồng bộ (${n})`, 'bg-amber-900/70 text-amber-100 border-amber-400/50']
        }[s] || ['Lịch', ''];
        chip.textContent = view[0];
        chip.className = `inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${view[1]}`;
        chip.title = s === 'error' ? lastError : 'Đồng bộ với lịch "Thư Ký" trên Google Calendar';
    }

    function renderSettingsStatus() {
        const el = document.getElementById('set-gcal-status');
        if (!el) return;
        if (!clientId()) { el.textContent = 'Chưa nhập Client ID'; return; }
        if (!settings.gcalPush) { el.textContent = 'Chưa kết nối'; return; }
        const last = meta?.lastSyncAt ? new Date(meta.lastSyncAt).toLocaleString('vi-VN') : 'chưa có';
        el.textContent = `${tokenValid() ? 'Đang kết nối' : 'Cần đăng nhập lại'} • ${pendingCount()} mục chờ • Lần cuối: ${last}`;
    }

    function onChipClick() {
        if (state === 'error' && lastError) showToast('Lỗi Google Calendar: ' + lastError, 'error');
        if (!tokenValid()) connect(); else flush();
    }

    // Đổi số phút nhắc → đẩy lại toàn bộ sự kiện đã có trên Google
    function markAllPending() {
        events.forEach(e => { if (e.gcal) e.gcalPending = true; });
        tasks.forEach(t => { if (t.gcal) t.gcalPending = true; });
        delegations.forEach(d => { if (d.gcal) d.gcalPending = true; });
        persistLocal();
        scheduleFlush(300);
    }

    function init() {
        meta = loadMeta();
        migrateIfNeeded();
        rebuildBaseline();
        if (enabled() && !meta.delegationsQueued) {
            // v3.3: việc đã giao cũng lên lịch → xếp hàng các việc giao đang mở một lần
            delegations.forEach(d => { if (isPushTarget('delegations', d)) d.gcalPending = true; });
            meta.delegationsQueued = true; saveMeta(); persistLocal();
        } else if (!enabled() && meta && !meta.delegationsQueued) { meta.delegationsQueued = true; saveMeta(); }
        if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
        if (clientId()) loadGIS().catch(() => {});
        document.addEventListener('visibilitychange', () => { if (!document.hidden) flush(); });
        window.addEventListener('online', () => flush());
        setState(enabled() ? (pendingCount() ? 'needs_auth' : 'ok') : 'off');
    }

    window.ThuKySync = {
        init, onSave, connect, disconnect, flush, markAllPending, onChipClick, loadGIS,
        renderSettingsStatus, pendingCount, isT3,
        get state() { return state; },
        get meta() { return meta; },
        _eventIdFor: eventIdFor, _buildBody: buildBody
    };
})();
