/*!
 * Thư Ký — Giọng nói & chế độ Trò chuyện (v4.0)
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

    // ---------- Nghe một lượt ----------
    /** cb.done({text, reason}) luôn được gọi đúng MỘT lần. reason: ok | silent | denied | network | dead | error | cancel */
    function listen({ onText, done, silenceMs = SILENCE_MS, noSpeechMs = NO_SPEECH_MS }) {
        if (session) session.cancel();
        const Ctor = SR();
        if (!Ctor) { done({ text: '', reason: 'unsupported' }); return null; }
        window.speechSynthesis?.cancel();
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
            reason = { 'not-allowed': 'denied', 'service-not-allowed': 'denied', network: 'network', 'no-speech': 'silent', 'audio-capture': 'denied', aborted: 'cancel' }[ev.error] || 'error';
            // Mất mạng giữa câu: KHÔNG gửi câu nói dở
            if (reason === 'denied' || reason === 'network') finish(reason);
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
        denied: 'Chưa dùng được micrô. Vào Cài đặt iPhone → Ứng dụng → Safari → Micrô → Cho phép.',
        network: 'Nhận giọng nói cần mạng. Câu vừa rồi chưa gửi.', dead: 'Micrô chưa phản hồi. Chạm lại giúp em, hoặc dùng micrô trên bàn phím.',
        error: 'Micrô bị gián đoạn. Chạm lại giúp em.', unsupported: 'Trình duyệt chưa hỗ trợ giọng nói. Dùng micrô trên bàn phím giúp em.'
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
                if (REASON_MSG[reason]) return showToast(REASON_MSG[reason], 'error');
                if (text && onDone) onDone();
            }
        });
    };
    window.toggleVoiceRecognition = () => startVoice('chat-input', 'btn-mic', () => { if (settings.voiceAutoSend !== false) handleChatSubmit(); });

    // ---------- Đọc thành tiếng ----------
    function speakable(text) {
        return String(text || '')
            .replace(/```[\s\S]*?```/g, ' ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/https?:\/\/\S+/g, '')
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
    let speakRun = 0;
    function speak(text, { rate, onEnd } = {}) {
        const synth = window.speechSynthesis, run = ++speakRun;
        const list = chunks(speakable(text));
        if (!synth || !list.length) { onEnd?.(false); return; }
        synth.cancel();
        const vi = synth.getVoices().filter(v => /^vi/i.test(v.lang));
        const voice = vi.find(v => /premium|enhanced|nâng cao/i.test(v.name)) || vi[0];
        const r = Math.min(2, Math.max(0.5, rate || parseFloat(settings.speechRate) || 1.3));
        let started = false;
        const next = i => {
            if (run !== speakRun) return;
            if (i >= list.length) { onEnd?.(started); return; }
            const u = new SpeechSynthesisUtterance(list[i]);
            u.lang = 'vi-VN'; if (voice) u.voice = voice; u.rate = r;
            let moved = false;
            const go = () => { if (!moved) { moved = true; clearTimeout(guard); next(i + 1); } };
            const guard = setTimeout(go, 3500 + list[i].length * 130 / r);   // máy quên báo "đọc xong" thì vẫn đi tiếp
            u.onstart = () => { started = true; }; u.onend = go; u.onerror = go;
            synth.speak(u);
        };
        next(0);
    }
    const hush = () => { speakRun++; window.speechSynthesis?.cancel(); };
    window.speakText = (text, rate) => speak(text, { rate });

    // ---------- Chế độ Trò chuyện ----------
    const STOP_RE = /^(?:thôi|dừng|kết thúc|tắt|nghỉ|tạm biệt|chào em|hết rồi|xong rồi)(?: (?:nhé|nha|em|đi|lại|trò chuyện|cuộc trò chuyện|ở đây|em nhé|cảm ơn em|thư ký|orion))*[.!]?$/iu;
    const conv = { on: false, state: 'idle', quiet: 0, replies: null, lock: null, turn: 0 };
    const VIEW = {
        listening: ['Em đang nghe…', '#10b981', 'Chạm khi nói xong'], thinking: ['Em đang nghĩ…', '#f59e0b', ''],
        speaking: ['Em đang nói…', '#38bdf8', 'Chạm để ngắt lời'], paused: ['Em đang chờ', '#94a3b8', 'Chạm để nói tiếp'], asking: ['Sếp chọn giúp em', '#f59e0b', 'Chạm để nói tiếp']
    };
    function ui() {
        let el = document.getElementById('conv-overlay');
        if (el) return el;
        const st = document.createElement('style');
        st.textContent = `#conv-overlay{position:fixed;inset:0;z-index:60;background:linear-gradient(160deg,#022C22,#064E3B 60%,#0f766e);color:#fff;display:flex;flex-direction:column;padding:calc(env(safe-area-inset-top) + 16px) 20px calc(env(safe-area-inset-bottom) + 20px);-webkit-user-select:none;user-select:none}
#conv-overlay .log{flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:12px;padding:16px 0;font-size:18px;line-height:1.5}
#conv-overlay .me{align-self:flex-end;max-width:88%;color:#a7f3d0;font-size:16px}#conv-overlay .tk{max-width:96%}
#conv-overlay .orb{width:132px;height:132px;border-radius:50%;border:0;margin:0 auto;display:flex;align-items:center;justify-content:center;background:var(--c);box-shadow:0 0 0 14px color-mix(in srgb,var(--c) 28%,transparent),0 0 0 30px color-mix(in srgb,var(--c) 12%,transparent);color:#fff;font-size:15px;font-weight:700;padding:14px;line-height:1.3;transition:background .3s}
#conv-overlay[data-s=listening] .orb{animation:convp 1.5s ease-in-out infinite}@keyframes convp{50%{transform:scale(1.07)}}@media(prefers-reduced-motion:reduce){#conv-overlay .orb{animation:none!important}}
#conv-overlay .st{text-align:center;font-weight:700;margin:42px 0 14px;font-size:16px}#conv-overlay .end{align-self:center;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.3);color:#fff;border-radius:14px;padding:12px 26px;font-weight:700;font-size:15px}
#conv-overlay .opt{display:block;width:100%;text-align:left;margin-top:8px;padding:13px 15px;border-radius:13px;border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.12);color:#fff;font-size:16px;font-weight:600}`;
        document.head.appendChild(st);
        el = document.createElement('div');
        el.id = 'conv-overlay'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Trò chuyện với Orion');
        el.innerHTML = `<div style="font-weight:800;font-size:17px">Trò chuyện với Orion</div><div class="log" aria-live="polite"></div><button type="button" class="orb" id="conv-orb"></button><div class="st" id="conv-state"></div><button type="button" class="end" id="conv-end">Kết thúc</button>`;
        document.body.appendChild(el);
        el.querySelector('#conv-orb').onclick = tap;
        el.querySelector('#conv-end').onclick = () => end();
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
        if (conv.on) return;
        if (!SR()) return showToast(REASON_MSG.unsupported, 'error');
        conv.on = true; conv.quiet = 0;
        ui().querySelector('.log').innerHTML = '';
        // Mở khóa giọng đọc ngay trong lần chạm này (iPhone chỉ cho phép phát tiếng sau khi người dùng chạm)
        try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; window.speechSynthesis.speak(u); } catch (e) { /* bỏ qua */ }
        navigator.wakeLock?.request('screen').then(l => { conv.lock = l; if (!conv.on) l.release(); }).catch(() => {});
        hear();
    }
    function end(say) {
        conv.on = false; conv.turn++;
        session?.cancel(); hush();
        conv.lock?.release?.().catch?.(() => {}); conv.lock = null;
        document.getElementById('conv-overlay')?.remove();
        if (say) speak(say);
        const box = document.getElementById('chat-messages'); if (box) box.scrollTop = box.scrollHeight;
    }
    function tap() {
        if (conv.state === 'listening') return session?.stop();
        if (conv.state === 'speaking') { hush(); return hear(); }
        if (conv.state === 'paused' || conv.state === 'asking') { conv.quiet = 0; return hear(); }
    }
    function hear() {
        if (!conv.on) return;
        const turn = ++conv.turn;
        setState('listening');
        let d = null;
        listen({
            onText: t => { if (turn !== conv.turn) return; d = d || line('me', ''); d.textContent = t; d.parentNode.scrollTop = 1e6; },
            done: ({ text, reason }) => {
                if (!conv.on || turn !== conv.turn) return;
                if (text && reason === 'ok') { conv.quiet = 0; return think(text); }
                if (d) d.style.opacity = .5;
                if (reason === 'silent' && ++conv.quiet < 2) return setTimeout(() => turn === conv.turn && hear(), 250);
                setState('paused', REASON_MSG[reason] || 'Em đang chờ, Sếp cần thì chạm vào em');
            }
        });
    }
    async function think(text) {
        const turn = ++conv.turn;
        if (STOP_RE.test(text.trim())) return end('Dạ, khi nào cần Sếp gọi em nhé.');
        setState('thinking');
        conv.replies = []; conv.ask = null;
        document.getElementById('chat-input').value = text;
        try { await handleChatSubmit(); } catch (e) { conv.replies.push('Dạ em bị gián đoạn, Sếp nói lại giúp em.'); }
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
        setState('speaking');
        speak(reply, { onEnd: () => {
            if (!conv.on || turn !== conv.turn || conv.state !== 'speaking') return;
            if (ask && !ask.voice) return setState('asking');
            setTimeout(() => conv.on && turn === conv.turn && hear(), 350);   // chờ loa tắt hẳn để mic không nghe tiếng của em
        } });
    }
    async function choose(o) {
        const turn = ++conv.turn;
        setState('thinking'); conv.replies = []; conv.ask = null;
        await o.run();
        const reply = (conv.replies || []).join('\n') || 'Dạ được ạ.'; conv.replies = null;
        if (!conv.on || turn !== conv.turn) return;
        line('tk', reply.replace(/[*#`]/g, '')); setState('speaking');
        speak(reply, { onEnd: () => conv.on && turn === conv.turn && conv.state === 'speaking' && setTimeout(() => turn === conv.turn && hear(), 350) });
    }
    document.addEventListener('visibilitychange', () => { if (document.hidden && conv.on) { conv.turn++; session?.cancel(); hush(); setState('paused'); } });

    window.ThuKyVoice = {
        start, end, listen, speakable, chunks,
        get active() { return conv.on; }, get state() { return conv.state; },
        /** index.html gọi khi có câu trả lời hiện ra trong chat */
        onReply(text) { if (conv.on && conv.replies) conv.replies.push(text); },
        /** Cần chọn: {say, options:[{label, run}], voice: true nếu trả lời được bằng lời} */
        onAsk(ask) { if (conv.on && conv.replies) conv.ask = ask; }
    };
})();
