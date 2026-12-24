/*!
 * Thư Ký — Đồng bộ Google Calendar (Phase 1a: đẩy lịch họp & hạn chót lên lịch phụ "Thư Ký")
 *
 * Thiết kế (Council 2026-12-12, design.md):
 *  - Schema v3: mỗi bản ghi tự có modifiedAt (đồng hồ lai) + deviceId, xóa → tombstone.
 *  - Outbox: bản ghi đổi → gcalPending=true; đẩy khi có token (không bao giờ thất bại âm thầm).
 *  - OAuth: Google Identity Services token client, scope calendar.app.created
 *    (chỉ đụng tới lịch do app tạo). v6.9: nhớ phiên trong máy tới khi hết hạn, để mở lại app không phải đăng nhập.
 *  - v6.9: có kết nối vĩnh viễn (js/glink.js) thì mọi lệnh Calendar đi qua Apps Script của Sếp, không cần phiên.
 *  - v6.1: Sếp cho phép thì ĐỌC thêm lịch chính (calendar.events.owned.readonly). Các lịch đó mang dấu `gext`,
 *    nằm chung trong events nhưng chỉ đọc: không đẩy ngược lên Google, không sửa hay xóa từ app.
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
    const SESS_KEY = 'thuky_gsession', HINT_KEY = 'thuky_ghint';   // nằm ngoài dữ liệu làm việc nên không vào file sao lưu
    const SCOPE = 'https://www.googleapis.com/auth/calendar.app.created';
    const DRIVE = 'https://www.googleapis.com/auth/drive.file';   // chỉ xin khi bật sao lưu Drive; chỉ thấy file do app tạo
    const MAIN = 'https://www.googleapis.com/auth/calendar.events.owned.readonly';   // chỉ xem lịch của chính Sếp; chỉ xin khi Sếp chạm Cho phép
    const API = 'https://www.googleapis.com/calendar/v3';
    let mainOK = false, pulling = false, mainErr = '';
    let driveOK = false;
    const TZ = 'Asia/Ho_Chi_Minh';
    const CAL_NAME = 'Thư Ký';
    const STAMP_FIELDS = new Set(['modifiedAt', 'deviceId', 'gcal', 'gcalPending', 'gcalError']);
    const TOMBSTONE_TTL_MS = 90 * 24 * 3600 * 1000;
    const Core = window.ThuKyCore;   // nhận diện dữ liệu nhạy cảm & đọc giờ (js/core.js)

    let meta = null;
    const baseline = new Map();   // "coll:id" → hash nội dung lần lưu trước
    const pushed = new Map();     // "coll:id" đã từng có sự kiện trên Google → nằm ở lịch nào
    let token = null, tokenExp = 0, tokenClient = null, tokenClientFor = '', gisPromise = null;
    let state = 'off';            // off | ok | syncing | pending | needs_auth | error
    let flushing = false, flushTimer = null, lastError = '', authToastShown = false;
    let inFlight = '';            // khóa đang gửi lên Google
    let retryDelay = 0;           // giãn dần khi mạng lỗi / Google giới hạn tốc độ
    let calendarRecreated = false; // mỗi lượt đồng bộ chỉ tạo lại lịch tối đa một lần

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
    const lsGet = k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
    const lsPut = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) { /* bộ nhớ bị khóa */ } };
    let link = null, linkBad = '', linkBadAt = 0;       // kết nối vĩnh viễn; linkBad: lý do cầu nối hỏng, 10 phút sau tự thử lại
    const breakLink = why => { linkBad = why; linkBadAt = Date.now(); };
    const inTime = ms => typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? { signal: AbortSignal.timeout(ms) } : {};   // mạng treo (iPhone vừa ngủ dậy) thì bỏ, đừng chờ mãi
    const linked = () => !!link && !linkBad;
    let lookOnly = 0;                                   // lúc phát hiện đoạn mã chỉ được XEM lịch; khi đó ghi bằng phiên đăng nhập, đọc vẫn qua đoạn mã
    const NO_WRITE = /insufficient (authentication )?(scope|permission)|ACCESS_TOKEN_SCOPE/i;
    const linkWrites = () => linked() && !lookOnly;
    const popupValid = () => !!token && Date.now() < tokenExp;
    function tokenValid() { return linkWrites() || popupValid(); }   // có đường GHI lên Google
    function dropToken() { token = null; tokenExp = 0; mainOK = driveOK = false; lsPut(SESS_KEY, ''); }
    function restoreSession() {
        try {
            const s = JSON.parse(lsGet(SESS_KEY) || 'null'); if (!s) return;
            if (s.c !== clientId() || !(s.e > Date.now() + 30e3) || s.e > Date.now() + 2 * 3600e3) return lsPut(SESS_KEY, '');
            token = s.t; tokenExp = s.e; readScopes(s.s);
        } catch (e) { lsPut(SESS_KEY, ''); }
    }
    function readScopes(scope) { const l = String(scope || '').split(' '); driveOK = l.includes(DRIVE); mainOK = l.includes(MAIN); }
    // Biết trước Gmail thì cửa sổ Google không hỏi chọn tài khoản, tự đóng ngay
    const ask = prompt => ({ prompt, ...(lsGet(HINT_KEY) ? { login_hint: lsGet(HINT_KEY) } : {}) });

    function isPushTarget(coll, rec) {
        if (rec.gext) return false;
        if (coll === 'events') return !!(rec.date && (rec.time || rec.allDay));
        if (coll === 'tasks') return !!rec.dueDate && rec.status !== 'done';
        if (coll === 'delegations') return settings.gcalDelegations !== false && !!rec.dueDate && rec.status !== 'done';
        return false;
    }
    function isT3(rec) { return !!rec.isConfidential || Core.isSensitive(`${rec.title || ''} ${rec.location || ''}`); }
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
            if (!rec || !rec.id || rec.gext) return;
            const key = coll + ':' + rec.id;
            baseline.set(key, stableHash(rec));
            if (rec.gcal) pushed.set(key, rec.gcal.calendarId || '');
        }));
    }

    /** Ghi dấu xóa; đang nằm trên Google hoặc đang gửi dở thì xếp hàng gỡ khỏi Google */
    function bury(key, at) {
        const wasPushed = pushed.has(key) || inFlight === key, cal = pushed.get(key) || '';
        pushed.delete(key);
        if (!meta.tombstones.some(t => t.key === key)) meta.tombstones.push({ key, deletedAt: at, deviceId: meta.deviceId, pending: wasPushed, ...(cal ? { cal } : {}) });
    }

    // Gọi mỗi lần app lưu dữ liệu: gắn tem thay đổi, sinh tombstone, xếp hàng đẩy lên Google
    function onSave() {
        if (!meta) return;
        const seen = new Set();
        let changed = false;
        Object.entries(collections()).forEach(([coll, arr]) => arr.forEach(rec => {
            if (!rec || !rec.id || rec.gext) return;
            const key = coll + ':' + rec.id;
            seen.add(key);
            const h = stableHash(rec);
            if (baseline.get(key) !== h) {
                // Mục khôi phục từ bản sao lưu giữ nguyên giờ sửa cũ, để bản cũ không thắng bản mới của máy kia (js/twin.js)
                const imported = !baseline.has(key) && rec.modifiedAt && rec.deviceId && !meta.tombstones.some(t => t.key === key);
                if (!imported) { rec.modifiedAt = hybridNow(); rec.deviceId = meta.deviceId; }
                if (!rec.createdAt) rec.createdAt = rec.modifiedAt;
                if (coll === 'tasks' || coll === 'events' || coll === 'delegations') rec.gcalPending = true;
                baseline.set(key, stableHash(rec));   // tính lại sau khi thêm giờ tạo, kẻo lần lưu sau tưởng mục này vừa bị sửa
                // Bản ghi "sống lại" (Hoàn tác) → hủy lệnh xóa đang chờ
                meta.tombstones = meta.tombstones.filter(t => t.key !== key);
                changed = true;
            }
            if (rec.gcal) pushed.set(key, rec.gcal.calendarId || '');
        }));
        [...baseline.keys()].forEach(key => {
            if (seen.has(key)) return;
            baseline.delete(key);
            bury(key, hybridNow());
            changed = true;
        });
        const cutoff = Date.now() - TOMBSTONE_TTL_MS;
        meta.tombstones = meta.tombstones.filter(t => t.pending || Date.parse(t.deletedAt) > cutoff);
        if (changed) { saveMeta(); scheduleFlush(); sameTap(); }
        renderChip();
    }

    function pendingCount() {
        let n = 0;
        events.forEach(e => { if (e.gcalPending && !e.gext) n++; });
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
        const want = SCOPE + (settings.driveBackup ? ' ' + DRIVE : '') + (settings.readMainCal ? ' ' + MAIN : '');
        if (tokenClient && tokenClientFor === cid + want) return tokenClient;
        tokenClient = google.accounts.oauth2.initTokenClient({
            client_id: cid,
            scope: want,
            callback: onToken,
            error_callback: err => {
                const quiet = autoAsk; autoAsk = false;
                setState(pendingCount() ? 'needs_auth' : 'off');
                if (quiet || (err && err.type === 'popup_closed')) return;
                showToast('Không mở được cửa sổ đăng nhập Google. Kiểm tra trình duyệt có chặn popup không.', 'error');
            }
        });
        tokenClientFor = cid + want;
        return tokenClient;
    }

    // PHẢI gọi trực tiếp từ một lần chạm của người dùng (trình duyệt chặn popup nếu không)
    function connect(popup) {
        if (popup !== true && linkWrites()) { flush(); return showToast('Google Calendar đang kết nối vĩnh viễn, Sếp không cần đăng nhập.', 'success'); }
        autoAsk = false;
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
        client.requestAccessToken(ask(meta.consented ? '' : 'consent'));
    }

    function onToken(resp) {
        const quiet = autoAsk; autoAsk = false;
        if (!resp || resp.error) {
            if (!quiet) showToast('Đăng nhập Google thất bại: ' + (resp?.error_description || resp?.error || 'không rõ'), 'error');
            setState(pendingCount() ? 'needs_auth' : 'off');
            return;
        }
        if (google.accounts.oauth2.hasGrantedAllScopes && !google.accounts.oauth2.hasGrantedAllScopes(resp, SCOPE)) {
            meta.consented = false; saveMeta();   // lần sau Google phải hiện lại bảng chọn quyền
            showToast('Cần cấp quyền "Lịch do Thư Ký tạo" để đồng bộ. Hãy kết nối lại và tick quyền.', 'error');
            return;
        }
        token = resp.access_token;
        readScopes(resp.scope);
        if (settings.driveBackup && !driveOK) showToast('Chưa được phép lưu file vào Drive. Kết nối lại và tick quyền Google Drive.', 'error');
        if (settings.readMainCal && !mainOK && !linked()) { settings.readMainCal = false; persistLocal(); showToast('Google chưa cho em đọc lịch chính. Khi cần, Sếp bật lại trong Cài đặt và tick quyền xem lịch.', 'info'); }
        tokenExp = Date.now() + Math.max(60, (Number(resp.expires_in) || 3600) - 60) * 1000;
        lsPut(SESS_KEY, JSON.stringify({ t: token, e: tokenExp, s: resp.scope || '', c: clientId() }));
        authToastShown = false;
        meta.consented = true;
        turnOn();
        saveMeta();
        if (lookOnly) showToast('Em ghi lịch được rồi. Muốn khỏi đăng nhập lại mỗi giờ: trên máy tính vào Cài đặt, Kết nối vĩnh viễn, Cấp quyền ghi lịch.', 'success');
        else if (!quiet) showToast('Đã kết nối Google!', 'success');
        flush();
        window.ThuKyVault?.auto();
    }
    function turnOn() {
        if (!settings.gcalPush) {
            settings.gcalPush = true;
            // Lần đầu bật: xếp hàng toàn bộ lịch họp & hạn chót hiện có
            events.forEach(e => { if (!e.gext) e.gcalPending = true; });
            tasks.forEach(t => { if (isPushTarget('tasks', t)) t.gcalPending = true; });
            delegations.forEach(d => { if (isPushTarget('delegations', d)) d.gcalPending = true; });
            persistLocal();
        }
    }
    /** Bật hoặc bỏ kết nối vĩnh viễn */
    function useLink(l) {
        if (!l) window.ThuKyBell?.unlink();
        link = l || null; linkBad = ''; lookOnly = 0; window.ThuKyGLink?.save(link);
        if (!link) { setState(pendingCount() && !popupValid() ? 'needs_auth' : 'ok'); return showToast('Đã thôi kết nối vĩnh viễn. App quay lại cách đăng nhập Google.', 'info'); }
        turnOn(); authToastShown = false; retryDelay = 0;
        showToast('Đã kết nối vĩnh viễn. Từ nay lịch tự lên Google, không hỏi đăng nhập nữa.', 'success');
        flush(); renderSettingsStatus(); window.ThuKyTwin?.start();
    }

    function disconnect() {
        try { if (token && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(token, () => {}); } catch (e) { /* bỏ qua */ }
        window.ThuKyBell?.unlink(); dropToken(); lsPut(HINT_KEY, ''); link = null; linkBad = ''; lookOnly = 0; window.ThuKyGLink?.save(null);
        settings.gcalPush = false; settings.readMainCal = false; dropMain();
        persistLocal();
        setState('off');
        showToast('Đã ngắt kết nối Google Calendar. Lịch "Thư Ký" trên Google vẫn giữ nguyên.', 'info');
    }

    // ---------- Calendar REST ----------
    /** read: việc chỉ đọc, đi qua đoạn mã được cả khi đoạn mã chưa có quyền ghi */
    async function gapi(method, path, body, allow = [], read = false) {
        let res; const viaLink = linked() && (read || !lookOnly);
        if (viaLink) {
            try { const r = await window.ThuKyGLink.call(link, method, path, body); res = { ok: r.status < 400, status: r.status, json: async () => JSON.parse(r.text) }; }
            catch (e) { if (e.link) { breakLink(window.ThuKyGLink.explain(e)); renderSettingsStatus(); } throw e; }
        } else try {
            res = await fetch(API + path, {
                method,
                headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
                body: body ? JSON.stringify(body) : undefined, ...inTime(30e3)
            });
        } catch (e) {
            throw Object.assign(new Error('Mất kết nối mạng'), { code: 0 });
        }
        if (res.status === 401) { if (viaLink) breakLink('Google không nhận quyền của đoạn mã.'); else dropToken(); throw Object.assign(new Error('Phiên đăng nhập Google đã hết hạn'), { code: 401 }); }
        if (!res.ok && !allow.includes(res.status)) {
            let msg = '', reason = '';
            try { const err = (await res.json())?.error; msg = err?.message || ''; reason = err?.errors?.[0]?.reason || ''; } catch (e) { /* bỏ qua */ }
            if (res.status === 403 && NO_WRITE.test(msg) && !read) {   // thiếu quyền ghi: không phải lỗi của riêng mục nào, đổi đường khác chứ không bỏ mục
                if (viaLink) { lookOnly = Date.now(); renderSettingsStatus(); if (popupValid()) return gapi(method, path, body, allow); }
                else { dropToken(); meta.consented = false; saveMeta(); }
                throw Object.assign(new Error('Google chưa cho em ghi lịch'), { code: 401, noWrite: true });
            }
            const rateLimited = res.status === 429 || (res.status === 403 && /rateLimit|quotaExceeded/i.test(reason + ' ' + msg.replace(/\s+/g, '')));
            throw Object.assign(new Error(msg || 'HTTP ' + res.status), { code: res.status, rateLimited });
        }
        let data = null;
        if (res.status !== 204) { try { data = await res.json(); } catch (e) { if (/^(Abort|Timeout)Error$/.test(e?.name)) throw Object.assign(new Error('Mất kết nối mạng'), { code: 0 }); /* còn lại: rỗng */ } }
        return { status: res.status, data };
    }

    /** Kết nối vĩnh viễn đang hỏng thì không biết chắc lịch còn hay mất: chờ nối lại, đừng tạo lịch mới kẻo thành hai lịch */
    const notBlind = () => { if (link && linkBad) throw Object.assign(new Error('Kết nối vĩnh viễn đang trục trặc, em chờ nối lại rồi ghi tiếp'), { code: 0 }); };
    async function ensureCalendar() {
        if (meta.calendarId) return meta.calendarId; notBlind();
        // Máy thứ hai: tìm lại lịch "Thư Ký" đã tạo trước đó (nếu Google cho liệt kê)
        try {
            const r = await gapi('GET', '/users/me/calendarList?minAccessRole=owner&maxResults=250', null, [403], true);
            const found = (r.data?.items || []).find(c => c.summary === CAL_NAME);
            if (found) { meta.calendarId = found.id; saveMeta(); return found.id; }
            if (r.status !== 403 && !r.data) throw Object.assign(new Error('Google chưa trả danh sách lịch'), { code: 503 });
        } catch (e) { if (e.code !== 400 && e.code !== 404) throw e; }   // chưa hỏi được thì chờ, đừng tạo thêm một lịch Thư Ký nữa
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
    function timeFromDeadline(text) { return Core.timeInText(text); }
    function appLink() { return location.origin + location.pathname; }

    const popups = list => ({ useDefault: false, overrides: list.slice(0, 5).map(minutes => ({ method: 'popup', minutes })) });   // Google nhận tối đa 5 mốc
    const R = () => window.ThuKyRemind;
    /** Sự kiện phụ "Nhắc lại" cho việc có giờ: Google chỉ nhắc được trước hoặc đúng giờ, nên quá giờ phải là một sự kiện riêng. Gỡ khi việc xong */
    const againKey = key => key + ':again';
    function buildAgain(rec, key) {
        const who = key.startsWith('delegations:'), nag = R().nagAfter(settings.nagMin), time = timeFromDeadline(rec.deadline), iso = x => { const d = new Date(x); return [`${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`, `${pad2(d.getHours())}:${pad2(d.getMinutes())}`]; };
        const own = R().repeats(who ? 'D' : 'T', rec).map(x => x.at).filter(x => x > Date.now()).sort((a, b) => a - b).slice(0, 5);
        if (own.length) {   // Sếp hẹn nhắc lại, hoặc nhắc lặp: một sự kiện đặt ở lần cuối, các lần trước là mốc báo trước của nó
            const last = own[own.length - 1], [d, t] = iso(last), name = isT3(rec) ? ((rec.calendarAlias || '').trim() || `Việc #${shortId(rec.id)}`) : rec.title;
            return {
                id: eventIdFor(againKey(key)), status: 'confirmed', transparency: 'transparent', summary: who ? `📌 Hỏi lại ${isT3(rec) ? 'việc giao' : '@' + rec.assignee}: ${name}` : `🔁 Nhắc lại: ${name}`,
                description: `Đánh dấu xong trong Thư Ký thì nhắc này tự mất: ${appLink()}`, extendedProperties: { private: { thukyId: againKey(key), app: 'thuky' } },
                start: { dateTime: localDateTime(d, t, 0), timeZone: TZ }, end: { dateTime: localDateTime(d, t, 15), timeZone: TZ }, reminders: popups(own.map(x => Math.round((last - x) / 60000)))
            };
        }
        if (who || rec.quiet || rec.loop || !nag || !time || !rec.dueDate) return null;
        const [y, m, d] = rec.dueDate.split('-').map(Number), [hh, mm] = time.split(':').map(Number); if (new Date(y, m - 1, d, hh, mm + nag) <= new Date()) return null;
        return {
            id: eventIdFor(againKey(key)), status: 'confirmed', transparency: 'transparent',
            summary: `🔁 Nhắc lại: ${isT3(rec) ? ((rec.calendarAlias || '').trim() || `Việc #${shortId(rec.id)}`) : rec.title} (nếu chưa xong)`,
            description: `Hẹn ${time}. Đánh dấu xong trong Thư Ký thì nhắc này tự mất: ${appLink()}`,
            extendedProperties: { private: { thukyId: againKey(key), app: 'thuky' } },
            start: { dateTime: localDateTime(rec.dueDate, time, nag), timeZone: TZ }, end: { dateTime: localDateTime(rec.dueDate, time, nag + 15), timeZone: TZ }, reminders: popups([0])
        };
    }
    /** was: true = đang có sự kiện phụ, false = chắc chắn không có, còn lại = chưa rõ (máy kia ghi) */
    async function syncAgain(rec, key, base, was) {
        const body = buildAgain(rec, key), url = `${base}/${eventIdFor(againKey(key))}`;
        if (!body) { if (was !== false) await gapi('DELETE', url, null, [404, 410]); return false; }
        let r = was ? await gapi('PUT', url, body, [404, 410]) : null;
        if (!r || r.status !== 200) r = await gapi('POST', base, body, [409]);
        if (r.status === 409) await gapi('PUT', url, body);
        return true;
    }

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
        if (coll === 'events' && rec.allDay) {   // Google tính ngày kết thúc là ngày hôm sau; nhắc 20:00 tối hôm trước
            const [y, m, d] = Core.lastDay(rec).split('-').map(Number), end = new Date(y, m - 1, d + 1);
            return {
                ...common,
                summary: t3 ? (alias || `Lịch #${shortId(rec.id)}`) : rec.title,
                location: t3 ? '' : (rec.location || ''),
                start: { date: rec.date }, end: { date: `${end.getFullYear()}-${pad2(end.getMonth() + 1)}-${pad2(end.getDate())}` },
                reminders: popups(R().leads(rec))
            };
        }
        if (coll === 'events') {
            const dur = Math.max(15, parseInt(rec.duration, 10) || 60), go = R().leaveAt(rec);
            return {
                ...common,
                summary: (t3 ? (alias || `Lịch #${shortId(rec.id)}`) : rec.title) + (go ? ` (đi lúc ${go})` : ''),   // thông báo của Google chỉ hiện tên, nên giờ phải đi nằm trong tên
                location: t3 ? '' : (rec.location || ''),
                start: { dateTime: localDateTime(rec.date, rec.time, 0), timeZone: TZ },
                end: { dateTime: localDateTime(rec.date, rec.time, dur), timeZone: TZ },
                reminders: popups(R().leads(rec, Number(settings.gcalReminderMin) || 15))
            };
        }
        if (coll === 'delegations') {
            // Nhắc đôn đốc việc đã giao: 08:30 ngày đến hạn, nhắc trước 1 ngày và đúng giờ
            const who = rec.assignee && !t3 ? `@${rec.assignee}` : 'Việc giao';   // việc nhạy cảm: không lộ cả tên người/đơn vị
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
            reminders: popups(R().leads(rec, Number(settings.gcalTaskLeadMin) || 60, time))
        };
    }

    // Lịch "Thư Ký" có thật sự đã bị xóa trên Google không? (tránh tạo lịch trùng khi chỉ một sự kiện bị thiếu)
    // Phiên đăng nhập chỉ thấy lịch do chính nó tạo, nên có kết nối vĩnh viễn thì phải hỏi qua đó mới chắc
    async function calendarGone(cid) {
        notBlind(); const r = await gapi('GET', `/calendars/${encodeURIComponent(cid)}`, null, [403, 404, 410], true);
        return r.status === 404 || r.status === 410;
    }

    async function upsert(coll, rec) {
        const key = coll + ':' + rec.id;
        const cid = await ensureCalendar();
        const body = buildBody(coll, rec, key);
        const eid = body.id;
        const base = `/calendars/${encodeURIComponent(cid)}/events`;
        const known = rec.gcal && rec.gcal.calendarId === cid;   // sự kiện ghi ở lịch khác (bản sao lưu cũ) → coi như chưa có
        let r, fresh = false;
        if (known) {
            r = await gapi('PUT', `${base}/${eid}`, body, [404, 410]);
            if (r.status !== 200) r = await gapi('POST', base, body, [404, 409]);
        } else {
            r = await gapi('POST', base, body, [404, 409]); fresh = r.status !== 409;
            if (r.status === 409) r = await gapi('PUT', `${base}/${eid}`, body, [404]);   // đã tồn tại (tạo lặp, hoặc vừa Hoàn tác) → cập nhật
        }
        if (r.status === 404 && !calendarRecreated && await calendarGone(cid)) {
            calendarRecreated = true;
            if (meta.calendarId === cid) { meta.calendarId = ''; saveMeta(); }
            const ncid = await ensureCalendar();
            // Lịch mới còn trống → mọi mục từng đẩy lên lịch cũ phải đẩy lại
            [events, tasks, delegations].forEach(arr => arr.forEach(x => { if (x.gcal && x.gcal.calendarId !== ncid) x.gcalPending = true; }));
            return upsert(coll, rec);
        }
        if (r.status === 404 && link && !linkWrites()) throw Object.assign(new Error('Phiên đăng nhập này không ghi được vào lịch "Thư Ký". Sếp vào Cài đặt, Kết nối vĩnh viễn, Cấp quyền ghi lịch'), { code: 0 });   // lịch vẫn còn, chỉ là đường ghi không thấy: giữ mục lại
        if (r.status === 404 || r.status === 409) throw Object.assign(new Error('Google chưa nhận mục này'), { code: r.status });
        if (/^[^@\s]+@(?!group\.calendar)[^@\s]+$/.test(r.data?.creator?.email || '') && !linked()) lsPut(HINT_KEY, r.data.creator.email);
        const from = rec.gcal?.calendarId, again = known ? rec.gcal.again : r.status === 200 && fresh ? false : undefined;
        rec.gcal = { calendarId: cid, eventId: eid, etag: r.data?.etag || '', updated: r.data?.updated || '' };
        pushed.set(key, cid);
        if (coll === 'tasks' || coll === 'delegations' && (rec.snooze || again)) rec.gcal.again = await syncAgain(rec, key, base, coll === 'tasks' ? again : !!again);
        if (from && from !== cid) await removeRemote(key, from).catch(e => { if (e.code === 401 || e.code === 0) throw e; });   // hai máy từng ghi vào hai lịch: chỉ giữ một, khỏi nhắc đôi
    }

    async function removeRemote(key, cid = meta.calendarId, again = /^(?:tasks|delegations):/.test(key)) {
        if (!cid) return;
        try { for (const k of again ? [againKey(key), key] : [key]) await gapi('DELETE', `/calendars/${encodeURIComponent(cid)}/events/${eventIdFor(k)}`, null, [404, 410]); }
        catch (e) { if (cid === meta.calendarId || e.code !== 403 || e.rateLimited) throw e; }   // lịch cũ không còn quyền: bỏ qua
    }

    // ---------- Vòng đồng bộ ----------
    function scheduleFlush(delay = 1200) {
        if (!enabled()) return;
        clearTimeout(flushTimer);
        flushTimer = setTimeout(() => flush(), delay);
    }

    /** v7.9: lịch đã nằm trên Google từ trước chỉ có một mốc nhắc. Đẩy lại một lần các mục còn ở phía trước, lúc đang có phiên để không phải xin đăng nhập */
    function refreshReminders() {
        if (!tokenValid() || meta.remindV === 79) return;
        const d = new Date(), today = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
        events.forEach(e => { if (e.gcal && !e.gext && !e.allDay && e.date >= today) e.gcalPending = true; });
        tasks.forEach(t => { if (t.gcal && t.status !== 'done' && t.dueDate >= today && timeFromDeadline(t.deadline)) t.gcalPending = true; });
        meta.remindV = 79; saveMeta();
    }
    async function flush() {
        if (!meta || !enabled() || flushing) { renderChip(); return; }
        refreshReminders();
        if (!pendingCount()) { settle(0); pullMain(); if (tokenValid()) { pushDigest().catch(() => {}); lookAfter().catch(() => { /* lần sau xem lại */ }); } return; }
        if (!tokenValid()) {
            setState('needs_auth');
            window.ThuKyVoice?.needLogin?.(pendingCount(), connect);   // đang trò chuyện thì thông báo thường bị che mất
            if (!authToastShown) {
                authToastShown = true;
                showToast(`Có ${pendingCount()} mục chưa lên Google Calendar nên đóng app là chưa có nhắc.`, 'info', { label: 'Đăng nhập', fn: connect });
            }
            return;
        }
        flushing = true; clearTimeout(flushTimer);   // lượt này làm luôn, khỏi chờ lượt hẹn gửi lại
        calendarRecreated = false;
        setState('syncing');
        let fatal = null;
        try {
            const jobs = [];
            events.forEach(e => { if (e.gcalPending) jobs.push(['events', e.id]); });
            tasks.forEach(t => { if (t.gcalPending) jobs.push(['tasks', t.id]); });
            delegations.forEach(d => { if (d.gcalPending) jobs.push(['delegations', d.id]); });
            for (const [coll, id] of jobs) {
                // Lấy bản ghi hiện tại: có thể đã bị sửa, xóa hoặc khôi phục trong lúc chờ mạng
                const rec = collections()[coll].find(x => x.id === id);
                if (!rec || !rec.gcalPending) continue;
                const key = coll + ':' + id;
                const sent = stableHash(rec);
                inFlight = key;
                try {
                    if (isPushTarget(coll, rec)) {
                        await upsert(coll, rec);
                    } else if (rec.gcal) {
                        await removeRemote(key, rec.gcal.calendarId || undefined, coll === 'tasks' ? rec.gcal.again !== false : !!rec.gcal.again);   // hoàn thành / bỏ ngày hạn → gỡ khỏi lịch
                        delete rec.gcal;
                        pushed.delete(key);
                    }
                    delete rec.gcalError;
                    // Chỉ coi là xong nếu nội dung KHÔNG đổi trong lúc gửi; nếu đổi thì lượt sau gửi lại
                    if (stableHash(rec) === sent) rec.gcalPending = false;
                } catch (e) {
                    if (e.code === 401 || e.code === 0 || e.rateLimited || e.code >= 500) throw e;
                    rec.gcalError = e.message;   // lỗi riêng bản ghi: ghi lại, báo trên chip, đi tiếp
                    rec.gcalPending = false;
                } finally { inFlight = ''; }
            }
            for (const t of meta.tombstones.filter(x => x.pending)) {
                try { await removeRemote(t.key, t.cal || undefined); }
                catch (e) {   // riêng mục này Google không cho gỡ: thử 5 lần rồi thôi, không chặn các mục khác
                    if (!(e.code >= 400 && e.code < 500) || e.code === 401 || e.rateLimited) throw e;
                    t.tries = (t.tries || 0) + 1; if (t.tries < 5) continue;
                }
                t.pending = false; delete t.tries;
            }
            meta.lastSyncAt = nowISO();
        } catch (e) {
            fatal = e;
        } finally {
            flushing = false;
            saveMeta();
            persistLocal();
        }
        if (!fatal) {
            retryDelay = 0; pullMain(); lookAfter().catch(() => { /* lần sau xem lại */ });
            pushDigest().catch(() => {});   // nhắc 7h45: lỗi thì lần sau làm lại, không ảnh hưởng lịch họp
            const left = pendingCount();
            settle(left);
            if (left) scheduleFlush();   // có thay đổi mới trong lúc đang gửi → gửi tiếp
            return;
        }
        if (fatal.code === 401 && tokenValid()) { setState('pending'); scheduleFlush(500); return; }   // cầu nối vừa hỏng nhưng còn phiên đăng nhập, hoặc ngược lại
        if (fatal.code === 401) {
            setState('needs_auth');
            window.ThuKyVoice?.needLogin?.(pendingCount(), connect);   // đang trò chuyện thì thông báo thường bị che mất
            if (!authToastShown) { authToastShown = true; showToast(fatal.noWrite ? 'Google mới cho em xem lịch, chưa cho ghi. Sếp đăng nhập một lần để lịch lên ngay.' : 'Phiên Google đã hết hạn — chạm để đăng nhập lại.', 'info', { label: 'Đăng nhập', fn: connect }); }
        } else {
            lastError = fatal.message;
            setState('error');
            retryDelay = Math.min(600e3, retryDelay ? retryDelay * 2 : 30e3);
            scheduleFlush(retryDelay);
        }
    }

    // ---------- Trông lịch "Thư Ký" trên Google ----------
    /** Vài giờ một lần: lịch còn không (Sếp có thể lỡ xóa trên Google), và có bị hai lịch "Thư Ký" cùng nhắc không */
    let looking = false;
    async function lookAfter() {
        const id = meta.calendarId; if (looking || !id || !tokenValid() || Date.now() - (meta.calAt || 0) < 4 * 3600e3) return;
        looking = true;
        try {
            if (await calendarGone(id)) {
                if (meta.calendarId !== id) return;
                meta.calendarId = ''; meta.digest = {};
                [events, tasks, delegations].forEach(arr => arr.forEach(x => { if (x.gcal) x.gcalPending = true; }));
                persistLocal(); showToast('Lịch "Thư Ký" trên Google đã bị xóa, em đang tạo lại để còn nhắc Sếp.', 'info'); scheduleFlush(300);
            } else await findTwins(id);
            meta.calAt = Date.now(); saveMeta();
        } finally { looking = false; }
    }
    /** Mã các mục do app ghi, từ hôm nay trở đi */
    async function idsIn(cal) {
        const out = new Set(), d = new Date(); let page = '';
        for (let i = 0; i < 8; i++) {
            const r = await gapi('GET', `/calendars/${encodeURIComponent(cal)}/events?` + new URLSearchParams({ maxResults: '250', timeMin: new Date(d.getFullYear(), d.getMonth(), d.getDate()).toISOString(), fields: 'nextPageToken,items(id,status)', ...(page ? { pageToken: page } : {}) }), null, [403, 404, 410], true);
            (r.data?.items || []).forEach(x => { if (x.status !== 'cancelled' && /^tk[0-9a-f]+$/.test(x.id)) out.add(x.id); }); page = r.data?.nextPageToken || ''; if (!page) break;
        }
        return out;
    }
    /** Các lịch "Thư Ký" thừa và những mục ở đó trùng với lịch đang dùng. Chỉ hỏi được danh sách lịch qua kết nối vĩnh viễn */
    async function findTwins(id) {
        delete meta.twins; if (!linked()) return;
        const r = await gapi('GET', '/users/me/calendarList?minAccessRole=owner&maxResults=250', null, [400, 403, 404], true), more = (r.data?.items || []).filter(c => c.summary === CAL_NAME && c.id !== id && /@group\.calendar\.google\.com$/.test(c.id)); if (!more.length) return;
        const mine = await idsIn(id), l = []; for (const c of more) for (const x of await idsIn(c.id)) if (mine.has(x)) l.push([c.id, x]);
        if (l.length && meta.calendarId === id) { meta.twins = { id, l: l.slice(0, 400) }; window.ThuKyPlanner?.renderCard?.(); }
    }
    /** Sếp bấm Dọn: xóa mục trùng ở lịch thừa. Lịch đang dùng và mục chỉ có ở lịch thừa thì giữ nguyên */
    async function tidyTwins() {
        const t = meta.twins; if (!t || t.id !== meta.calendarId) { delete meta.twins; saveMeta(); return; }
        if (!tokenValid()) return connect();
        const l = t.l; let n = 0; delete meta.twins; saveMeta(); showToast('Em đang dọn các mục bị nhắc đôi…', 'info');
        try { for (; n < l.length; n++) await gapi('DELETE', `/calendars/${encodeURIComponent(l[n][0])}/events/${l[n][1]}`, null, [404, 410]); showToast(`Đã xóa ${n} mục trùng ở lịch "Thư Ký" cũ. Từ nay mỗi việc chỉ nhắc một lần.`, 'success'); }
        catch (e) { meta.twins = { ...t, l: l.slice(n) }; saveMeta(); showToast(`Mới dọn được ${n} trên ${l.length} mục: ${e.message}. Sếp bấm lại giúp em.`, 'error'); }
        window.ThuKyPlanner?.renderCard?.();
    }

    // ---------- Đọc lịch chính ----------
    const dayOf = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`, dayPlus = n => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); };
    /** Một sự kiện Google có giờ → lịch chỉ đọc. Bỏ qua: đã hủy, đã từ chối, nơi làm việc. Lịch cả ngày do js/daycal.js giữ */
    function fromGoogle(g, cal) {
        if (!g || g.status === 'cancelled' || !g.start?.dateTime || ['birthday', 'workingLocation'].includes(g.eventType)) return null;
        if ((g.attendees || []).some(a => a.self && a.responseStatus === 'declined')) return null;
        const a = new Date(g.start.dateTime), b = new Date(g.end?.dateTime || g.start.dateTime); if (isNaN(a)) return null;
        const at = a.getHours() * 60 + a.getMinutes(), dur = Math.max(5, Math.min(1440 - at, Math.round((b - a) / 60000) || 60));
        return { id: 'g' + g.id, title: String(g.summary || '').trim() || (g.visibility === 'private' ? 'Bận (riêng tư)' : '(Lịch không tên)'), date: dayOf(a), time: `${pad2(a.getHours())}:${pad2(a.getMinutes())}`, duration: dur, location: String(g.location || '').trim(),
            ...(['private', 'confidential'].includes(g.visibility) ? { isConfidential: true } : {}), ...(g.recurringEventId ? { seriesId: 'g' + g.recurringEventId } : {}), gext: { link: /^https:\/\/(www|calendar)\.google\.com\//.test(g.htmlLink || '') ? g.htmlLink : '', ...(g.transparency === 'transparent' && !(g.attendees || []).length ? { free: true } : {}), ...(cal ? { cal: cal.id, name: cal.name, ...(cal.mode === 'look' ? { look: true } : {}) } : {}) } };
    }
    /** Thay toàn bộ lịch đọc từ Google trong khoảng vừa tải; buổi cũ hơn giữ lại nửa năm để tra biên bản.
     *  live: các lịch thêm còn đang đọc. lost: lịch lần này chưa đọc được, giữ nguyên bản cũ */
    function mergeMain(list, from, live = new Set(), lost = new Set()) {
        const mine = events.filter(e => !e.gext), key = e => `${e.date} ${e.time} ${Core.fold(e.title)}`, have = new Set(mine.map(key)), old = dayOf(dayPlus(-180)), read = events.filter(e => e.gext && (!e.gext.cal || live.has(e.gext.cal)));
        const kept = read.filter(e => e.date < from && e.date >= old), ids = new Set(kept.map(e => e.id)), seen = new Set();
        const next = [...list, ...read.filter(e => e.date >= from && lost.has(e.gext.cal))].filter(e => {
            if (!e || have.has(key(e)) || ids.has(e.id) || (e.gext.cal && seen.has(key(e)))) return false;   // cùng một buổi nằm ở nhiều lịch: giữ bản của lịch chính
            seen.add(key(e)); return ids.add(e.id);
        });
        const all = [...mine, ...kept, ...next].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)), flat = l => JSON.stringify(l.filter(e => e.gext).sort((a, b) => a.id < b.id ? -1 : 1));
        if (flat(all) === flat(events)) return false;
        events = all; return true;
    }
    function dropMain() { if (DC()?.save([])) window.renderSchedule?.(); if (!events.some(e => e.gext)) return; events = events.filter(e => !e.gext); persistLocal(); window.renderSchedule?.(); }
    const DC = () => window.ThuKyDayCal, READ = 'nextPageToken,items(id,status,summary,location,eventType,visibility,htmlLink,recurringEventId,transparency,start,end,attendees(self,responseStatus))';
    /** Mọi sự kiện của một lịch từ 14 ngày trước tới 61 ngày sau. Trả về null nếu Google từ chối và mã lỗi nằm trong allow */
    async function readCal(id, from, allow) {
        const out = []; let page = '';
        for (let i = 0; i < 8; i++) {
            const q = new URLSearchParams({ singleEvents: 'true', orderBy: 'startTime', maxResults: '250', timeMin: from.toISOString(), timeMax: dayPlus(61).toISOString(), fields: READ, ...(page ? { pageToken: page } : {}) });
            const r = await gapi('GET', `/calendars/${encodeURIComponent(id)}/events?` + q, null, allow, true); if (r.status >= 400) return null;
            out.push(...(r.data?.items || [])); page = r.data?.nextPageToken || ''; if (!page) break;
        }
        return out;
    }
    /** Các lịch ngoài lịch chính, chỉ có qua kết nối vĩnh viễn. lost: lịch lần này không đọc được, giữ bản cũ */
    async function readOthers(from) {
        const none = { cals: [], on: [], parts: [], lost: new Set() }; if (!DC() || !link) return none;
        const stay = () => { const on = DC().active(DC().cals, settings.calPick); return { cals: DC().cals, on, parts: [], lost: new Set(on.map(c => c.id)) }; };
        if (!linked()) return stay();
        const r = await gapi('GET', '/users/me/calendarList?maxResults=250&fields=items(id,summary,summaryOverride,accessRole,primary,selected,hidden)', null, [400, 403, 404], true); if (r.status >= 400) return stay();
        const cals = DC().tidy(r.data?.items, meta.calendarId), on = DC().active(cals, settings.calPick), parts = on.map(() => null), lost = new Set(), left = on.map((c, i) => [c, i]);
        await Promise.all([1, 2, 3].map(async () => {
            for (let x; (x = left.shift());) {
                try { parts[x[1]] = await readCal(x[0].id, from, [400, 403, 404, 410]); } catch (e) { if (e.code === 401) throw e; }
                if (!parts[x[1]]) lost.add(x[0].id);
            }
        }));
        return { cals, on, parts, lost };
    }
    let pullAgain = false;
    async function pullMain(force) {
        if (pulling && force) pullAgain = true;   // Sếp vừa đổi lựa chọn trong lúc đang tải: tải lại ngay sau đó
        if (!(linked() || mainOK && popupValid()) || !settings.readMainCal || !enabled() || pulling || (!force && Date.now() - (meta.mainAt || 0) < 270e3)) return;
        pulling = true;
        try {
            const a = dayPlus(-14), main = await readCal('primary', a), more = await readOthers(a);
            if (!settings.readMainCal) return;   // Sếp vừa tắt trong lúc tải
            const first = !meta.mainAt, from = dayOf(a), of = make => [...main.map(g => make(g)), ...more.on.flatMap((c, i) => (more.parts[i] || []).map(g => make(g, c)))]; meta.mainAt = Date.now(); mainErr = '';
            const fresh = more.on.filter(c => !(meta.calsSeen || []).includes(c.id)); if (fresh.length) meta.calsSeen = [...(meta.calsSeen || []), ...fresh.map(c => c.id)].slice(-60);
            saveMeta();
            const timed = mergeMain(of(fromGoogle), from, new Set(more.on.map(c => c.id)), more.lost);
            const days = DC()?.save(DC().join([...of(DC().fromGoogle), ...DC().days.filter(x => x.cal && more.lost.has(x.cal))]), more.cals);
            if (timed) saveAllData();
            if (timed || days) { window.renderSchedule?.(); window.ThuKyPlanner?.renderCard?.(); }
            if (first) { const today = dayOf(dayPlus(0)), n = events.filter(e => e.gext && !Core.isLook(e) && e.date >= today).length; showToast(`Em đọc được ${n} lịch sắp tới từ Google của Sếp.`, 'success'); }
            if (fresh.length) showToast(`Em đọc thêm ${fresh.length} lịch: ${fresh.slice(0, 3).map(c => c.name).join(', ')}${fresh.length > 3 ? '…' : ''}.`, 'info', { label: 'Chọn lịch', fn: () => DC().open() });
        } catch (e) {
            if (e.code === 401) armAutoReauth();
            else if (e.code) { if (!mainErr) showToast('Em chưa đọc được lịch Google: ' + e.message, 'error'); mainErr = e.message; }
        } finally { pulling = false; renderSettingsStatus(); }
        if (pullAgain) { pullAgain = false; return pullMain(true); }
    }
    /** Bật hoặc tắt đọc lịch chính. PHẢI gọi trực tiếp từ một lần chạm (mở cửa sổ Google) */
    function toggleMain(on = !settings.readMainCal) {
        settings.readMainCal = on; settings.mainAsk = 0; meta.mainAt = 0; saveMeta(); persistLocal();
        if (on) connect(); else { dropMain(); showToast('Em thôi đọc lịch Google và đã bỏ các lịch đó khỏi app.', 'info'); }
        renderSettingsStatus();
    }
    /** Mỗi phiên Google chỉ khoảng 1 giờ: quá 4 giờ chưa đọc lại thì xin đăng nhập ở lần chạm kế tiếp, tối đa 1 lần mỗi giờ */
    const mainStale = () => !!settings.readMainCal && enabled() && !linked() && !popupValid() && Date.now() - (meta.mainAt || 0) > 4 * 3600e3 && Date.now() - (meta.mainTry || 0) > 3600e3;

    // Nhắc giao ban 7h45 cho 14 ngày tới (thứ 2–6). Chỉ ghi SỐ LƯỢNG, không có tên việc.
    let digesting = false;
    async function pushDigest() {
        if (digesting || settings.gcalDigest === false || !window.ThuKyPlanner || !meta.calendarId) return;
        digesting = true;
        try {
            const sent = meta.digest || (meta.digest = {}), today = new Date(), base = `/calendars/${encodeURIComponent(meta.calendarId)}/events`;
            for (let i = 0; i < 14; i++) {
                const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i), day = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
                if ([0, 6].includes(d.getDay()) || (i === 0 && today.getHours() * 60 + today.getMinutes() >= 465)) continue;
                const text = ThuKyPlanner.digest(day);
                if (sent[day] === meta.calendarId + text) continue;
                const id = eventIdFor('system:digest:' + day);
                const body = { id, status: 'confirmed', summary: text, description: `Mở Thư Ký: ${appLink()}`, start: { dateTime: day + 'T07:45:00', timeZone: TZ }, end: { dateTime: day + 'T08:00:00', timeZone: TZ }, transparency: 'transparent', reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 0 }] } };
                const r = await gapi('POST', base, body, [409]);
                if (r.status === 409) await gapi('PUT', `${base}/${id}`, body);
                sent[day] = meta.calendarId + text;
            }
            const now = new Date().toISOString().slice(0, 10);
            Object.keys(sent).forEach(k => { if (k < now) delete sent[k]; });
        } finally { digesting = false; saveMeta(); }
    }

    /** Mục đã xong hoặc bỏ ngày thì không còn gì để đẩy: lỗi cũ của nó không tính */
    function failedRecords() { return Object.entries({ events, tasks, delegations }).flatMap(([coll, arr]) => arr.filter(r => r.gcalError && (r.gcal || isPushTarget(coll, r)))); }
    function settle(left = pendingCount()) {
        const bad = failedRecords();
        lastError = bad.length ? `${bad.length} mục chưa lên được lịch: ${bad[0].gcalError}` : '';
        setState(left ? 'pending' : (bad.length ? 'error' : 'ok'));
    }

    // ---------- Giao diện trạng thái ----------
    // Tự đăng nhập lại khi có mục chờ: Google chỉ cho mở cửa sổ đăng nhập sau một lần chạm của người dùng,
    // nên gắn vào lần chạm kế tiếp bất kỳ (đã đồng ý quyền rồi thì cửa sổ tự đóng ngay). Tối đa 1 lần / 10 phút.
    let autoArmed = false, lastAutoAuth = 0, autoAsk = false;
    // Sếp vừa chạm nút lưu: trình duyệt còn cho mở cửa sổ, xin phiên luôn trong lần chạm đó thay vì chờ lần sau
    function sameTap() {
        if (tokenValid() || !meta?.consented || !enabled() || !pendingCount() || !navigator.userActivation?.isActive || document.hidden) return;
        if (Date.now() - lastAutoAuth < 600e3 || window.ThuKyVoice?.active) return;   // đang nói: không chen vào
        const client = getTokenClient(); if (!client) return;
        lastAutoAuth = Date.now(); autoAsk = true; client.requestAccessToken(ask(''));
    }
    function armAutoReauth() {
        if (autoArmed || !meta?.consented || Date.now() - lastAutoAuth < 600e3) return;
        autoArmed = true;
        document.addEventListener('click', function handler(ev) {
            autoArmed = false;
            if (ev.target?.closest?.('#gcal-chip')) return; // chạm vào chip đã tự xử lý
            if (ev.target?.closest?.('.gcal-login')) return; // nút đăng nhập tự xử lý
            if (ev.target?.closest?.('#btn-mic,#btn-conv,#btn-qc-mic,#conv-overlay') && !ev.target.closest('#conv-end')) { setTimeout(armAutoReauth, 0); return; } // đang định nói: không chen cửa sổ Google vào
            if (tokenValid() || !enabled() || !(pendingCount() || mainStale())) return;
            const client = getTokenClient();
            if (!client) { setTimeout(armAutoReauth, 3000); return; }   // Google chưa tải xong: chờ lần chạm sau
            lastAutoAuth = Date.now(); if (settings.readMainCal) { meta.mainTry = Date.now(); saveMeta(); }
            autoAsk = true; client.requestAccessToken(ask(''));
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
        const mb = document.getElementById('set-gcal-main'); if (mb) mb.textContent = settings.readMainCal ? 'Thôi đọc lịch Google' : 'Cho em đọc lịch Google'; document.getElementById('set-gcal-pick')?.classList.toggle('hidden', !settings.readMainCal);
        const main = !settings.readMainCal ? '' : mainErr ? ` • Lịch Google: ${mainErr}` : ` • Đọc lịch Google lúc ${meta?.mainAt ? new Date(meta.mainAt).toLocaleString('vi-VN') : 'chưa đọc'}`;
        const how = linked() ? lookOnly ? 'Kết nối vĩnh viễn mới chỉ được xem lịch, chưa được ghi. Trên máy tính, bấm Kết nối vĩnh viễn rồi Cấp quyền ghi lịch' + (popupValid() ? '. Tạm ghi bằng phiên đăng nhập' : '') : 'Đã kết nối vĩnh viễn' : (link ? `Kết nối vĩnh viễn đang hỏng: ${linkBad} ` : '') + (popupValid() ? 'Đang kết nối' : pendingCount() ? 'Cần đăng nhập lại' : 'Đã kết nối, có lịch mới app sẽ tự xin đăng nhập');
        el.textContent = `${how} • ${pendingCount()} mục chờ • Lần cuối: ${last}${main}`;
    }

    function onChipClick() {
        if (state === 'error' && lastError) showToast('Lỗi Google Calendar: ' + lastError, 'error');
        failedRecords().forEach(r => { r.gcalPending = true; });   // chạm vào chip = thử lại cả mục lỗi
        if (!tokenValid()) connect(); else flush();
    }

    /** Cầu nối hỏng hay thiếu quyền có thể chỉ là nhất thời, hoặc Sếp vừa sửa trên máy tính: 10 phút sau thử lại */
    function heal() {
        let y = false; if (lookOnly && Date.now() - lookOnly > 600e3) { lookOnly = 0; y = true; }
        if (link && linkBad && Date.now() - linkBadAt > 600e3) { linkBad = ''; y = true; } return y;
    }

    // Đổi số phút nhắc → đẩy lại toàn bộ sự kiện đã có trên Google
    function markAllPending() {
        events.forEach(e => { if (e.gcal) e.gcalPending = true; });
        tasks.forEach(t => { if (t.gcal) t.gcalPending = true; });
        delegations.forEach(d => { if (d.gcal) d.gcalPending = true; });
        persistLocal();
        scheduleFlush(300);
    }

    // ---------- Ghép với máy khác (js/twin.js) ----------
    const LOCAL_ONLY = ['gcalError', 'gcal'];   // trạng thái riêng của từng máy
    /** Mọi mục của máy này: { r: { khóa: { m: giờ sửa, v: mục } }, d: { khóa: giờ xóa } } */
    function shareState() {
        onSave();
        const r = {}, d = {};
        Object.entries(collections()).forEach(([coll, arr]) => arr.forEach(rec => {
            if (!rec || !rec.id || rec.gext) return;
            const v = JSON.parse(JSON.stringify(rec)); LOCAL_ONLY.forEach(k => delete v[k]);
            if (rec.gcal) v.gcal = { calendarId: rec.gcal.calendarId, eventId: rec.gcal.eventId };
            r[coll + ':' + rec.id] = { m: rec.modifiedAt || '', v };
        }));
        meta.tombstones.forEach(t => { if (!t.key.startsWith('system:') && !r[t.key]) d[t.key] = t.deletedAt; });
        return { r, d };
    }
    /** Nhận thay đổi của máy kia mà không đóng tem lại. put: [[khóa, mục]], del: [[khóa, giờ xóa]]. Trả về các mục đã gỡ */
    function applyShared(put, del) {
        const all = collections(), gone = [];
        const tick = m => { const t = Date.parse(m); if (t > (meta.clock || 0)) meta.clock = t; };
        [...put].sort((a, b) => String(a[1].createdAt || '').localeCompare(String(b[1].createdAt || ''))).forEach(([key, src]) => {
            const at = key.indexOf(':'), arr = all[key.slice(0, at)], v = JSON.parse(JSON.stringify(src)); if (!arr) return;
            const cur = arr.find(x => x.id === v.id && !x.gext);
            if (cur) { const g = v.gcalPending ? cur.gcal || v.gcal : v.gcal; Object.keys(cur).forEach(k => delete cur[k]); Object.assign(cur, v); if (g) cur.gcal = g; else delete cur.gcal; }
            else arr.unshift(v);
            const rec = cur || v; tick(rec.modifiedAt); baseline.set(key, stableHash(rec));
            if (rec.gcal) pushed.set(key, rec.gcal.calendarId || '');
            meta.tombstones = meta.tombstones.filter(t => t.key !== key);
        });
        del.forEach(([key, when]) => {
            const at = key.indexOf(':'), arr = all[key.slice(0, at)], i = arr ? arr.findIndex(x => x.id === key.slice(at + 1) && !x.gext) : -1; if (i < 0) return;
            const rec = arr[i]; gone.push([key.slice(0, at), JSON.parse(JSON.stringify(rec))]);
            if (rec.gcal) pushed.set(key, rec.gcal.calendarId || '');
            arr.splice(i, 1); baseline.delete(key); bury(key, when); tick(when);
        });
        saveMeta(); scheduleFlush(); renderChip();
        return gone;
    }
    /** Hai máy dùng chung một lịch "Thư Ký" trên Google. Mục và nhắc 7h45 ở lịch cũ được chuyển sang */
    function adoptCalendar(id) {
        const old = meta.calendarId; if (!id || id === old) return;
        meta.calendarId = id;
        if (old) Object.keys(meta.digest || {}).forEach(day => meta.tombstones.push({ key: 'system:digest:' + day, deletedAt: hybridNow(), deviceId: meta.deviceId, pending: true, cal: old }));
        meta.digest = {};
        [events, tasks, delegations].forEach(arr => arr.forEach(x => { if (x.gcal && x.gcal.calendarId !== id) x.gcalPending = true; }));
        saveMeta(); persistLocal(); scheduleFlush();
    }
    /** Xóa sạch riêng máy này: lịch trên Google để lại cho máy kia */
    function keepGoogle() { meta.tombstones.forEach(t => { t.pending = false; }); saveMeta(); renderChip(); }

    function init() {
        meta = loadMeta();
        migrateIfNeeded();
        rebuildBaseline();
        link = window.ThuKyGLink?.load() || null; restoreSession();
        if (enabled() && !meta.delegationsQueued) {
            // v3.3: việc đã giao cũng lên lịch → xếp hàng các việc giao đang mở một lần
            delegations.forEach(d => { if (isPushTarget('delegations', d)) d.gcalPending = true; });
            meta.delegationsQueued = true; saveMeta(); persistLocal();
        } else if (!enabled() && meta && !meta.delegationsQueued) { meta.delegationsQueued = true; saveMeta(); }
        if (meta && !meta.maskV37) {
            // v3.7 nhận diện nhạy cảm tốt hơn → đẩy lại để che các tên đã lỡ hiện trên Google Calendar
            [['events', events], ['tasks', tasks], ['delegations', delegations]].forEach(([, arr]) => arr.forEach(r => { if (r.gcal && isT3(r)) r.gcalPending = true; }));
            meta.maskV37 = true; saveMeta(); persistLocal();
        }
        // Mục bị ghi nhầm là lỗi riêng khi đoạn mã thiếu quyền ghi (trước v8.0): tự đẩy lại
        failedRecords().forEach(r => { if (NO_WRITE.test(r.gcalError)) { delete r.gcalError; r.gcalPending = true; } });
        if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
        if (clientId()) loadGIS().catch(() => {});
        document.addEventListener('visibilitychange', () => { if (document.hidden) return; heal(); flush(); if (mainStale()) armAutoReauth(); });
        if (mainStale()) armAutoReauth();
        setInterval(() => { if (document.hidden) return; if (heal() && pendingCount()) flush(); else pullMain(); }, 300e3);
        window.addEventListener('online', () => flush());
        setState(enabled() ? (pendingCount() ? (tokenValid() ? 'pending' : 'needs_auth') : 'ok') : 'off');
        if (enabled() && tokenValid()) scheduleFlush(1500);   // còn phiên hoặc kết nối vĩnh viễn: tự đẩy nốt, không hỏi
    }

    window.ThuKySync = {
        init, onSave, connect, disconnect, flush, markAllPending, onChipClick, loadGIS,
        renderSettingsStatus, pendingCount, isT3, toggleMain, pullMain, useLink, shareState, applyShared, adoptCalendar, keepGoogle, tidyTwins,
        /** Số mục đang bị nhắc đôi vì có hai lịch "Thư Ký" */
        get twins() { return enabled() && meta?.twins?.id === meta?.calendarId && !(settings.twinsAsk > Date.now()) ? meta.twins?.l.length || 0 : 0; },
        get linked() { return linked(); },
        get lookOnly() { return linked() && !!lookOnly; },
        /** Hỏi một lần trong thẻ Hôm nay: đã nối Google mà chưa trả lời chuyện đọc lịch chính */
        get askMain() { return enabled() && settings.readMainCal === undefined && !(settings.mainAsk > Date.now()); },
        get state() { return state; },
        get connected() { return tokenValid(); },
        get driveToken() { return popupValid() && driveOK ? token : null; },
        get meta() { return meta; },
        _eventIdFor: eventIdFor, _buildBody: buildBody, _buildAgain: buildAgain
    };
})();
