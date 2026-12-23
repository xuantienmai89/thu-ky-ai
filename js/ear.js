/*!
 * Orion — Tai nghe riêng cho iPhone (v4.3)
 *  Safari trên iPhone hay "điếc" từ lượt nghe thứ hai (WebKit 321436), nên app tự thu tiếng và chép lời NGAY TRÊN MÁY
 *  bằng mô hình tiếng Việt miễn phí (thư mục asr/, chạy trong js/asr-worker.js). Không gửi tiếng nói đi đâu, không tốn phí.
 *  Người dùng bấm đồng ý tải một lần (~94 MB). Đoạn ghi nằm trong RAM, chép xong là bỏ.
 */
(function (root) {
    'use strict';
    const LS_OK = 'thuky_ear_on', CACHE = 'orion-asr-1', RATE = 16000;

    // ---------- Phần thuần, chạy được trong Node ----------
    /** Tách tiếng nói khỏi tiếng ồn. push(khối) trả về: null | 'start' | 'end' */
    function createVad({ rate, endMs = 1700, minSpeechMs = 250, preMs = 500, maxMs = 25000 }) {
        let noise = null, speaking = false, run = 0, quiet = 0, voiced = 0, total = 0, over = false, frames = [], pre = [], peak = 0;
        const ms = f => f.length / rate * 1000;
        return {
            get speaking() { return speaking; }, get peak() { return peak; }, get voicedMs() { return voiced; }, level: 0,
            push(f) {
                if (over) return null;
                let s = 0; for (let i = 0; i < f.length; i++) { s += f[i] * f[i]; const a = Math.abs(f[i]); if (a > peak) peak = a; }
                const rms = Math.sqrt(s / f.length), d = ms(f);
                if (noise === null) noise = Math.min(rms, 0.01);
                const on = Math.max(0.006, noise * 3), off = Math.max(0.004, noise * 1.8), loud = rms > (speaking ? off : on);
                this.level = Math.min(1, rms / 0.12);
                // Nền ồn hạ nhanh, tăng chậm, nên quạt hay xe chạy không bị coi là đang nói mãi
                noise += (rms - noise) * (rms < noise ? 0.3 : loud ? 0.0015 : 0.05);
                if (!speaking) {
                    pre.push(f); let t = pre.reduce((a, x) => a + ms(x), 0); while (t > preMs + run * d && pre.length > 1) t -= ms(pre.shift());
                    run = loud ? run + 1 : 0;
                    if (run * d < 110) return null;
                    speaking = true; frames = pre; pre = []; quiet = 0; voiced = run * d; total = frames.reduce((a, x) => a + ms(x), 0);
                    return 'start';
                }
                frames.push(f); total += d;
                if (loud) { quiet = 0; voiced += d; } else quiet += d;
                if (quiet < endMs && total < maxMs) return null;
                if (voiced < minSpeechMs) { speaking = false; run = 0; frames = []; return null; }   // tiếng gõ, tiếng ho: bỏ, nghe tiếp
                over = true; return 'end';
            },
            /** Lấy đoạn vừa nói, chừa lại 0,3 giây lặng ở cuối: lặng dài làm mô hình bịa thêm chữ */
            take() { let cut = quiet - 300; while (cut > 0 && frames.length > 1 && ms(frames.at(-1)) <= cut) cut -= ms(frames.pop()); const n = frames.reduce((a, f) => a + f.length, 0), out = new Float32Array(n); let i = 0; frames.forEach(f => { out.set(f, i); i += f.length; }); frames = []; return out; }
        };
    }
    function resample(x, from, to = RATE) {
        if (from <= to) return x;
        const k = from / to, out = new Float32Array(Math.floor(x.length / k));
        for (let i = 0; i < out.length; i++) { const a = Math.floor(i * k), b = Math.min(x.length, Math.floor((i + 1) * k)); let s = 0; for (let j = a; j < b; j++) s += x[j]; out[i] = s / (b - a || 1); }
        return out;
    }
    const pure = { createVad, resample };
    if (typeof module !== 'undefined' && module.exports) { module.exports = pure; return; }

    // ---------- Bật, tắt, tải mô hình ----------
    const allowed = () => { try { return localStorage.getItem(LS_OK) === '1'; } catch (e) { return false; } };
    const allow = on => { try { on ? localStorage.setItem(LS_OK, '1') : localStorage.removeItem(LS_OK); } catch (e) { /* bộ nhớ bị khóa */ } if (!on) { kill(); window.caches?.delete(CACHE).catch(() => {}); } };
    const supported = () => !!(navigator.mediaDevices?.getUserMedia && (window.AudioContext || window.webkitAudioContext) && window.AudioWorkletNode && window.WebAssembly && window.Worker);

    // ---------- Micrô: mở một lần, giữ suốt cuộc trò chuyện ----------
    let ctx = null, stream = null, src = null, node = null, sink = null, loaded = null, opening = null, sinkFrame = null, log = () => {};
    /** Gọi ngay trong cú chạm */
    function unlock(note) {
        log = note || log;
        if (!ctx || ctx.state === 'closed') { ctx = new (window.AudioContext || window.webkitAudioContext)(); loaded = ctx.audioWorklet.addModule('js/ear-worklet.js?v=f5fa0d0c'); loaded.catch(() => {}); }
        ctx.resume().catch(() => {});
    }
    function dropMic() { try { src?.disconnect(); } catch (e) { /* đã ngắt */ } stream?.getTracks().forEach(t => t.stop()); src = stream = null; }
    function close() { dropMic(); sinkFrame = null; try { node?.disconnect(); sink?.disconnect(); } catch (e) { /* đã ngắt */ } node = sink = null; const c = ctx; ctx = null; loaded = null; if (c && c.state !== 'closed') c.close().catch(() => {}); }
    async function open() {
        const mine = ctx, asked = navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });   // xin quyền trước mọi việc chờ, để còn nằm trong cú chạm
        asked.catch(() => {});
        const s = await asked;
        try { await loaded; } catch (e) { s.getTracks().forEach(t => t.stop()); throw e; }
        if (ctx !== mine) { s.getTracks().forEach(t => t.stop()); throw new Error('closed'); }
        dropMic(); stream = s;
        if (!node) { node = new AudioWorkletNode(ctx, 'orion-ear', { numberOfInputs: 1, numberOfOutputs: 1 }); node.port.onmessage = e => sinkFrame?.(e.data); sink = ctx.createGain(); sink.gain.value = 0; node.connect(sink); sink.connect(ctx.destination); }
        src = ctx.createMediaStreamSource(stream); src.connect(node);
        log('mở micrô thu âm');
    }
    const why = e => e.name === 'NotAllowedError' ? 'denied' : e.name === 'NotReadableError' || e.name === 'AbortError' ? 'busy' : 'dead';
    const alive = () => !!stream && stream.getAudioTracks().some(t => t.readyState === 'live' && !t.muted);

    // ---------- Bộ chép lời trên máy ----------
    let worker = null, seq = 0, onProgress = null, idle; const jobs = new Map();
    function kill() { clearTimeout(idle); worker?.terminate(); worker = null; jobs.forEach(j => j.no(new Error('đã dừng'))); jobs.clear(); }
    function ask(msg, transfer = [], limit = 0) {
        clearTimeout(idle);
        if (!worker) {
            worker = new Worker('js/asr-worker.js?v=20b33cdf');
            worker.onmessage = ({ data: d }) => { if (d.progress !== undefined) return onProgress?.(d.progress); const j = jobs.get(d.id); if (!j) return; jobs.delete(d.id); d.error ? j.no(new Error(d.error)) : j.yes(d); if (!jobs.size) idle = setTimeout(kill, 600e3); };
            worker.onerror = e => { e.preventDefault?.(); log('bộ chép lời sập'); kill(); };
        }
        const id = ++seq;
        return new Promise((yes, no) => { const t = limit && setTimeout(() => { log('chép quá lâu'); kill(); }, limit); jobs.set(id, { yes: d => { clearTimeout(t); yes(d); }, no: e => { clearTimeout(t); no(e); } }); worker.postMessage({ id, ...msg }, transfer); });
    }
    /** Tải (lần đầu) và nạp sẵn mô hình */
    let warmed = null;
    function warm(progress) { onProgress = progress || onProgress; if (!worker) warmed = null; return warmed = warmed || ask({}).then(() => { log('bộ chép lời sẵn sàng'); return true; }).catch(e => { warmed = null; log('không nạp được bộ chép lời: ' + e.message.slice(0, 60)); throw e; }); }
    async function transcribe(samples, rate) {
        const x = resample(samples, rate); for (let i = 0; i < x.length; i++) x[i] += (Math.random() - .5) * .002;   // nền ồn rất nhỏ: iPhone lọc ồn thành lặng tuyệt đối, mô hình không quen
        const r = Math.min(rate, RATE), t0 = performance.now(), sec = x.length / r;
        await warm();
        const { text } = await ask({ samples: x, rate: r }, [x.buffer], 30000);
        log(`chép ${sec.toFixed(1)} giây tiếng mất ${((performance.now() - t0) / 1000).toFixed(1)} giây`);
        return tidy(text);
    }
    /** Mô hình viết toàn chữ hoa: đổi về chữ thường, viết hoa đầu câu và tên người đã có hồ sơ */
    function tidy(text) {
        let t = ThuKyCore.fromSpeech(text);
        (typeof contacts === 'undefined' ? [] : contacts).map(c => c.name).concat('Orion').filter(n => n && n.length > 1).forEach(n => { t = t.replace(new RegExp('(?<!\\p{L})' + n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?!\\p{L})', 'gu'), n); });
        return t.charAt(0).toUpperCase() + t.slice(1);
    }

    /** Nghe một lượt; cùng kiểu trả về với ThuKyVoice.listen. done gọi đúng một lần. */
    let left = [], leftAt = 0;   // tiếng nói rơi vào lúc đang chép câu trước (chỉ dùng khi nghe liên tục)
    function listen({ onText, onHint, onLevel, onPhase, done, noSpeechMs = 12000, silenceMs = 1700, flow = false }) {
        clearTimeout(closing);
        let finished = false, sending = false, healed = false, vad = null, frames = 0, tNo, tHint, tDead; const c = ctx;
        const stopAll = () => { [tNo, tHint, tDead].forEach(clearTimeout); sinkFrame = null; };
        const keepLeft = () => { if (flow && ctx) sinkFrame = f => { left.push(f); leftAt = Date.now(); }; };
        const finish = (text, reason) => { if (finished) return; finished = true; stopAll(); if (reason === 'ok' || reason === 'silent') keepLeft(); else left = []; log(`xong lượt: ${reason}, ${text.length} chữ`); done({ text, reason }); };
        const send = async () => {
            if (sending) return; sending = true;
            stopAll(); onPhase?.('transcribing');
            if (flow) { left = []; sinkFrame = f => { left.push(f); leftAt = Date.now(); if (left.length > 400) left.shift(); }; }
            try {
                const text = await transcribe(vad.take(), c.sampleRate);
                if (finished) return;
                if (text) onText?.(text);
                finish(text, text ? 'ok' : 'silent');
            } catch (e) { log('chép lỗi: ' + e.message.slice(0, 60)); finish('', 'engine'); }
        };
        const watch = () => { clearTimeout(tDead); frames = 0; tDead = setTimeout(async () => {
            if (finished || vad.speaking || (frames > 3 && vad.peak > 0)) return;
            if (healed) return finish('', 'dead');
            healed = true; log(`micrô câm (${frames} khối), mở lại`);
            try { await c.resume(); await open(); if (!finished) watch(); } catch (e) { finish('', why(e)); }
        }, 1500); };
        (async () => {
            try {
                if (c !== ctx || !c) throw new Error('closed');
                const mic = alive() ? null : (opening = opening || open().finally(() => { opening = null; })); mic?.catch(() => {});
                await Promise.race([c.resume(), new Promise(r => setTimeout(r, 800))]);
                await mic;
            } catch (e) { log('không mở được micrô: ' + e.name); return finish('', why(e)); }
            if (finished) return;
            vad = createVad({ rate: c.sampleRate, endMs: Math.min(silenceMs, 2500) }); log(`bắt đầu nghe, ${c.sampleRate} Hz, ${c.state}`);
            sinkFrame = f => {
                frames++; const ev = vad.push(f); onLevel?.(vad.level);
                if (ev === 'start') { clearTimeout(tNo); clearTimeout(tHint); log('có tiếng nói'); onPhase?.('hearing'); }
                if (ev === 'end') send();
            };
            const old = flow && Date.now() - leftAt < 3000 ? left : []; left = []; const feed = sinkFrame; old.forEach(f => { if (sinkFrame === feed) feed(f); });
            if (sinkFrame !== feed || finished) return;
            watch();
            tHint = setTimeout(() => onHint?.(), 6000);
            if (!vad.speaking) tNo = setTimeout(() => finish('', 'silent'), noSpeechMs);
        })();
        return { stop() { if (finished || sending) return; if (vad?.speaking && sinkFrame) send(); else if (!vad || sinkFrame) finish('', 'silent'); }, cancel() { finish('', 'cancel'); } };
    }
    let closing;
    const closeSoon = () => { clearTimeout(closing); closing = setTimeout(close, 1500); };
    root.ThuKyEar = { listen, unlock, close, closeSoon, allowed, allow, warm, supported, get open() { return !!stream; }, ...pure };
})(typeof window !== 'undefined' ? window : globalThis);
