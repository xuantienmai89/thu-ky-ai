/*!
 * Thư Ký — Giọng nói & chế độ Trò chuyện (v4.3)
 *  - Mỗi lần nghe tạo một bộ nhận dạng MỚI và có đồng hồ canh: iPhone đôi khi "điếc" mà không báo lỗi gì (WebKit 321436).
 *  - Im lặng 2,2 giây mới coi là nói xong, để không gửi nửa câu.
 *  - Trò chuyện: nghe → nghĩ → nói → tự nghe tiếp. iPhone không cho tự bật mic thì hiện nút lớn.
 * Dùng biến và hàm toàn cục của index.html (settings, handleChatSubmit, showToast, escapeHTML…).
 */
(function () {
    'use strict';
    const SILENCE_MS = 2200, NO_SPEECH_MS = 8000, DEAD_MS = 4000, STOP_GRACE_MS = 1500;
    const SR = () => window.SpeechRecognition || window.webkitSpeechRecognition;
    let session = null;   // phiên nghe đang chạy

    // ---------- Nhật ký kỹ thuật: chỉ ghi SỰ KIỆN và số chữ, không bao giờ ghi nội dung ----------
    const T0 = Date.now(), diary = [];
    const note = ev => { diary.push(((Date.now() - T0) / 1000).toFixed(1) + ' ' + ev); if (diary.length > 120) diary.shift(); };
    const diaryText = () => `Orion ${document.getElementById('app-version')?.textContent} | tai nghe trên máy: ${window.ThuKyEar?.allowed() ? 'bật' : 'tắt'} | ${navigator.userAgent} | app màn hình chính: ${!!navigator.standalone} | giọng Việt: ${(window.speechSynthesis?.getVoices() || []).filter(v => /^vi/i.test(v.lang)).length}\n` + diary.join('\n');
    const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

    /**
     * iPhone (WebKit 321436): từ lượt nghe thứ hai mic có thể "điếc" mà không báo lỗi. Cách nhiều người báo là chạy được:
     * trước mỗi lượt có một câu máy nói xong hẳn, chờ 0,4 giây mới bật mic, continuous = false, và để mic TỰ kết thúc, không cắt ngang.
     */
    const CUE_GAP = 400;
    let leaving = null, skipCue = true;   // skipCue: lần đầu bật mic ngay trong cú chạm, vì iPhone từ chối nếu xin quyền sau đó. leaving: mic của lượt trước chưa tắt hẳn
    const released = () => leaving || Promise.resolve();
    function listenSoft({ onText, onHint, done, silenceMs = SILENCE_MS, noSpeechMs = 10000, primed, cue }) {
        if (session) session.cancel();
        const rec = new (SR())();
        rec.lang = 'vi-VN'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
        let text = '', heard = false, finished = false, started = false, ended = false, reason = '', free, tSilence, tHint, tStart;
        const clear = () => [tSilence, tHint, tStart].forEach(clearTimeout);
        const over = () => { if (ended) return; ended = true; note('mic tắt'); free?.(); };
        const finish = r => {
            if (finished) return;
            finished = true; clear();
            if (session === me) session = null;
            note(`xong lượt: ${r}, ${text.length} chữ`);
            if (started && !ended) {   // trả lời ngay, còn mic để nó tự tắt; quá lâu mới phải dừng
                const p = leaving = new Promise(res => { free = res; });
                p.then(() => { if (leaving === p) leaving = null; });
                if (r === 'cancel') { try { rec.abort(); } catch (e) { /* đã dừng */ } setTimeout(over, 300); }
                else { setTimeout(() => { if (!ended) { note('phải dừng mic'); try { rec.stop(); } catch (e) { /* bỏ qua */ } } }, 2500); setTimeout(() => { if (!ended) { try { rec.abort(); } catch (e) { /* bỏ qua */ } over(); } }, 3500); }
            }
            done({ text: text.trim(), reason: r, heard });
        };
        rec.onstart = () => { note('mic bật'); skipCue = false; clearTimeout(tStart); };
        rec.onspeechstart = () => { heard = true; note('có tiếng nói'); clearTimeout(tHint); };
        rec.onresult = ev => {
            if (finished) return;
            if (!text) note('có chữ');
            heard = true; clearTimeout(tHint); clearTimeout(tStart);
            text = Array.from(ev.results).map(r => r[0].transcript.trim()).join(' ').replace(/\s+/g, ' ');
            onText?.(text);
            clearTimeout(tSilence); tSilence = setTimeout(() => finish('ok'), silenceMs);
        };
        rec.onerror = ev => {
            note('mic báo lỗi ' + ev.error);
            reason = { 'not-allowed': 'denied', 'service-not-allowed': 'dictation', network: 'network', 'no-speech': 'silent', 'audio-capture': 'busy', aborted: 'silent' }[ev.error] || 'error';
            if (/^(?:denied|dictation|busy)$/.test(reason)) skipCue = true;   // lần chạm sau bật mic ngay trong cú chạm để iPhone hỏi quyền
            if (/^(?:denied|dictation|busy|network)$/.test(reason)) finish(reason);
        };
        rec.onend = () => { over(); finish(text.trim() ? 'ok' : reason || 'silent'); };
        const go = () => {
            if (finished) return;
            started = true; note('gọi mic');
            try { rec.start(); } catch (e) { note('không gọi được mic'); over(); return finish('error'); }
            tStart = setTimeout(() => finish('dead'), DEAD_MS);
            tHint = setTimeout(() => { if (!heard) onHint?.(); }, 5000);
            tSilence = setTimeout(() => finish('silent'), noSpeechMs);
        };
        const me = { stop: () => finish(text.trim() ? 'ok' : 'silent'), cancel: () => { text = ''; finish('cancel'); } };
        session = me;
        if (skipCue && !primed && !cue) {   // cue: vừa phát giọng Gemini, phải có tiếng "Dạ" lót trước
            skipCue = false; go(); }
        else if (primed) setTimeout(go, CUE_GAP);
        else released().then(() => { if (!finished) speak('Dạ', { local: true, onEnd: () => setTimeout(go, CUE_GAP) }); });
        return me;
    }

    // ---------- Nghe một lượt ----------
    /** cb.done({text, reason}) luôn được gọi đúng MỘT lần. reason: ok | silent | denied | network | dead | error | cancel */
    function listen(opts) {
        if (window.ThuKyRec?.live) { opts.done({ text: '', reason: 'rec' }); return null; }   // một micro không chia được cho hai việc
        if (isIOS() && window.ThuKyEar?.allowed() && ThuKyEar.supported()) { ThuKyEar.unlock(note); return hearEar(opts); }
        if (SR() && isIOS()) return listenSoft(opts);
        const { onText, done, silenceMs = SILENCE_MS, noSpeechMs = NO_SPEECH_MS } = opts;
        if (session) session.cancel();
        const Ctor = SR();
        if (!Ctor) { done({ text: '', reason: 'unsupported' }); return null; }
        hush();
        const rec = new Ctor();
        rec.lang = 'vi-VN'; rec.interimResults = true; rec.continuous = true; rec.maxAlternatives = 1;
        let text = '', alive = false, finished = false, reason = '', tSilence, tStop, tDead;
        const finish = r => {
            if (finished) return;
            finished = true;
            [tSilence, tStop, tDead].forEach(clearTimeout);
            rec.onresult = rec.onerror = rec.onend = rec.onstart = rec.onaudiostart = null;
            try { rec.abort(); } catch (e) { /* đã dừng */ }
            if (session === me) session = null;
            done({ text: text.trim(), reason: r });
        };
        const stop = r => {   // dừng êm để lấy nốt chữ cuối; nếu máy không trả lời thì tự kết thúc
            reason = reason || r;
            clearTimeout(tSilence);
            try { rec.stop(); } catch (e) { /* bỏ qua */ }
            clearTimeout(tStop);
            tStop = setTimeout(() => finish(text.trim() ? 'ok' : reason), STOP_GRACE_MS);
        };
        const markAlive = () => { alive = true; clearTimeout(tDead); };
        rec.onstart = rec.onaudiostart = markAlive;
        rec.onresult = ev => {
            markAlive();
            // Dựng lại cả câu mỗi lần, không cộng dồn, để không bị lặp chữ
            text = Array.from(ev.results).map(r => r[0].transcript.trim()).join(' ').replace(/\s+/g, ' ');
            onText?.(text);
            clearTimeout(tSilence);
            tSilence = setTimeout(() => stop('ok'), silenceMs);
        };
        rec.onerror = ev => {
            reason = { 'not-allowed': 'denied', 'service-not-allowed': 'dictation', network: 'network', 'no-speech': 'silent', 'audio-capture': 'busy', aborted: 'cancel' }[ev.error] || 'error';
            // Mất mạng giữa câu: KHÔNG gửi câu nói dở
            if (/^(?:denied|dictation|busy|network)$/.test(reason)) finish(reason);
        };
        rec.onend = () => finish(text.trim() ? 'ok' : (reason && reason !== 'ok' ? reason : 'silent'));
        const me = { stop: () => stop('ok'), cancel: () => { text = ''; finish('cancel'); } };
        session = me;
        try { rec.start(); } catch (e) { setTimeout(() => finish('error'), 0); return me; }
        tDead = setTimeout(() => { if (!alive) finish('dead'); }, DEAD_MS);
        tSilence = setTimeout(() => stop('silent'), noSpeechMs);
        return me;
    }
    const REASON_MSG = {
        denied: 'Chưa dùng được micrô: iPhone chưa cho phép. Đóng hẳn app rồi mở lại, chạm micrô và chọn Cho phép. Vẫn bị: Cài đặt iPhone → Ứng dụng → Safari → Micrô → Hỏi hoặc Cho phép.',
        dictation: 'iPhone đang tắt Đọc chính tả. Bật ở Cài đặt iPhone → Cài đặt chung → Bàn phím → Bật Đọc chính tả, rồi mở lại app. Hoặc bấm Trò chuyện với Orion và chọn Tải bộ nghe.',
        busy: 'Micrô đang bận, có thể do cuộc gọi hoặc app khác. Tắt app đó rồi chạm lại giúp em.',
        network: 'Nhận giọng nói cần mạng. Câu vừa rồi chưa gửi.', dead: 'Micrô chưa phản hồi. Chạm lại giúp em, hoặc dùng micrô trên bàn phím.',
        engine: 'Bộ nghe trên máy bị lỗi. Sếp chạm để thử lại, hoặc gõ/đọc bằng micrô bàn phím.',
        error: 'Micrô bị gián đoạn. Chạm lại giúp em.', unsupported: 'Trình duyệt chưa hỗ trợ giọng nói. Dùng micrô trên bàn phím giúp em.',
        rec: 'Em đang ghi âm cuộc họp nên chưa nghe lệnh được. Sếp gõ giúp em, hoặc tạm dừng ghi trước.'
    };

    // ---------- Nút mic thường (chat, ghi nhanh) ----------
    let micOn = false;
    window.startVoice = function (inputId, btnId, onDone) {
        if (micOn) { session?.stop(); return; }   // chạm lần nữa = nói xong
        const el = document.getElementById(inputId), btn = document.getElementById(btnId);
        const base = el.value.trim(), ph = el.placeholder, on = ['bg-rose-600', 'text-white', 'animate-pulse'];
        micOn = true; btn?.classList.add(...on);
        el.placeholder = '🎙️ Đang nghe… chạm mic lần nữa để gửi ngay';
        listen({
            onText: t => { el.value = (base ? base + ' ' : '') + t; },
            done: ({ text, reason }) => {
                micOn = false; btn?.classList.remove(...on); el.placeholder = ph;
                if (REASON_MSG[reason]) return showToast(REASON_MSG[reason], 'error', { label: 'Báo lỗi', fn: () => window.ThuKyReport.open({ voice: true }) });
                if (text && onDone) onDone();
            }
        });
    };
    window.toggleVoiceRecognition = () => startVoice('chat-input', 'btn-mic', () => { if (settings.voiceAutoSend !== false) handleChatSubmit(); });

    // ---------- Đọc thành tiếng ----------
    function speakable(text) {
        return String(text || '')
            .replace(/```[\s\S]*?```/g, ' ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/https?:\/\/\S+/g, '').replace(/\s*\[\d{1,2}\]/g, '').replace(/\*\*Nguồn trong kho:[^\n]*/g, '')
            .replace(/\p{Extended_Pictographic}|\uFE0F/gu, '').replace(/→/g, ' chuyển sang ')
            .replace(/^\s*(?:[-•]|\d+[.)])\s+/gm, '').replace(/[*#_`>|“”"]/g, '')
            .replace(/(?<!\d)(\d{1,2}):(\d{2})(?!\d)/g, (m, h, p) => `${+h} giờ${+p ? ' ' + +p : ''}`)
            .replace(/(?<![\d/])(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?(?![\d/])/g, (m, d, t, y) => `${+d} tháng ${+t}${y ? ' năm ' + y : ''}`)
            .replace(/\n+/g, '. ').replace(/\s+/g, ' ').replace(/([.!?])(?:\s*\.)+/g, '$1').trim();
    }
    // Cắt theo câu: iPhone hay ngắt giữa chừng khi đọc đoạn quá dài
    function chunks(text, max = 180) {
        const out = [];
        (text.match(/[^.!?;]+[.!?;]*/g) || []).forEach(s => {
            s = s.trim();
            while (s.length > max) { let i = s.lastIndexOf(' ', max); if (i < 40) i = max; out.push(s.slice(0, i)); s = s.slice(i).trim(); }
            if (!s) return;
            if (out.length && out.at(-1).length + s.length < 90) out[out.length - 1] += ' ' + s; else out.push(s);
        });
        return out;
    }
    // Giọng đọc: mỗi máy có bộ giọng riêng nên lựa chọn lưu theo máy, không nằm trong bản sao lưu
    const LS_VOICE = 'thuky_voice';
    const savedVoice = () => { try { return localStorage.getItem(LS_VOICE) || ''; } catch (e) { return ''; } };
    const cloud = window.ThuKyCloudVoice;
    const saveVoice = id => { if (!cloud.isCloud(id)) window.caches?.delete('orion-voice-1').catch(() => {}); try { id ? localStorage.setItem(LS_VOICE, id) : localStorage.removeItem(LS_VOICE); } catch (e) { /* bộ nhớ bị khóa */ } };
    const viVoices = () => (window.speechSynthesis?.getVoices() || []).filter(v => /^vi/i.test(v.lang));
    const voiceId = v => v.voiceURI || v.name;
    const isBetter = v => /premium|enhanced|natural|nâng cao|cao cấp/i.test(v.name + ' ' + (v.voiceURI || ''));
    /** id rỗng = để Orion tự chọn; giọng đã chọn không còn trên máy thì cũng tự chọn */
    function pickVoice(id) { const vi = viVoices(); return (id && vi.find(v => voiceId(v) === id)) || vi.find(isBetter) || vi[0]; }
    /** Danh sách cho ô chọn: [{id, label}] */
    function voices() {
        const used = {}, seen = new Set();
        return viVoices().filter(v => !seen.has(voiceId(v)) && seen.add(voiceId(v))).map(v => {
            const name = v.name.replace(/\((?:premium|enhanced|nâng cao|cao cấp)\)/i, '').trim() || 'Giọng Việt', n = used[name + isBetter(v)] = (used[name + isBetter(v)] || 0) + 1;
            return { id: voiceId(v), label: name + (n > 1 ? ` ${n}` : '') + (isBetter(v) ? ' (nâng cao)' : '') + (v.localService === false ? ' (đọc qua mạng)' : '') };
        });
    }
    let speakRun = 0, keep = null;   // keep: Safari có thể quên báo "đọc xong" nếu câu đọc bị dọn khỏi bộ nhớ
    /** onEnd(ok, viaCloud): ok = có phát ra tiếng; viaCloud = đọc bằng giọng Gemini. local = luôn dùng giọng trên máy */
    let hushAt = 0;
    function speak(text, opts = {}) {
        if (window.ThuKyRec?.live) { if (Date.now() - hushAt > 6e5) { hushAt = Date.now(); showToast('Đang ghi âm cuộc họp nên em không đọc thành tiếng.', 'info'); } opts.onEnd?.(false); return; }
        const run = ++speakRun, id = opts.voice ?? savedVoice(), say = speakable(text), trying = opts.voice !== undefined;
        window.speechSynthesis?.cancel(); cloud.stop();
        const rate = Math.min(2, Math.max(0.5, opts.rate || parseFloat(settings.speechRate) || 1.3));
        if (opts.local || !say || !cloud.isCloud(id)) return speakLocal(say, run, rate, id, opts.onEnd);
        if (trying) cloud.forget();
        if (!cloud.ready(id)) { if (trying) showToast('Chưa có mạng hoặc chưa có key Gemini, em đọc bằng giọng trên máy.', 'info'); return speakLocal(say, run, rate, id, opts.onEnd); }
        if (window.ThuKyKnow?.quotes(text) || !cloud.mayShare(String(text), [...tasks, ...events, ...notes, ...delegations, ...(window.ThuKyDayCal?.days || [])])) { note('câu nhạy cảm, đọc bằng giọng trên máy'); return speakLocal(say, run, rate, id, opts.onEnd); }
        const inTalk = conv.on && conv.state === 'speaking'; if (inTalk) setState('speaking', 'Em sắp nói…');
        const shown = () => { if (inTalk && run === speakRun && conv.on && conv.state === 'speaking') setState('speaking'); };
        cloud.play(say, id, rate, { forced: trying, log: note, onStart: shown }).then(r => {
            if (run !== speakRun) return;
            if (r === 'none') { shown(); return speakLocal(say, run, rate, id, opts.onEnd); }
            opts.onEnd?.(true, true);
        });
    }
    function speakLocal(say, run, r, id, onEnd) {
        const synth = window.speechSynthesis, list = chunks(say);
        if (!synth || !list.length) { onEnd?.(false); return; }
        const voice = pickVoice(id);
        let started = false;
        const next = i => {
            if (run !== speakRun) return;
            if (i >= list.length) { onEnd?.(started); return; }
            const u = new SpeechSynthesisUtterance(list[i]);
            u.lang = 'vi-VN'; if (voice) u.voice = voice; u.rate = r;
            let moved = false;
            const go = () => { if (!moved) { moved = true; clearTimeout(guard); next(i + 1); } };
            const guard = setTimeout(go, 3500 + list[i].length * 130 / r);   // máy quên báo "đọc xong" thì vẫn đi tiếp
            keep = u;
            const mute = i ? 0 : setTimeout(() => { if (started || moved) return; note('loa không phát'); moved = true; clearTimeout(guard); synth.cancel(); onEnd?.(false); }, 3000);
            u.onstart = () => { started = true; clearTimeout(mute); if (!i) note('bắt đầu nói'); }; u.onend = go; u.onerror = go;
            synth.speak(u);
        };
        next(0);
    }
    const hush = () => { speakRun++; window.speechSynthesis?.cancel(); cloud.stop(); };
    // iPhone: phải "mở khóa" thẻ audio trong một cú chạm thì sau đó mới tự phát được giọng Gemini
    ['touchend', 'click'].forEach(t => document.addEventListener(t, () => { const sel = document.getElementById('set-voice'); if (cloud.isCloud(savedVoice()) || cloud.isCloud(sel?.value)) cloud.unlock(); }, true));
    window.speakText = (text, rate, voice) => speak(text, { rate, voice });

    // ---------- Chế độ Trò chuyện ----------
    const STOP_RE = /^(?:thôi|dừng|kết thúc|tắt|nghỉ|tạm biệt|chào em|hết rồi|xong rồi)(?: (?:nhé|nha|nghe|em|đi|lại|trò chuyện|cuộc trò chuyện|ở đây|em nhé|cảm ơn em|thư ký|orion))*[.!]?$/iu;
    const conv = { on: false, state: 'idle', quiet: 0, replies: null, lock: null, turn: 0 };
    const VIEW = {
        listening: ['Em đang nghe…', '#1F86DB', 'Chạm khi nói xong'], thinking: ['Em đang nghĩ…', '#f59e0b', ''],
        speaking: ['Em đang nói…', '#6366f1', 'Chạm để ngắt lời'], paused: ['Em đang chờ', '#94a3b8', 'Chạm để nói'], asking: ['Sếp chọn giúp em', '#f59e0b', 'Chạm để nói tiếp']
    };
    function ui() {
        let el = document.getElementById('conv-overlay');
        if (el) return el;
        const st = document.createElement('style');
        st.textContent = `#conv-overlay{position:fixed;inset:0;z-index:60;background:linear-gradient(160deg,#062A47,#0B4A7A 60%,#1470B0);color:#fff;display:flex;flex-direction:column;padding:calc(env(safe-area-inset-top) + 16px) 20px calc(env(safe-area-inset-bottom) + 20px);-webkit-user-select:none;user-select:none}
#conv-overlay .warn{margin-top:8px;font-size:13.5px;color:#fde68a}#conv-overlay .orb{outline:calc(var(--lv,0)*26px) solid rgba(255,255,255,.28)}
#conv-overlay form{display:flex;gap:8px;margin-bottom:12px}#conv-overlay input{flex:1;min-width:0;height:48px;border-radius:14px;border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.12);color:#fff;padding:0 14px;font-size:16px;-webkit-user-select:text;user-select:text}#conv-overlay input::placeholder{color:#B9DEFC}
#conv-overlay .diary{align-self:center;background:none;border:0;color:#B9DEFC;font-size:13px;text-decoration:underline;padding:12px;display:none}#conv-overlay[data-s=paused] .diary{display:block}
#conv-overlay .log{flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:12px;padding:16px 0;font-size:18px;line-height:1.5}
#conv-overlay .me{align-self:flex-end;max-width:88%;color:#B9DEFC;font-size:16px}#conv-overlay .tk{max-width:96%}
#conv-overlay .orb{width:132px;height:132px;border-radius:50%;border:0;margin:0 auto;display:flex;align-items:center;justify-content:center;background:var(--c);box-shadow:0 0 0 14px color-mix(in srgb,var(--c) 28%,transparent),0 0 0 30px color-mix(in srgb,var(--c) 12%,transparent);color:#fff;font-size:15px;font-weight:700;padding:14px;line-height:1.3;transition:background .3s}
#conv-overlay[data-s=listening] .orb{animation:convp 1.5s ease-in-out infinite}@keyframes convp{50%{transform:scale(1.07)}}@media(prefers-reduced-motion:reduce){#conv-overlay .orb{animation:none!important}}
#conv-overlay .st{text-align:center;font-weight:700;margin:42px 0 14px;font-size:16px}#conv-overlay .end{align-self:center;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.3);color:#fff;border-radius:14px;padding:12px 26px;font-weight:700;font-size:15px}
#conv-overlay .opt{display:block;width:100%;text-align:left;margin-top:8px;padding:13px 15px;border-radius:13px;border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.12);color:#fff;font-size:16px;font-weight:600}`;
        document.head.appendChild(st);
        el = document.createElement('div');
        el.id = 'conv-overlay'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Trò chuyện với Orion');
        el.innerHTML = `<div style="font-weight:800;font-size:17px">Trò chuyện với Orion</div><div class="warn" hidden>🎧 Tiếng nói ở lại trên máy. Chữ chép ra qua bộ lọc rồi mới hỏi Gemini.</div><div class="log" aria-live="polite"></div><button type="button" class="orb" id="conv-orb"></button><div class="st" id="conv-state"></div><form id="conv-form"><input id="conv-text" autocomplete="off" enterkeyhint="send" aria-label="Gõ cho Orion" placeholder="Gõ, hoặc đọc bằng micrô bàn phím"><button type="submit" class="end">Gửi</button></form><button type="button" class="diary" id="conv-diary">Mic không chạy? Chép nhật ký lỗi</button><button type="button" class="end" id="conv-end">Kết thúc</button>`;
        document.body.appendChild(el);
        el.querySelector('#conv-orb').onclick = tap;
        el.querySelector('#conv-end').onclick = () => end();
        const box = el.querySelector('#conv-text');
        box.onfocus = () => { if (conv.state === 'thinking') return; conv.turn++; session?.cancel(); hush(); closeEar(); setState('paused', 'Sếp gõ hoặc đọc rồi bấm Gửi'); };
        el.querySelector('#conv-form').onsubmit = e => {
            e.preventDefault(); const t = box.value.trim();
            if (!t || conv.state === 'thinking') return;
            box.value = ''; box.blur(); if (conv.ear) ThuKyEar.unlock(note); conv.quiet = 0; line('me', t); think(t);
        };
        el.querySelector('#conv-diary').onclick = async () => { try { await navigator.clipboard.writeText(diaryText()); showToast('Đã chép nhật ký, không có nội dung Sếp nói.', 'success'); } catch (e) { showToast('Chưa chép được.', 'error'); } };
        return el;
    }
    function setState(s, note) {
        conv.state = s;
        const el = ui(), v = VIEW[s];
        el.dataset.s = s; el.style.setProperty('--c', v[1]);
        el.querySelector('#conv-orb').textContent = v[2]; el.querySelector('#conv-orb').setAttribute('aria-label', v[2] || v[0]);
        el.querySelector('#conv-state').textContent = note || v[0];
    }
    function line(cls, text) {
        const log = ui().querySelector('.log'), d = document.createElement('div');
        d.className = cls; d.textContent = text; log.appendChild(d);
        while (log.children.length > 12) log.firstChild.remove();
        log.scrollTop = log.scrollHeight;
        return d;
    }
    function start() {
        if (conv.on) return; if (window.ThuKyRec?.live) return showToast(REASON_MSG.rec, 'info');
        const canEar = isIOS() && window.ThuKyEar?.supported();
        if (!SR() && !canEar) return showToast(REASON_MSG.unsupported, 'error');
        conv.on = true; conv.quiet = 0; conv.ear = canEar && ThuKyEar.allowed();
        ui().querySelector('.log').innerHTML = '';
        navigator.wakeLock?.request('screen').then(l => { conv.lock = l; if (!conv.on) l.release(); }).catch(() => {});
        note('mở trò chuyện');
        let no = false; try { no = localStorage.getItem('thuky_ear_no') === '1'; } catch (e) { /* bộ nhớ bị khóa */ }
        if (canEar && !conv.ear && !no) return askEar();
        greet();
    }
    function greet() {
        ui().querySelector('.warn').hidden = !conv.ear;
        if (conv.ear) { ThuKyEar.unlock(note); ThuKyEar.warm().catch(() => {}); }
        // Chào thành tiếng ngay trong cú chạm: vừa mở khóa loa, vừa là câu máy nói trước khi bật mic (iPhone cần)
        tell(`Dạ, em nghe đây ${settings.userTitle || 'Sếp'}.`);
    }
    /** Hỏi một lần trước khi tải bộ nghe về máy */
    function askEar() {
        setState('paused', 'Sếp chọn một cách nghe');
        const d = line('tk', 'Micrô của Safari trên iPhone hay điếc từ lượt thứ hai. Em có bộ nghe tiếng Việt riêng, chạy ngay trên máy: miễn phí, đoạn ghi âm không rời máy. Chữ chép ra vẫn qua bộ lọc rồi mới hỏi Gemini như khi Sếp gõ. Cần tải một lần khoảng 94 MB, nên dùng Wi‑Fi.');
        const opt = (label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'opt'; b.textContent = label; b.onclick = fn; d.appendChild(b); return b; };
        const clear = () => { ui().querySelector('.log').innerHTML = ''; };
        const get = opt('Tải bộ nghe về máy', () => {
            get.disabled = true; setState('paused', 'Đang tải bộ nghe, Sếp giữ app mở giúp em');
            const turn = conv.turn;
            ThuKyEar.warm(p => { get.textContent = p < 100 ? `Đang tải… ${p}%` : 'Đang khởi động…'; }).then(() => {
                ThuKyEar.allow(true); if (!conv.on || turn !== conv.turn) return;
                conv.ear = true; get.disabled = false; get.textContent = 'Xong. Chạm để bắt đầu'; get.onclick = () => { clear(); greet(); };   // cần một cú chạm mới để mở loa và mic
                setState('paused', 'Bộ nghe đã sẵn sàng');
            }, () => { get.disabled = false; get.textContent = 'Tải chưa được, thử lại'; });
        });
        opt('Không, dùng micrô của Safari', () => { try { localStorage.setItem('thuky_ear_no', '1'); } catch (e) { /* bỏ qua */ } clear(); greet(); });
    }
    /** Orion nói một câu rồi tự nghe */
    function tell(text) {
        const turn = ++conv.turn;
        line('tk', text); setState('speaking');
        // Sau giọng Gemini, iPhone vẫn cần một tiếng "Dạ" của giọng trên máy trước khi bật mic (xem listenSoft) nên primed = false
        speak(text, { onEnd: (ok, viaCloud) => { if (conv.on && turn === conv.turn) hear({ primed: !viaCloud, cue: viaCloud, mute: !ok }); } });
    }
    function end(say) {
        conv.on = false; conv.turn++;
        session?.cancel(); hush(); closeEar();
        conv.lock?.release?.().catch?.(() => {}); conv.lock = null;
        document.getElementById('conv-overlay')?.remove();
        if (say) speak(say);
        const box = document.getElementById('chat-messages'); if (box) box.scrollTop = box.scrollHeight;
    }
    function closeEar() { window.ThuKyEar?.close(); }
    let heardText = '';
    function hearEar(opts) { const old = session, s = session = { stop() { s2.stop(); }, cancel() { s2.cancel(); } }; if (old) old.cancel(); hush(); const s2 = ThuKyEar.listen({ ...opts, done: r => { if (session === s) session = null; if (r.text) heardText = r.text; if (!conv.on) ThuKyEar.closeSoon(); opts.done(r); } }); return s; }
    function tap() {
        if (conv.ear && conv.state !== 'thinking') ThuKyEar.unlock(note);
        if (conv.state === 'listening') return session?.stop();
        if (conv.state === 'speaking') { hush(); return hear(); }
        if (conv.state === 'paused' || conv.state === 'asking') { conv.quiet = 0; return hear(); }
    }
    function hear({ primed = false, mute = false, cue = false } = {}) {
        if (!conv.on) return;
        const turn = ++conv.turn;
        conv.hearing = false;
        setState('listening', mute ? 'Em đang nghe… (loa chưa phát được tiếng)' : '');
        let d = null;
        (conv.ear ? hearEar : listen)({
            onLevel: v => document.getElementById('conv-overlay')?.style.setProperty('--lv', v.toFixed(2)),
            onPhase: p => { if (turn !== conv.turn) return; conv.hearing = true; if (p === 'hearing') setState('listening', 'Em đang nghe Sếp nói…'); else setState('thinking', 'Em đang chép lời…'); },
            primed, cue, onHint: () => { if (turn === conv.turn) setState('listening', 'Em chưa nghe thấy tiếng Sếp…'); },
            onText: t => { if (turn !== conv.turn) return; conv.hearing = true; if (!d) { d = line('me', ''); if (!conv.ear) setState('listening'); } d.textContent = t; d.parentNode.scrollTop = 1e6; },
            done: ({ text, reason }) => {
                if (!conv.on || turn !== conv.turn) return;
                if (text && reason === 'ok') { conv.quiet = 0; return think(text); }
                if (d) d.style.opacity = .5;
                if ((reason === 'silent' || reason === 'dead') && ++conv.quiet < 2) return released().then(() => { if (conv.on && turn === conv.turn) tell('Em chưa nghe được, Sếp nói lại giúp em.'); });
                closeEar();
                setState('paused', REASON_MSG[reason] || 'Em vẫn chưa nghe được. Chạm để thử lại, hoặc bấm ô bên dưới rồi đọc bằng micrô của bàn phím. Nếu vẫn vậy, đóng hẳn app rồi mở lại.');
            }
        });
    }
    /** Tới giờ nhắc khi đang trò chuyện: luôn hiện chữ (thông báo thường bị màn hình này che); chỉ nói khi không cắt lời ai */
    function remind(text) {
        if (!conv.on) return;
        if (conv.state === 'listening' && !conv.hearing) { const turn = ++conv.turn; session?.cancel(); released().then(() => { if (conv.on && turn === conv.turn) tell(`${settings.userTitle || 'Sếp'} ơi, ${text}`); else line('tk', '🔔 ' + text); }); return; }
        line('tk', '🔔 ' + text);
        if (conv.state === 'paused' && !document.hidden) speak(text);
    }
    async function think(text) {
        const turn = ++conv.turn;
        if (STOP_RE.test(text.trim())) return end('Dạ, khi nào cần Sếp gọi em nhé.');
        setState('thinking');
        // Câu trước còn đang chạy (vd vừa tắt rồi mở lại trò chuyện, hay câu đang giữ được làm lại): chờ xong rồi mới gửi, không thì câu này bị bỏ rơi
        conv.replies = null; for (let i = 0; i < 100 && document.getElementById('chat-send-btn').disabled; i++) await new Promise(r => setTimeout(r, 200));
        if (!conv.on || turn !== conv.turn) return;
        conv.replies = []; conv.ask = null;
        document.getElementById('chat-input').value = text;
        const t0 = Date.now(), wait = [[5000, 'Em vẫn đang nghĩ…'], [12500, 'AI trả lời chậm, em đang thử lại…']].map(([ms, s]) => setTimeout(() => { if (conv.on && turn === conv.turn && conv.state === 'thinking') setState('thinking', s); }, ms));
        try { await handleChatSubmit(); } catch (e) { conv.replies.push('Dạ em bị gián đoạn, Sếp nói lại giúp em.'); }
        wait.forEach(clearTimeout); note(`nghĩ ${((Date.now() - t0) / 1000).toFixed(1)} giây`);
        const replies = conv.replies, ask = conv.ask; conv.replies = null;
        if (!conv.on || turn !== conv.turn) return;
        const reply = replies.join('\n') || (ask ? ask.say : 'Dạ em chưa nghe rõ, Sếp nói lại giúp em.');
        const d = line('tk', reply.replace(/[*#`]/g, ''));
        if (ask) ask.options.forEach(o => {
            const b = document.createElement('button');
            b.type = 'button'; b.className = 'opt'; b.textContent = o.label;
            b.onclick = () => { d.querySelectorAll('.opt').forEach(x => x.remove()); hush(); choose(o); };
            d.appendChild(b);
        });
        d.parentNode.scrollTop = 1e6;
        await released();   // mic cũ tắt hẳn rồi mới nói, để máy không nghe tiếng của chính mình
        if (!conv.on || turn !== conv.turn) return;
        setState('speaking');
        speak(reply, { onEnd: (ok, viaCloud) => {
            if (!conv.on || turn !== conv.turn || conv.state !== 'speaking') return;
            if (ask && !ask.voice) return setState('asking');
            setTimeout(() => conv.on && turn === conv.turn && hear({ primed: !viaCloud, cue: viaCloud, mute: !ok }), isIOS() && !conv.ear ? 0 : 350);   // chờ loa tắt hẳn
        } });
    }
    async function choose(o) {
        const turn = ++conv.turn;
        setState('thinking'); conv.replies = []; conv.ask = null;
        try { await o.run(); } catch (e) { conv.replies?.push('Dạ em bị gián đoạn, Sếp thử lại giúp em.'); }
        const reply = (conv.replies || []).join('\n') || 'Dạ được ạ.'; conv.replies = null;
        if (!conv.on || turn !== conv.turn) return;
        line('tk', reply.replace(/[*#`]/g, '')); setState('speaking');
        speak(reply, { onEnd: (ok, viaCloud) => conv.on && turn === conv.turn && conv.state === 'speaking' && setTimeout(() => turn === conv.turn && hear({ primed: !viaCloud, cue: viaCloud }), 350) });
    }
    document.addEventListener('visibilitychange', () => { if (document.hidden && conv.on) { conv.turn++; session?.cancel(); hush(); closeEar(); setState('paused'); } });

    window.ThuKyVoice = {
        start, end, remind, listen, speakable, chunks, diaryText, voices, savedVoice, saveVoice,
        get active() { return conv.on; }, get state() { return conv.state; }, get listening() { return !!session; },
        /** index.html gọi khi có câu trả lời hiện ra trong chat */
        /** Chữ này do bộ nghe trên máy chép ra? (không viết hoa, nên phải lọc chặt hơn) */
        wasHeard(t) { return !!heardText && String(t).includes(heardText); },
        /** Hiện chữ đã sửa thay cho chữ nghe nhầm */
        heardAs(t) { const l = conv.on && document.querySelectorAll('#conv-overlay .me'); if (l?.length) l[l.length - 1].textContent = t; },
        /** Lịch vừa đặt chưa lên Google thì đóng app sẽ không có nhắc: nói thật, kèm nút đăng nhập ngay trong màn hình trò chuyện */
        needLogin(n, login) {
            if (!conv.on) return; document.getElementById('conv-login')?.remove();
            const d = line('tk', `⚠ ${n} mục chưa lên Google Calendar, đóng app là chưa có nhắc.`), b = document.createElement('button'); d.id = 'conv-login';
            b.type = 'button'; b.className = 'opt gcal-login'; b.textContent = 'Đăng nhập Google để được nhắc'; b.onclick = () => { d.remove(); login(); }; d.appendChild(b);
        },
        onReply(text) { if (conv.on && conv.replies) conv.replies.push(text); },
        /** Cần chọn: {say, options:[{label, run}], voice: true nếu trả lời được bằng lời} */
        onAsk(ask) { if (conv.on && conv.replies) conv.ask = ask; }
    };
})();
