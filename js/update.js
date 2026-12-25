/* Orion — tự báo khi app có bản mới (v7.0).
 * iPhone giữ app chạy ngầm nhiều ngày mà không tải lại, nên bản mới không tới tay người dùng.
 * Mỗi lần quay lại app thì hỏi số phiên bản trên mạng (nhiều nhất 10 phút một lần). Có số lớn hơn thì hiện
 * một dòng ở đầu app; chỉ tải lại khi người dùng chạm. Không gửi dữ liệu gì đi.
 */
(function (root) {
    'use strict';
    const GAP = 10 * 60000, SNOOZE = 6 * 3600000, WAIT = 15000, DRAFT = 'thuky_draft', ID = 'update-bar';
    const versionOf = html => /id="app-version"[^>]*>\s*v(\d+(?:\.\d+)*)\s*</.exec(String(html || ''))?.[1] || '';
    /** v6.10 mới hơn v6.9; thiếu số nào trong hai số thì coi như không mới */
    function newer(a, b) {
        if (!a || !b) return false; const x = a.split('.').map(Number), y = b.split('.').map(Number);
        for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
        return false;
    }
    const api = { versionOf, newer }; if (!root.document) { root.ThuKyUpdate = api; return; }

    const mine = () => (document.getElementById('app-version')?.textContent || '').trim().replace(/^v/, '');
    let last = 0, later = 0, busy = false;
    async function check(force) {
        if (busy || document.hidden || root.ThuKyRec?.live || navigator.onLine === false || (!force && Date.now() - last < GAP)) return; busy = true;
        try {
            const r = await fetch('index.html?moi=' + Date.now(), { cache: 'no-store' }); if (!r.ok) return;
            const v = versionOf(await r.text()); if (v) last = Date.now();
            if (newer(v, mine()) && Date.now() - later > SNOOZE) show(v);
        } catch (e) { /* mất mạng: lần sau quay lại app sẽ hỏi lại */ } finally { busy = false; }
    }
    function show(v) {
        if (document.getElementById(ID)) return;
        const d = document.createElement('div'), go = document.createElement('button'), x = document.createElement('button'); d.id = ID; d.setAttribute('role', 'status');
        // Nằm đè lên hàng ngày giờ ở đầu app: tab nào cũng thấy, không đẩy bố cục, không che ô nhắn tin hay nút micro
        d.style.cssText = 'position:absolute;inset:8px 0 0 0;max-width:420px;min-height:48px;display:flex;align-items:center;background:#fff;color:#0b4a7a;border-radius:16px;box-shadow:0 8px 24px rgba(3,18,33,.35)';
        go.type = x.type = 'button'; go.textContent = `Có bản mới v${v}. Chạm để cập nhật`; go.style.cssText = 'flex:1;min-height:48px;padding:8px 4px 8px 16px;text-align:left;font-size:14px;font-weight:700;color:inherit;background:none;border:0';
        x.textContent = '×'; x.setAttribute('aria-label', 'Để sau'); x.style.cssText = 'min-width:44px;min-height:48px;font-size:22px;color:inherit;background:none;border:0';
        go.onclick = () => { go.disabled = true; go.textContent = 'Đang tải bản mới…'; x.remove(); apply(); }; x.onclick = () => { later = Date.now(); d.remove(); };
        d.append(go, x); const row = document.getElementById('live-clock').parentElement.parentElement.parentElement; row.style.position = 'relative'; row.appendChild(d);
    }
    /** Nhờ sw.js cất đủ bản mới trước rồi mới tải lại: mạng chậm cũng không quay về bản cũ */
    function fresh() {
        const sw = navigator.serviceWorker?.controller; if (!sw) return Promise.resolve();
        return new Promise(ok => { const c = new MessageChannel(); c.port1.onmessage = ok; setTimeout(ok, WAIT); sw.postMessage('tai-ban-moi', [c.port2]); });
    }
    async function apply() {
        if (root.ThuKyRec?.live) { document.getElementById(ID)?.remove(); return root.showToast('Đang ghi âm cuộc họp. Ghi xong em báo lại bản mới.', 'info'); }
        await fresh();
        try { const t = document.getElementById('chat-input')?.value; if (t) sessionStorage.setItem(DRAFT, t); } catch (e) { /* bỏ qua */ }
        location.reload();   // index.html tự lưu dữ liệu ở pagehide
    }
    function init() {
        try { const t = sessionStorage.getItem(DRAFT), i = document.getElementById('chat-input'); if (t && i && !i.value) i.value = t; sessionStorage.removeItem(DRAFT); } catch (e) { /* bỏ qua */ }
        setTimeout(check, 4000); setInterval(check, GAP);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(check, 1000); });
    }
    root.ThuKyUpdate = { ...api, init, check, show };
})(typeof window !== 'undefined' ? window : globalThis);
