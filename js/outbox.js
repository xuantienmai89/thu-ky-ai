/*!
 * Orion — Hàng chờ (v5.1): câu nào chưa gửi được cho AI (mất mạng, hết hạn mức, máy chủ bận) thì giữ lại, có mạng là làm tiếp.
 *  - Nằm riêng trên máy này (localStorage), không vào sao lưu. Câu có dữ liệu nhạy cảm không bao giờ được giữ ở đây.
 *  - Quá 12 giờ thì không tự làm nữa, chỉ hỏi Sếp: "chiều nay" của hôm qua thường không còn đúng.
 */
(function () {
    'use strict';
    const KEY = 'thuky_outbox', MAX = 40, OLD = 12 * 3600e3;
    const load = () => { try { const l = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(l) ? l.filter(x => x && typeof x.text === 'string') : []; } catch (e) { return []; } };
    const save = l => { load().forEach(x => { if (x.ref && !l.some(y => y.id === x.id)) window.ThuKyInbox?.finish(x.ref); }); try { l.length ? localStorage.setItem(KEY, JSON.stringify(l)) : localStorage.removeItem(KEY); } catch (e) { /* bộ nhớ đầy */ } window.ThuKyPlanner?.renderCard(); };
    /** net: mất mạng · busy: máy chủ bận hoặc hết hạn mức tạm thời · fix: phải sửa trong Cài đặt */
    function reasonOf(err) {
        const m = String(err?.message || ''), code = +(m.match(/HTTP (\d+)/) || [])[1];
        if (m === 'OFFLINE' || navigator.onLine === false) return 'net';
        if (code) return code === 429 || code >= 500 ? 'busy' : 'fix';
        return m === 'Invalid AI response' || m === 'AI_SLOW' ? 'busy' : 'net';
    }
    const WHY = { net: 'đang không có mạng', busy: 'AI đang bận, trả lời quá chậm hoặc tạm hết lượt', fix: 'Gemini từ chối, cần xem lại trong Cài đặt' };
    let running = false;
    /** Câu nói với Siri (js/inbox.js): làm ngay khi được, tính theo lúc nói */
    function add(text, at, from, ref) { save([...load(), { id: uid('q'), text, at, from, ref, reason: 'net', tries: 0, next: 0 }].slice(-MAX)); setTimeout(flush, 300); }
    function hold(text, err) {
        const reason = reasonOf(err), id = uid('q'), l = load().filter(x => x.text !== text);
        l.push({ id, text, at: Date.now(), reason, tries: 1, next: Date.now() + (reason === 'busy' ? 90e3 : 15e3) });
        save(l.slice(-MAX));
        const drop = () => save(load().filter(x => x.id !== id));
        const ask = { voice: true, say: '', options: [
            { label: 'Thử lại ngay', run: () => retry(id) },
            { label: 'Lưu thành một việc', run: () => { const it = load().find(x => x.id === id); if (!it) return; drop(); const r = ThuKyCommands.transact(() => { addTaskItem({ title: it.text, category: 'Cá nhân' }); return [`✅ Đã thêm việc: "${it.text}"`]; }); appendChatMessage('ai', 'Dạ em lưu thành một việc, chưa có hạn ạ.', r.badges, true, null, { txId: r.txId, local: true }); } },
            { label: 'Bỏ câu này', run: () => { drop(); appendChatMessage('ai', 'Dạ em bỏ câu đó ạ.', [], true, null, { local: true }); } }] };
        appendChatMessage('ai', `Dạ em chưa làm được câu này vì ${WHY[reason]}. Em giữ lại rồi, ${reason === 'fix' ? 'sửa xong Sếp bấm Thử lại nhé' : 'được là em làm tiếp ngay'} ạ.`, ['⏳ Đang giữ: "' + text + '"'], true, null, { local: true, ask });
    }
    /** Chạy một câu. Thành công thì bỏ khỏi hàng chờ. */
    async function run(it, manual) {
        if (running) return false; running = true;
        try {
            const ok = await handleChatSubmit(null, { text: it.text, at: it.at, replay: true, quiet: !manual });
            const l = load(), cur = l.find(x => x.id === it.id); if (!cur) return ok;
            if (ok) { save(l.filter(x => x.id !== it.id)); if (it.from === 'siri') showToast('Em vừa làm câu Sếp nhắn qua Siri. Kết quả ở khung chat ạ.', 'success'); }
            else { cur.tries++; cur.reason = reasonOf(handleChatSubmit.lastError); cur.next = Date.now() + Math.min(1800e3, (cur.reason === 'busy' ? 120e3 : 30e3) * 2 ** Math.min(6, cur.tries - 1)); save(l); }
            return ok;
        } finally { running = false; }
    }
    async function retry(id) {
        const l = load(), it = id ? l.find(x => x.id === id) : l[0]; if (!it) return;
        if (document.getElementById('chat-send-btn').disabled || running) return showToast('Em đang làm dở một câu, Sếp chờ chút ạ.', 'info');
        if (!await run(it, true)) showToast(`Vẫn chưa được: ${WHY[reasonOf(handleChatSubmit.lastError)]}. Em vẫn giữ câu này.`, 'info'); else if (!id) retry();
    }
    async function flush() {
        if (running || document.hidden || navigator.onLine === false || window.ThuKyVoice?.active || document.getElementById('chat-send-btn')?.disabled) return;
        const it = load().find(x => x.reason !== 'fix' && Date.now() - x.at < OLD && x.next <= Date.now()); if (!it) return;
        if (await run(it, false)) setTimeout(flush, 800);
    }
    function remove(id) { save(load().filter(x => x.id !== id)); }
    /** Sếp nói lại đúng câu đó và đã xong: bỏ khỏi hàng chờ, để không làm hai lần */
    function forget(text) { const l = load(), k = l.filter(x => x.text !== text); if (k.length !== l.length) save(k); }
    function init() {
        window.addEventListener('online', () => { const l = load(); l.forEach(x => { if (x.reason === 'net') x.next = 0; }); if (l.length) { save(l); setTimeout(flush, 1500); } });
        document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(flush, 1500); });
        setInterval(flush, 20e3); setTimeout(flush, 4000);
    }
    window.ThuKyOutbox = { hold, add, retry, flush, init, remove, forget, list: () => load().map(x => ({ ...x, old: Date.now() - x.at >= OLD })) };
})();
