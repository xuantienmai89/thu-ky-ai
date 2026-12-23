/*!
 * Orion — Giọng Gemini có nhấn nhá (v5.5). TẮT cho tới khi Sếp chọn trong Cài đặt → Giọng đọc.
 *  - Lời đọc được gửi lên Google. Câu có dấu hiệu dữ liệu khách hàng, số định danh, số điện thoại hoặc nhắc tới mục Mật/nhạy cảm thì KHÔNG gửi:
 *    voice.js đọc câu đó bằng giọng trên máy.
 *  - Hết lượt miễn phí, mất mạng, quá chậm: cũng lùi về giọng trên máy.
 *  - Dùng generateContent (Google không giữ phiên như Interactions API). Câu ngắn hay lặp ("Dạ, em nghe đây") được cất trên máy để khỏi tốn lượt.
 */
(function (root) {
    'use strict';
    const node = typeof module !== 'undefined' && module.exports, Core = node ? require('./core.js') : root.ThuKyCore;
    const MODEL = 'gemini-3.8-flash-lite-tts', PRE = 'gemini:', CACHE = 'orion-voice-1', SHORT = 90, KEEP = 40, MAX = 4000;
    const VOICES = [['Sulafat', 'nữ, ấm áp'], ['Vindemiatrix', 'nữ, dịu dàng'], ['Leda', 'nữ, trẻ trung'], ['Aoede', 'nữ, thoải mái'], ['Kore', 'nữ, chắc chắn'], ['Achird', 'nam, thân thiện'], ['Algieba', 'nam, mượt mà'], ['Charon', 'nam, rành mạch'], ['Iapetus', 'nam, rõ ràng'], ['Puck', 'nam, vui tươi']]
        .map(([n, d]) => ({ id: PRE + n, label: `${n} (${d})` }));
    const STYLE = 'Thư ký riêng thân tình, ấm áp, nói chuyện tự nhiên bằng tiếng Việt. Có nhấn nhá: nhấn nhẹ vào giờ giấc, tên người và việc quan trọng, ngắt nghỉ theo ý, lên giọng khi hỏi. Không đọc đều đều.';
    const isCloud = id => VOICES.some(v => v.id === id);
    const flat = t => ` ${Core.fold(t).replace(/[^a-z0-9]+/g, ' ').trim()} `;

    /** Câu này được phép gửi ra ngoài để đọc không? records: mọi việc, lịch, ghi chú, việc giao trên máy */
    function mayShare(text, records = []) {
        const t = String(text || ''); if (!t.trim() || t.length > MAX) return false;
        if (Core.isSensitive(t) || Core.needsConfirmSpoken(t) || Core.createMasker().mask(t) !== t.normalize('NFC')) return false;
        const hay = flat(t);
        return !records.some(r => { if (!r.isConfidential && !Core.isSensitive(`${r.title || ''} ${r.location || ''}`)) return false; const n = flat(r.title); return n.trim().length > 2 && hay.includes(n); });
    }
    function buildBody(text, id) {
        return { contents: [{ role: 'user', parts: [{ text, speech_metadata: { style: STYLE } }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { voice: id.slice(PRE.length) } } } };
    }
    /** Trả về file WAV; nếu Google trả PCM trần thì tự gắn đầu WAV */
    function toWav(b64, mime = '') {
        const s = atob(b64), raw = Uint8Array.from(s, c => c.charCodeAt(0));
        if (s.startsWith('RIFF')) return raw;
        const rate = +(/rate=(\d+)/.exec(mime) || [])[1] || 24000, out = new Uint8Array(44 + raw.length), v = new DataView(out.buffer), str = (o, x) => [...x].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
        str(0, 'RIFF'); v.setUint32(4, 36 + raw.length, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, raw.length, true);
        out.set(raw, 44); return out;
    }
    /** Bị từ chối thì nghỉ bao lâu (mili giây) và vì sao */
    function backoff(status, body = '', now = Date.now()) {
        if (status === 429 && /per.?day/i.test(body)) {   // lượt ngày của Google tính lại lúc nửa đêm giờ Thái Bình Dương
            const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map(x => [x.type, +x.value]));
            return { wait: (1440 - p.hour * 60 - p.minute) * 60000, why: 'day' };
        }
        if (status === 429) return { wait: Math.min(3600, Math.ceil(+(/"retryDelay":\s*"(\d+(?:\.\d+)?)s"/.exec(body) || [])[1] || 60)) * 1000, why: 'minute' };
        if (status >= 500 || !status) return { wait: 30000, why: 'busy' };
        return { wait: 3600e3, why: 'refused' };
    }
    const pure = { VOICES, isCloud, mayShare, buildBody, toWav, backoff };
    if (node) { module.exports = pure; return; }

    // ---------- Loa: một thẻ audio duy nhất, mở khóa bằng cú chạm (iPhone chỉ cho phát tiếng sau khi Sếp chạm) ----------
    const SILENT = () => URL.createObjectURL(new Blob([toWav(btoa('\0'.repeat(480)))], { type: 'audio/wav' }));
    let el = null, unlocked = false, restUntil = 0, current = null, told = '';
    const audio = () => el = el || Object.assign(new Audio(), { preload: 'auto' });
    function unlock() {
        if (unlocked || current) return; const a = audio(); a.src = SILENT();
        a.play()?.then(() => { unlocked = true; }, () => {});
    }
    function tell(why, forced) {
        if (told === why && !forced) return; told = why;
        showToast({ day: 'Hết lượt giọng Gemini miễn phí hôm nay, em đọc bằng giọng trên máy.', minute: 'Giọng Gemini đang bận, em đọc tạm bằng giọng trên máy.', busy: 'Chưa lấy được giọng Gemini, em đọc bằng giọng trên máy.', refused: 'Google chưa cho key này dùng giọng Gemini, em đọc bằng giọng trên máy.' }[why], 'info');
    }
    const keyOf = async (id, text) => { const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id + '|' + STYLE + '|' + text)); return `${location.origin}/orion-voice/${[...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join('')}`; };
    async function fetchWav(text, id, signal) {
        const short = text.length <= SHORT && !/\d/.test(text), box = short && window.caches ? await caches.open(CACHE).catch(() => null) : null, k = box && await keyOf(id, text);
        const hit = box && await box.match(k); if (hit) return hit.blob();
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, { method: 'POST', signal, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': getApiKey() }, body: JSON.stringify(buildBody(text, id)) });
        if (!res.ok) throw Object.assign(new Error('HTTP ' + res.status), { status: res.status, body: await res.text().catch(() => '') });
        const part = (await res.json())?.candidates?.[0]?.content?.parts?.find(x => x.inlineData?.data); if (!part) throw Object.assign(new Error('không có tiếng'), { status: 500 });
        const blob = new Blob([toWav(part.inlineData.data, part.inlineData.mimeType)], { type: 'audio/wav' });
        if (box) { try { await box.put(k, new Response(blob)); const all = await box.keys(); for (const x of all.slice(0, Math.max(0, all.length - KEEP))) await box.delete(x); } catch (e) { /* hết chỗ thì thôi */ } }
        return blob;
    }
    const ready = id => isCloud(id) && !!getApiKey() && navigator.onLine !== false && Date.now() >= restUntil;
    /** Đọc một câu. Trả về: 'done' đọc xong | 'cut' đã phát dở rồi hỏng | 'none' chưa phát được gì (nên dùng giọng trên máy) | 'stopped' bị ngắt */
    async function play(text, id, rate, { onStart, forced, log = () => {} } = {}) {
        stop(); const me = current = { ctl: new AbortController() }, t0 = Date.now();
        // Câu dài cần chờ lâu hơn, nhưng không để Sếp chờ quá lâu trong im lặng
        const slow = setTimeout(() => { me.slow = true; me.ctl.abort(); }, Math.min(20000, 7000 + text.length * 25));
        let blob; try { blob = await fetchWav(text, id, me.ctl.signal); } catch (e) {
            clearTimeout(slow); if (current !== me) return 'stopped'; current = null;
            const b = backoff(me.slow ? 0 : e.status, e.body); restUntil = Date.now() + (me.slow ? 0 : b.wait); log(`giọng Gemini lỗi ${me.slow ? 'chậm' : e.status || 'mạng'}`); tell(b.why, forced); return 'none';
        }
        clearTimeout(slow); if (current !== me) return 'stopped';
        log(`giọng Gemini chờ ${((Date.now() - t0) / 1000).toFixed(1)} giây`); told = '';
        return new Promise(res => {
            const a = audio(), url = URL.createObjectURL(blob); let started = false, guard;
            const end = r => { if (me.over) return; me.over = true; clearTimeout(guard); a.onended = a.onerror = a.onplaying = null; a.pause(); URL.revokeObjectURL(url); if (current === me) current = null; res(r); };
            me.end = end; guard = setTimeout(() => end('none'), 4000);
            a.onplaying = () => { if (started) return; started = true; clearTimeout(guard); const len = isFinite(a.duration) ? a.duration : text.length / 8; guard = setTimeout(() => end('cut'), len / rate * 1000 + 4000); onStart?.(); };
            a.onended = () => end('done'); a.onerror = () => end(started ? 'cut' : 'none');
            a.src = url; a.defaultPlaybackRate = a.playbackRate = rate; a.play().catch(() => { log('loa chưa cho phát giọng Gemini'); end(started ? 'cut' : 'none'); });
        });
    }
    function stop() { const c = current; if (!c) return; current = null; c.ctl.abort(); c.end?.('stopped'); }
    root.ThuKyCloudVoice = { ...pure, ready, play, stop, unlock, forget: () => { restUntil = 0; told = ''; }, get busy() { return !!current; } };
})(typeof window !== 'undefined' ? window : globalThis);
