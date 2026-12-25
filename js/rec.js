/*!
 * Orion — Ghi âm họp ngay trong app (v9.0)
 *  Thu tiếng bằng micro của máy, nén MP3 trên máy (js/rec-worker.js), cứ 5 giây cất một khúc vào IndexedDB "thuky_ghiam".
 *  App bị đóng, hết pin hay lỗi giữa chừng thì mất nhiều nhất vài giây cuối: mở lại app là thấy bản ghi dở, làm biên bản hoặc ghi tiếp.
 *  Có cuộc gọi, khóa máy, sang app khác: micro bị ngắt thì tự mở lại, ghi nhớ quãng bị mất và nói thật với Sếp lẫn AI.
 *  Bấm Dừng thì chuyển cho js/meet.js làm biên bản như mọi file ghi âm khác. Trước lúc đó tiếng không rời khỏi máy.
 */
(function (root) {
    'use strict';
    const node = typeof module !== 'undefined' && module.exports, Core = node ? require('./core.js') : root.ThuKyCore, MIN = 6e4;
    const nfc = t => String(t ?? '').normalize('NFC'), fold = t => Core.fold(nfc(t)).replace(/[^a-z0-9]+/g, ' ').trim(), two = n => String(n).padStart(2, '0');

    // ---------- Phần tính toán thuần (tests/rec.test.js) ----------
    const clock = t => { t = Math.max(0, Math.floor(t || 0)); return `${two(Math.floor(t / 60))}:${two(t % 60)}`; };
    const CALL = '^(?:em oi |thu ky oi |orion oi |orion )?(?:em )?', TAIL = '(?: (?:di|em|nhe|nha|giup|voi|cho|anh|sep|toi|luon|nao|a|oi|duoc roi|roi))*$', REC = '(?:ghi|thu) am', MEET = '(?: lai)?(?: (?:cuoc |buoi )?hop(?: nay)?)?';
    const RE = Object.entries({ pause: `(?:tam (?:dung|ngung|nghi)) ghi(?: am)?`, stop: `(?:(?:dung|ngung|tat|ket thuc|thoi) ${REC}${MEET}|${REC}${MEET} xong)`, resume: `(?:ghi(?: am)? tiep|tiep tuc ghi(?: am)?)`, mark: `danh dau (?:cho|doan|y|luc|khuc) (?:nay|vua roi|do)`, start: `(?:(?:bat dau|bat|mo) )?${REC}${MEET}` }).map(([k, r]) => [k, new RegExp(CALL + r + TAIL)]);
    const NOT_NOW = /\b(?:luc|gio|mai|mot|kia|ngay|tuan|thang|hom|khong|truoc|qua|chua|sao|the nao|thanh|bien ban|file|ghi chu|khi)\b/;
    /** { do: start | stop | pause | resume | mark, name? } hoặc null. name: tên cuộc họp Sếp nói kèm */
    function understand(text) {
        const f = fold(text); for (const [k, r] of RE) if (r.test(f)) return { do: k };
        const m = nfc(text).trim().match(/(?:ghi|thu) âm(?: lại)? (?:cuộc |buổi )?họp\s+(.+)$/iu); if (!m || !new RegExp(`${CALL}(?:(?:bat dau|bat|mo) )?${REC}(?: lai)? (?:cuoc |buoi )?hop `).test(f)) return null;
        const name = (' ' + m[1]).replace(/(?:\s+(?:đi|em|nhé|nha|giúp|cho|anh|sếp|tôi|luôn|nào|ạ))*[\s.!?…]*$/iu, '').replace(/^\s*này\s*/iu, '').trim(); return !name || name.split(/\s+/).length > 8 || NOT_NOW.test(fold(name)) ? null : { do: 'start', name };
    }
    const hm = t => { const d = new Date(t); return `${two(d.getHours())}:${two(d.getMinutes())}`; };
    const span = ms => ms < 59500 ? `${Math.max(1, Math.round(ms / 1000))} giây` : `${Math.round(ms / MIN)} phút`;
    /** Quãng bị mất ngoài ý Sếp (cuộc gọi, khóa máy, app bị đóng) */
    function lostText(r) {
        const l = (r?.gaps || []).filter(g => !g.by), at = g => `ở ${clock(g.t)}${l.length > 1 ? '' : ','} mất khoảng ${span(g.ms)}`; if (!l.length) return '';
        return l.length === 1 ? `Bản ghi bị ngắt ${at(l[0])}.` : `Bản ghi bị ngắt ${l.length} lần: ${l.slice(0, 5).map(at).join(', ')}${l.length > 5 ? '…' : ''}.`;
    }
    /** Lời dặn thêm cho AI lúc viết biên bản */
    function context(r) {
        const out = [], at = l => l.map(x => clock(x.t)).join(', ');
        if (r?.marks?.length) out.push(`Sếp bấm đánh dấu quan trọng ở các mốc ${at(r.marks)}. Điều được nói trong khoảng một phút quanh mỗi mốc phải có mặt trong decisions, items hoặc points.`);
        if (r?.gaps?.length) out.push(`Bản ghi thiếu một quãng ngay sau các mốc ${at(r.gaps)}. Đừng suy đoán phần thiếu.`);
        return out.length ? out.join('\n') + '\n' : '';
    }
    const calc = { understand, lostText, context, clock }; if (node) { module.exports = calc; return; }

    // ---------- Kho tạm trên máy: mỗi buổi một phiếu, mỗi 5 giây một khúc ----------
    let dbp = null;
    const db = () => dbp || (dbp = new Promise((ok, no) => { const r = indexedDB.open('thuky_ghiam', 1); r.onupgradeneeded = () => { r.result.createObjectStore('ghi', { keyPath: 'id' }); r.result.createObjectStore('khuc'); }; r.onsuccess = () => ok(r.result); r.onerror = () => { dbp = null; no(r.error); }; }));
    async function tx(mode, fn) { const d = await db(); return new Promise((ok, no) => { const t = d.transaction(['ghi', 'khuc'], mode), q = fn(t.objectStore('ghi'), t.objectStore('khuc')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error || new Error('kho')); }); }
    const range = id => IDBKeyRange.bound([id, 0], [id, Infinity]);
    /** Xếp hàng mọi lần ghi của một buổi. Hết chỗ thì giữ trong bộ nhớ, lần sau ghi bù */
    function store(c) {
        return c.writing = c.writing.then(async () => {
            do { const [n, buf] = c.spill[0] || []; await tx('readwrite', (g, k) => { if (buf) k.put(buf, [c.m.id, n]); g.put(JSON.parse(JSON.stringify(c.m))); }); if (buf) c.spill.shift(); } while (c.spill.length); c.full = false;
        }).catch(e => { console.warn('Ghi âm trong app:', e); if (c.full) return; c.full = true; showToast('Máy sắp hết chỗ nên em đang giữ phần mới trong bộ nhớ. Sếp đừng đóng app tới khi xong biên bản.', 'error'); });
    }
    async function fileOf(c) { await c.writing; const got = await tx('readonly', (g, k) => k.getAll(range(c.m.id))), all = [...got, ...c.spill.map(x => x[1])]; return new File(all, `${c.m.title.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Ghi am'}.mp3`, { type: 'audio/mp3', lastModified: c.m.beat }); }
    const remove = id => tx('readwrite', (g, k) => { g.delete(id); k.delete(range(id)); });

    // ---------- Micro ----------
    const M = () => root.ThuKyMeet, P = () => root.ThuKyPlanner, U = () => P().ui, wait = ms => new Promise(r => setTimeout(r, ms));
    const MIC = { audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true, channelCount: 1 } }, MAX = 6 * 3600, QUIET = 10 * MIN;   // lọc ồn và lọc vang được làm cho người nói sát máy, sẽ cắt mất người ngồi xa
    let cur = null, free = null, tick = 0, wake = null;
    const live = () => !!cur && cur.on !== 'nghi', supported = () => !!(navigator.mediaDevices?.getUserMedia && (window.AudioContext || window.webkitAudioContext) && window.AudioWorkletNode && window.Worker && window.indexedDB);
    const apple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || /Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
    /** App mở từ màn hình chính chỉ giữ sáng được màn hình từ iOS 18.4 (WebKit 254545) */
    const dims = () => { const v = navigator.userAgent.match(/OS (\d+)_(\d+)/); return !navigator.wakeLock || !!v && navigator.standalone === true && +v[1] * 100 + +v[2] < 1804; };
    const pos = c => c.base + c.got;
    const fresh = (m, x) => ({ m, on: 'mo', base: m.sec, got: 0, t0: 0, fed: 0, heard: 0, talk: 0, noise: .01, level: 0, tries: 0, next: 0, spill: [], writing: Promise.resolve(), ...x });
    /** Phải gọi ngay trong cú chạm: iPhone chỉ cho mở đường tiếng lúc đó */
    function wire(c) {
        const A = window.AudioContext || window.webkitAudioContext, old = c.ctx; c.ctx = new A(); c.src = null; c.ctx.resume().catch(() => {}); if (old && old.state !== 'closed') old.close().catch(() => {});
        const ctx = c.ctx; c.wired = ctx.audioWorklet.addModule('js/ear-worklet.js?v=f5fa0d0c').then(() => {
            if (c.ctx !== ctx) return; const n = new AudioWorkletNode(ctx, 'orion-ear', { numberOfInputs: 1, numberOfOutputs: 1 }), mute = ctx.createGain(); mute.gain.value = 0; n.connect(mute); mute.connect(ctx.destination); n.port.onmessage = e => { if (c.ctx === ctx) frame(c, e.data); }; c.node = n; press(c).postMessage({ open: ctx.sampleRate });
        }); c.wired.catch(() => {});
    }
    function press(c) {
        if (c.worker) return c.worker; const w = c.worker = new Worker('js/rec-worker.js?v=9edbd70a');
        w.onmessage = ({ data: d }) => { if (d.part) { c.spill.push([c.m.n++, d.part]); c.m.sec += d.sec; c.m.beat = Date.now(); store(c); } else if (d.ended) c.ended?.(); else if (d.error) broke(d.error); };
        const broke = e => { console.warn('Bộ nén:', e); if (c.worker !== w) return; w.terminate(); c.worker = null; c.ended?.(); if (c.on === 'ghi' && c.ctx) press(c).postMessage({ open: c.ctx.sampleRate }); };
        w.onerror = e => { e.preventDefault?.(); broke(e.message); }; return w;
    }
    const drop = c => { try { c.src?.disconnect(); } catch (e) { /* đã ngắt */ } c.stream?.getTracks().forEach(t => t.stop()); c.src = c.stream = null; };
    async function listen(c) {
        const s = await navigator.mediaDevices.getUserMedia(MIC); try { await c.wired; } catch (e) { s.getTracks().forEach(t => t.stop()); throw e; }
        if (cur !== c || c.on === 'nghi') { s.getTracks().forEach(t => t.stop()); return false; }
        drop(c); c.stream = s; c.src = c.ctx.createMediaStreamSource(s); c.src.connect(c.node); return true;
    }
    function frame(c, f) {
        if (c.on === 'nghi' || cur !== c) return;
        let s = 0, top = 0; for (let i = 0; i < f.length; i++) { s += f[i] * f[i]; const a = Math.abs(f[i]); if (a > top) top = a; } const now = Date.now(), rms = Math.sqrt(s / f.length);
        if (!c.t0) { c.t0 = c.heard = c.talk = now; } if (c.on !== 'ghi') { c.on = 'ghi'; paint(); }
        c.fed = now; c.got += f.length / c.ctx.sampleRate; if (top > 0) c.heard = now; c.level = Math.max(rms, c.level * .82); c.noise += (rms - c.noise) * (rms < c.noise ? .3 : .002); if (rms > Math.max(.0012, c.noise * 2.2)) { c.talk = now; }
        press(c).postMessage({ f }, [f.buffer]); meter(c, now);
        // Đồng hồ đi nhanh hơn tiếng nhận được: đã mất một quãng. Chờ 1,5 giây cho chắc, vì trang bị khựng thì tiếng tới dồn sau chứ không mất
        const behind = now - c.t0 - c.got * 1000; if (behind < 3000) { c.lag = null; c.t0 += behind * .001; return; }   // đồng hồ của micro và của máy lệch nhau chút ít: bù dần, để họp dài không bị báo nhầm
        if (!c.lag) c.lag = { at: now, t: pos(c) }; if (now - c.lag.at < 1500) return;
        c.m.gaps.push({ t: c.lag.t, ms: behind }); c.t0 += behind; c.lag = null; store(c); showToast(`Vừa bị ngắt khoảng ${span(behind)}. Em đã ghi tiếp ạ.`, 'info');
    }
    /** Mỗi giây: tiếng còn vào không, có ai nói không */
    function watch() {
        const c = cur; if (!c) return; if (!live()) return paint(); const now = Date.now(), dead = c.fed && now - c.fed > 3000; c.mute = !dead && c.heard && now - c.heard > (c.stream?.getAudioTracks().some(t => t.readyState === 'live' && !t.muted) ? 30000 : 6000);   // vài loại micro tự cắt về im lặng tuyệt đối khi không ai nói
        if (dead && c.on === 'ghi') { c.on = 'ngat'; c.worker?.postMessage({ save: 1 }); } if ((dead || c.mute && c.tries < 4) && now >= c.next) heal(c); else if (!dead && !c.mute && c.fed) c.tries = 0;
        c.quiet = c.on === 'ghi' && !c.mute && now - c.talk > QUIET; if (pos(c) > MAX) { pause(); showToast('Đã ghi 6 tiếng nên em tạm dừng. Sếp chạm thanh ghi âm để làm biên bản hoặc ghi tiếp.', 'info'); } paint();
    }
    async function heal(c) {
        if (c.healing) return; c.healing = true; c.next = Date.now() + Math.min(30000, 2500 * 2 ** c.tries++); const fine = () => Date.now() - c.fed < 700 && Date.now() - c.heard < 1500;
        try {
            if (c.ctx.state !== 'running') await Promise.race([c.ctx.resume().catch(() => {}), wait(1000)]); await wait(600);
            if (fine() || cur !== c || !live() || document.hidden) return; if (c.tries > 2) wire(c); await listen(c);
        } catch (e) { console.warn('Mở lại micro:', e.name, e.message); } finally { c.healing = false; }
    }
    const awake = async () => { if (!live() || document.hidden || wake && !wake.released) return; wake = await navigator.wakeLock?.request('screen').catch(() => null) || null; if (!live()) sleep(); }, sleep = () => { wake?.release?.().catch?.(() => {}); wake = null; };
    /** Hai cửa sổ cùng mở app: chỉ một bên được ghi */
    const only = () => free ? true : !navigator.locks ? true : new Promise(ok => navigator.locks.request('thuky-ghiam', { ifAvailable: true }, l => { if (!l) return ok(false); ok(true); return new Promise(r => { free = r; }); }).catch(() => ok(true)));
    const WHY = e => e.name === 'NotAllowedError' || e.name === 'SecurityError' ? `App chưa được dùng micro. ${apple() ? 'Sếp đóng hẳn app, mở lại rồi chọn Cho phép' : 'Sếp bấm biểu tượng cạnh địa chỉ web, bật Micrô rồi thử lại'} giúp em.` : e.name === 'NotFoundError' ? 'Máy này không có micro.' : e.name === 'other' ? 'App đang ghi âm ở cửa sổ khác. Sếp dừng bên đó trước giúp em.' : 'Micro đang bận ở app khác như Zalo hay Teams. Sếp tắt bên đó rồi thử lại giúp em.';

    // ---------- Bắt đầu, dừng, ghi tiếp ----------
    /** Gọi ngay trong cú chạm */
    async function go(c) {
        root.ThuKyVoice.end(); window.speechSynthesis?.cancel(); wire(c); const mic = listen(c); mic.catch(() => {});
        try {
            if (!await only()) throw Object.assign(new Error('other'), { name: 'other' }); if (!await mic) return false; c.on = 'ghi'; c.t0 = 0; c.fed = Date.now(); clearInterval(tick); tick = setInterval(watch, 1000); awake(); await store(c); paint(); return true;
        } catch (e) { console.warn('Ghi âm trong app:', e.name, e.message); c.on = 'nghi'; close(c); showToast(WHY(e), 'error'); return false; }
    }
    function close(c) { drop(c); const x = c.ctx; c.ctx = c.node = null; if (x && x.state !== 'closed') x.close().catch(() => {}); sleep(); document.getElementById('ghi-toi')?.remove(); }
    async function begin(ev, title) {
        if (cur) return panel(); if (!supported()) return showToast('Máy này chưa ghi được trong app. Sếp ghi bằng app Ghi âm rồi chọn file giúp em.', 'error');
        const now = Date.now(), c = cur = fresh({ id: 'g' + now.toString(36) + Math.random().toString(36).slice(2, 6), at: now, beat: now, title: ev?.title || title || `Cuộc họp ${hm(now)}`, date: todayISO, auto: !ev && !title, ev: ev ? { id: ev.id, title: ev.title, date: ev.date, time: ev.time, seriesId: ev.seriesId } : null, n: 0, sec: 0, marks: [], gaps: [] }); paint();
        if (await go(c)) { if (c.m.ev) root.ThuKyBell?.seen(c.m.ev.id); return panel(); } if (cur === c) { cur = null; free?.(); free = null; paint(); }
    }
    async function pause() {
        const c = cur; if (!live() || c.on === 'mo') return; c.on = 'nghi'; c.offAt = Date.now(); close(c); const w = c.worker;
        if (w) { await Promise.race([new Promise(ok => { c.ended = ok; w.postMessage({ end: 1 }); }), wait(4000)]); c.ended = null; w.terminate(); c.worker = null; } c.base = c.m.sec; c.got = 0; await store(c); paint();
    }
    async function resume() {
        const c = cur; if (!c || live()) return; const at = { t: c.m.sec, ms: Date.now() - (c.offAt || c.m.beat), ...(c.left ? {} : { by: 1 }) }; Object.assign(c, { on: 'mo', base: c.m.sec, got: 0, t0: 0, tries: 0, next: 0, lag: null }); paint();
        if (!await go(c)) { paint(); return; } if (at.ms > 3000) c.m.gaps.push(at); c.left = false; store(c); panel();
    }
    function mark() { const c = cur; if (!live() || c.on === 'mo') return; c.m.marks.push({ t: pos(c) }); store(c); showToast(`⭐ Đã đánh dấu ở ${clock(pos(c))}`, 'success'); document.dispatchEvent(new CustomEvent('ghi-dau')); }
    async function forget(c) { await pause(); if (cur === c) cur = null; clearInterval(tick); await c.writing; await remove(c.m.id).catch(() => {}); if (!cur) { free?.(); free = null; } paint(); }
    /** Dừng rồi chuyển sang chọn cuộc họp và làm biên bản */
    async function finish() {
        const c = cur; if (!c) return; if (c.on === 'mo') return; root.ThuKyVoice.end(); await pause(); let file; try { file = await fileOf(c); } catch (e) { console.warn('Ghi âm trong app:', e); return showToast('Em chưa đọc được phần đã ghi. Sếp chạm lại giúp em, tiếng vẫn còn trên máy.', 'error'); } const sec = file.size / 6000; if (cur !== c) return;
        if (sec < 2) { await forget(c); P().closeSheet(); return showToast('Chưa ghi được tiếng nào nên em bỏ bản này.', 'info'); }
        const u = U(), ev = c.m.ev && (meetings().find(e => e.id === c.m.ev.id) || c.m.ev);
        M().setup(file, ev, {
            head: 'Xong buổi ghi âm', note: [`Đã ghi ${span(sec * 1000)}.`, lostText(c.m)].filter(Boolean).join(' '), title: c.m.title, date: c.m.date, noGuess: true, auto: c.m.auto, hours: { from: hm(c.m.at), to: hm(c.offAt || c.m.beat) }, rec: { dur: sec, marks: c.m.marks, gaps: c.m.gaps, own: true },
            acts: [u.btn('Ghi tiếp', resume), u.btn('Lưu file ghi âm', () => share(file)), u.btn('Bỏ', async () => { if (!confirm(`Bỏ hẳn ${span(sec * 1000)} đã ghi? Không lấy lại được.`)) return; await forget(c); P().closeSheet(); showToast('Đã bỏ bản ghi.', 'success'); })],
            done: async (id, kept) => { if (kept) return forget(c); c.m.to = id; if (cur === c) cur = null; clearInterval(tick); await store(c); free?.(); free = null; paint(); }   // máy hết chỗ: giữ các khúc tới khi biên bản xong
        });
    }
    async function share(file) {
        if (apple() && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') showToast('Chưa mở được bảng Chia sẻ, Sếp chạm lại giúp em.', 'error'); } return; }
        const url = URL.createObjectURL(file), a = document.createElement('a'); a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), MIN); showToast('Đã tải file ghi âm.', 'success');
    }

    // ---------- Giao diện ----------
    const CSS = `body.dang-ghi #toast-container{margin-top:52px}#ghi-bar{display:flex;align-items:center;gap:8px;min-height:48px;padding:4px 10px 4px 14px;background:#7f1d1d;color:#fff;font-size:14px;font-weight:700}#ghi-bar.lo{background:#f59e0b;color:#1c1917}#ghi-bar.nghi{background:#334155}
#ghi-bar button{min-height:40px;border-radius:11px;padding:0 12px;font:inherit;font-size:13.5px;color:inherit;background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.35);white-space:nowrap}#ghi-bar button.t{flex:1;min-width:0;background:none;border:0;padding:0;text-align:left;overflow:hidden;text-overflow:ellipsis;font-size:14px}#ghi-bar button.p{background:#fff;color:#7f1d1d;border-color:#fff}#ghi-bar.lo button.p{color:#78350f}#ghi-bar.nghi button.p{color:#0B4A7A}
.ghi-m{height:10px;border-radius:9px;background:rgba(100,116,139,.25);overflow:hidden;margin:6px 0 10px}.ghi-m i{display:block;height:100%;width:100%;background:#16a34a;transform:scaleX(0);transform-origin:left;transition:transform .12s linear}.ghi-big{font-size:46px;font-weight:800;font-variant-numeric:tabular-nums;line-height:1.1;text-align:center;margin-top:6px}.ghi-st{text-align:center;font-weight:700;font-size:14px;margin:4px 0}.ghi-st.lo{color:#b45309}.dark .ghi-st.lo{color:#fbbf24}
#ghi-toi{position:fixed;inset:0;z-index:64;background:#000;color:#6b7280;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;font-weight:700;user-select:none;-webkit-user-select:none;touch-action:manipulation}#ghi-toi b{font-size:40px;font-variant-numeric:tabular-nums}#ghi-toi.lo{color:#f59e0b}`;
    const bad = c => c.on === 'ngat' || c.mute || c.quiet, say = c => c.on === 'mo' ? 'Đang mở micro…' : c.on === 'nghi' ? c.left ? 'App bị đóng khi đang ghi. Phần đã ghi vẫn còn.' : 'Đang tạm dừng' : c.on === 'ngat' ? 'Micro bị ngắt, em đang mở lại…' : c.mute ? 'Em chưa nghe thấy tiếng nào vào micro' : c.quiet ? 'Lâu rồi không có ai nói. Dừng ghi chưa ạ?' : 'Đang ghi';
    const style = () => { if (document.getElementById('ghi-style')) return; const s = document.createElement('style'); s.id = 'ghi-style'; s.textContent = CSS; document.head.appendChild(s); };
    let shown = '';
    function paint() {
        const c = cur, host = document.querySelector('header.app-header'); let bar = document.getElementById('ghi-bar'); document.body.classList.toggle('dang-ghi', !!c); if (!c) { bar?.remove(); shown = ''; return; }   // khung nhắc nằm dưới thanh ghi âm, không che nút Dừng
        style(); if (!bar) { bar = document.createElement('div'); bar.id = 'ghi-bar'; host.prepend(bar); shown = ''; }
        const b = (label, fn, cls = '', name = '') => { const n = document.createElement('button'); n.type = 'button'; n.className = cls; n.textContent = label; if (name) n.setAttribute('aria-label', name); n.onclick = fn; return n; }, kind = c.on === 'nghi' ? 'nghi' : c.on === 'mo' ? 'mo' : 'ghi';
        if (shown !== kind) { shown = kind; bar.replaceChildren(b('', panel, 't', 'Mở bảng ghi âm'), ...(kind === 'ghi' ? [b('⭐', mark, '', 'Đánh dấu chỗ này'), b('Dừng', finish, 'p')] : kind === 'nghi' ? [b('Ghi tiếp', resume), b('Làm biên bản', finish, 'p')] : [])); }
        bar.className = bad(c) && kind === 'ghi' ? 'lo' : kind === 'nghi' ? 'nghi' : ''; const time = clock(pos(c)), text = `${kind === 'nghi' ? '⏸' : '●'} ${time} ${bad(c) && kind === 'ghi' ? say(c) : c.m.title}`, t = bar.firstChild; if (t.textContent !== text) t.textContent = text;
        document.querySelectorAll('[data-ghi]').forEach(e => { const v = e.dataset.ghi === 'gio' ? time : e.dataset.ghi === 'dong' ? `● ${time} ${say(c)}` : say(c); if (e.textContent !== v) e.textContent = v; e.classList.toggle('lo', bad(c)); }); document.getElementById('ghi-toi')?.classList.toggle('lo', bad(c));
    }
    let drawn = 0; const meter = (c, now) => { if (now - drawn < 120 || document.hidden) return; drawn = now; const v = Math.min(1, Math.sqrt(c.level / .12)); document.querySelectorAll('.ghi-m i').forEach(e => { e.style.transform = `scaleX(${v.toFixed(3)})`; }); };
    /** Màn hình đen: đỡ tốn pin, không chạm nhầm */
    function dark() {
        P().closeSheet(); style(); const d = document.createElement('div'); d.id = 'ghi-toi'; d.innerHTML = '<b data-ghi="gio"></b><span data-ghi="chu"></span><small>Chạm hai lần để sáng lại</small>'; let last = 0; d.onclick = e => { if (e.timeStamp - last < 600) d.remove(); last = e.timeStamp; }; document.body.appendChild(d); paint();
    }
    function panel() {
        const c = cur; if (!c) return; const u = U(); if (c.on === 'nghi') {
            const box = u.sheet(c.m.title); box.insertAdjacentHTML('beforeend', '<div class="ghi-big" data-ghi="gio"></div><div class="ghi-st" data-ghi="chu"></div>'); paint();
            u.acts(box, u.btn('Làm biên bản', finish, 'p'), u.btn('Ghi tiếp', resume)); return;
        }
        const box = u.sheet(c.m.title); box.insertAdjacentHTML('beforeend', '<div class="ghi-big" data-ghi="gio"></div><div class="ghi-st" data-ghi="chu"></div><div class="ghi-m" aria-hidden="true"><i></i></div>');
        u.acts(box, u.btn('⭐ Đánh dấu', mark, 'p'), u.btn('✍ Ghi nhanh', () => jot(c)), u.btn('🌙 Màn hình tối', dark), u.btn('⏸ Tạm dừng', async () => { await pause(); if (cur === c && document.contains(box)) panel(); }), u.btn('■ Dừng, làm biên bản', finish));
        const list = document.createElement('div'), draw = () => { list.innerHTML = ''; if (c.m.marks.length) u.head(list, 'Đã đánh dấu'); c.m.marks.map((x, i) => [x, i]).reverse().forEach(([x, i]) => u.row(list, clock(x.t), '', u.btn('Bỏ', () => { c.m.marks.splice(i, 1); store(c); draw(); }))); }; box.appendChild(list);
        box.insertAdjacentHTML('beforeend', `<p style="font-size:12.5px;color:#64748b;margin-top:12px">${apple() ? 'Để app mở và màn hình sáng. Khóa máy hoặc sang app khác thì iPhone có thể ngắt micro; quay lại là em ghi tiếp.' : 'Cứ để app này mở, Sếp dùng cửa sổ khác bình thường. Đừng để máy ngủ.'} Đóng bảng này vẫn ghi.</p>`);
        document.addEventListener('ghi-dau', draw); draw(); u.onClose(() => document.removeEventListener('ghi-dau', draw)); paint();
    }
    /** Ghi nhanh trong lúc đang ghi âm: AI dùng cả hai khi viết biên bản */
    function jot(c) {
        const ev = c.m.ev && meetings().find(e => e.id === c.m.ev.id); root.ThuKyMinutes.desk(ev); const box = document.querySelector('#pl-sheet .in'), name = box.querySelector('#mn-name'), d = document.createElement('button'); if (name && !name.value) { name.value = c.m.title; name.onchange(); }
        d.type = 'button'; d.className = 'pl-b'; d.dataset.ghi = 'dong'; d.style.cssText = 'width:100%;margin-bottom:10px;text-align:left'; d.onclick = panel; box.prepend(d); paint();
    }
    /** Bảng trước khi ghi. ev: cuộc họp trong lịch; name: tên Sếp nói kèm */
    function open(ev, name = '') {
        if (cur) return cur.on === 'nghi' ? finish() : panel(); root.ThuKyVoice.end();
        const today = meetings().filter(e => !e.work && !e.allDay && e.date === todayISO), ks = fold(name).split(' ').filter(k => k && k !== 'voi'); if (!ev?.title) ev = name ? today.find(e => ks.length && ks.every(k => ` ${fold(e.title)} `.includes(` ${k} `))) : root.ThuKyMinutes.current();
        const u = U(), box = u.sheet('Ghi âm cuộc họp'), own = name ? `Họp ${name}` : ''; if (ev) u.row(box, ev.title, [ev.time, ev.location?.trim()].filter(Boolean).join(', ')); else box.insertAdjacentHTML('beforeend', `<input id="ghi-ten" aria-label="Tên cuộc họp" placeholder="Tên cuộc họp" value="${escapeHTML(own)}">`);
        const l = ['Nhớ báo người dự là có ghi âm.', apple() ? 'Để app mở và màn hình sáng, đặt máy giữa bàn. Khóa máy hoặc sang app khác thì iPhone có thể ngắt micro; quay lại là em ghi tiếp.' : 'Cứ để app này mở, Sếp dùng cửa sổ khác bình thường. Họp trực tuyến mà đeo tai nghe thì em chỉ nghe được tiếng của Sếp.', dims() ? 'Máy này không cho app giữ sáng màn hình. Trong lúc họp, Sếp tắt Tự động khóa trong Cài đặt máy, mục Màn hình & Độ sáng.' : '', 'Họp dài thì cắm sạc. Lỡ tắt app thì phần đã ghi vẫn còn, chỉ mất vài giây cuối.'];
        box.insertAdjacentHTML('beforeend', `<ul style="margin:10px 0 0;padding-left:18px;list-style:disc">${l.filter(Boolean).map(x => `<li>${x}</li>`).join('')}</ul>`); const b = u.btn('● Bắt đầu ghi', () => { b.disabled = true; begin(ev, box.querySelector('#ghi-ten')?.value.trim()).finally(() => { b.disabled = false; }); }, 'p'); u.acts(box, b);
    }
    function handleLocal(f, text) {
        const a = understand(text); if (!a) return null; if (a.do === 'start') { open(null, a.name); return { opened: true }; }
        if (!cur) return a.do === 'stop' ? { reply: 'Dạ, em đang không ghi âm ạ.' } : null; if (a.do === 'stop') { finish(); return { opened: true }; }
        if (a.do === 'mark') { if (!live()) return null; mark(); return { reply: `Dạ, em đã đánh dấu ở ${clock(pos(cur))} ạ.` }; } if (a.do === 'pause') { pause(); return { reply: 'Dạ, em tạm dừng ghi rồi ạ.' }; }
        resume(); return { opened: true };
    }
    /** Lần trước app bị đóng khi đang ghi: đưa bản dở lên thanh ghi âm */
    async function init(n = 0) {
        try {
            const l = (await tx('readonly', g => g.getAll())).sort((a, b) => a.at - b.at); if (!l.length || cur) return;
            if (!await only()) { if (n < 4) setTimeout(() => init(n + 1), [700, 2500, 8000, 30000][n]); return; }   // cửa sổ khác đang ghi, hoặc trang cũ vừa tải lại chưa kịp nhả chỗ
            const recs = await M().all().catch(() => []);
            for (const m of l) { const r = m.to && recs.find(x => x.id === m.to); if (m.sec < 2 || r && r.status !== 'work' && r.status !== 'stop') await remove(m.id); else if (!r && !cur) cur = fresh(m, { on: 'nghi', left: true }); }
            if (cur) { paint(); showToast(`Lần trước đang ghi "${cur.m.title}" thì app bị đóng. Em giữ được ${span(cur.m.sec * 1000)}.`, 'info', { label: 'Xem', fn: panel }); } else { free?.(); free = null; }
        } catch (e) { console.warn('Kho ghi âm tạm:', e); }
    }
    document.addEventListener('visibilitychange', () => { if (!live()) return; if (document.hidden) return cur.worker?.postMessage({ save: 1 }); cur.next = 0; cur.tries = 0; awake(); watch(); });
    root.addEventListener('beforeunload', e => { if (live() || cur?.spill.length) { e.preventDefault(); e.returnValue = ''; } });
    /** Tiếng của bản ghi chưa cất được vào kho chính */
    const audio = async id => { const m = (await tx('readonly', g => g.getAll()).catch(() => [])).find(x => x.to === id); return m ? new Blob(await tx('readonly', (g, k) => k.getAll(range(m.id))), { type: 'audio/mp3' }) : null; };
    async function wipe() { const c = cur; if (c) { await pause(); await c.writing; cur = null; clearInterval(tick); free?.(); free = null; paint(); } const keys = await tx('readonly', (g, k) => k.getAllKeys()), out = { ghi: await tx('readonly', g => g.getAll()), khuc: (await tx('readonly', (g, k) => k.getAll())).map((b, i) => [keys[i], b]) }; await tx('readwrite', (g, k) => { g.clear(); k.clear(); }); return out; }
    async function putBack({ ghi, khuc }) { await tx('readwrite', (g, k) => { khuc.forEach(([i, b]) => k.put(b, i)); ghi.forEach(m => g.put(m)); }); if (!cur) await init(); }
    root.ThuKyRec = { ...calc, supported, open, begin, pause, resume, mark, finish, panel, init: () => init(), handleLocal, knows: t => { const a = understand(t); return !!a && (a.do === 'start' || a.do === 'stop' || !!cur); }, audio, wipe, putBack, get live() { return live(); }, get event() { return live() && cur.m.ev?.id || ''; }, get state() { return cur?.on || ''; }, _: { get cur() { return cur; }, watch } };
})(typeof window !== 'undefined' ? window : globalThis);
