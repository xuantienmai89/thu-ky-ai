const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'); let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { let f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
// Mô phỏng lỗi mic iPhone (WebKit 321436): điếc nếu mic từng bị cắt ngang, hoặc trước lượt nghe không có câu máy vừa nói xong
const FAKE = () => {
    const w = window; Object.assign(w, { __spoken: [], __starts: 0, __cut: false, __ttsEnd: 0, __tts: false, __deafs: 0, __allDeaf: false, __mute: false });
    class SR {
        start() { const bad = w.__err || (w.__strict && !navigator.userActivation.isActive ? 'not-allowed' : ''); if (bad) { setTimeout(() => { this.onerror?.({ error: bad }); this.onend?.(); }, 20); return; } w.__inTap = navigator.userActivation.isActive && !w.__spoken.length; this.on = true; w.__starts++; w.__rec = this; this.deaf = w.__allDeaf || w.__cut || w.__tts || Date.now() - w.__ttsEnd < 300 || (w.__starts > 1 && Date.now() - w.__ttsEnd > 3000); if (this.deaf) w.__deafs++; setTimeout(() => this.onstart?.(), 40); }
        quit() { if (!this.on) return; this.on = false; this.onend?.(); }
        stop() { if (this.on) { w.__cut = true; setTimeout(() => this.quit(), 50); } } abort() { if (this.on) { w.__cut = true; setTimeout(() => this.quit(), 10); } }
    }
    w.SpeechRecognition = w.webkitSpeechRecognition = SR;
    w.__say = (t, endMs = 3000) => { const r = w.__rec; if (!r?.on || r.deaf) return false; r.onspeechstart?.(); const x = [{ transcript: t }]; x.isFinal = true; r.onresult?.({ results: [x], resultIndex: 0 }); clearTimeout(r.t); r.t = setTimeout(() => r.quit(), endMs); return true; };
    let tm; const synth = { speak(u) { if (w.__mute) return; w.__spoken.push(u.text); w.__tts = true; if (w.__rec?.on) w.__overlap = true; setTimeout(() => u.onstart?.(), 5); tm = setTimeout(() => { w.__tts = false; w.__ttsEnd = Date.now(); u.onend?.(); }, 200); }, cancel() { clearTimeout(tm); w.__tts = false; }, getVoices: () => [{ lang: 'vi-VN', name: 'Linh' }] };
    Object.defineProperty(w, 'speechSynthesis', { value: synth }); w.SpeechSynthesisUtterance = function (t) { this.text = t; };
};
(async () => {
    await new Promise(r => srv.listen(8126, r));
    const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] }), sent = [], errs = [];
    async function open() {
        const ctx = await b.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1' });
        await ctx.route(u => !u.href.startsWith('http://localhost:8126'), rt => { if (!rt.request().url().includes('generativelanguage')) return rt.abort(); sent.push(rt.request().postDataJSON()); return rt.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify({ reply: 'Dạ em nghe rồi ạ.' }) }] }, finishReason: 'STOP' }] } }); });
        await ctx.addInitScript(FAKE); await ctx.addInitScript(() => { localStorage.setItem('thuky_gemini_api_key', 'SECRETKEY'); localStorage.setItem('thuky_ear_no', '1'); });
        const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto('http://localhost:8126/index.html'); await p.waitForTimeout(500);
        p.st = s => p.waitForFunction(x => ThuKyVoice.state === x, s, { timeout: 15000 }).then(() => true, () => false);
        p.talk = async (t, ms) => { const n = await p.evaluate(() => __starts); await p.waitForFunction(() => window.__rec?.on, null, { timeout: 6000 }).catch(() => {}); await p.waitForTimeout(60); return p.evaluate(([x, m]) => __say(x, m), [t, ms]); };
        return p;
    }
    let p = await open(); const heard = [];
    await p.click('#btn-conv');
    for (let i = 1; i <= 5; i++) { await p.st('listening'); heard.push(await p.talk('câu chuyện số ' + i, i % 2 ? 3000 : 900)); await p.waitForFunction(n => __spoken.filter(x => /nghe rồi/.test(x)).length >= n, i, { timeout: 9000 }).catch(() => {}); await p.waitForTimeout(100); }
    ok(heard.every(Boolean) && sent.length === 5, `nói chuyện 5 lượt liên tục: nghe được ${heard.filter(Boolean).length}/5, trả lời ${sent.length}/5`);
    ok(!await p.evaluate(() => window.__overlap), 'không bao giờ vừa nói vừa mở mic');
    if (heard.every(Boolean)) {
        await p.st('listening'); await p.waitForFunction(() => __rec.on); await p.waitForTimeout(5300); ok(/chưa nghe thấy/.test(await p.innerText('#conv-state')), 'im 5 giây: báo chưa nghe thấy'); await p.screenshot({ path: '/tmp/ip_listen.png' });
        ok(!/câu chuyện/.test(await p.evaluate(() => ThuKyVoice.diaryText())), 'nhật ký lỗi không chứa lời nói');
        p = await open(); await p.evaluate(() => { __allDeaf = true; }); await p.click('#btn-conv'); await p.waitForFunction(() => __spoken.some(x => /nói lại giúp em/.test(x)), null, { timeout: 16000 }); ok(true, 'mic điếc hẳn: Orion nói "chưa nghe được" thay vì im lặng');
        ok(await p.st('paused') && /micrô của bàn phím/.test(await p.innerText('#conv-state')), 'rồi chỉ sang micrô bàn phím'); await p.screenshot({ path: '/tmp/ip_paused.png' });
        const n = sent.length; await p.fill('#conv-text', 'em khỏe không'); await p.click('#conv-form button'); await p.waitForTimeout(4200); ok(sent.length === n + 1 && await p.evaluate(() => /nghe rồi/.test(__spoken.at(-1))), 'gõ hoặc đọc bằng bàn phím vẫn được trả lời thành tiếng');
        const k = sent.length; await p.fill('#conv-text', 'Công ty Vidu Xyz dư nợ 120 tỷ'); await p.click('#conv-form button'); await p.waitForTimeout(4200); ok(sent.length === k && await p.isVisible('#conv-overlay >> text=Lưu thành việc Mật'), 'ô gõ cũng giữ lại dữ liệu khách hàng');
        p = await open(); await p.evaluate(() => { __mute = true; }); await p.click('#btn-conv'); ok(await p.st('listening') && /loa chưa phát/.test(await p.innerText('#conv-state')), 'loa kẹt: vẫn nghe và báo rõ');
        p = await open(); await p.click('#btn-mic'); ok(await p.talk('chào em buổi tối', 900), 'nút mic thường cũng nghe được'); await p.waitForTimeout(1500); ok(/buổi tối/.test(JSON.stringify(sent.at(-1).contents)), 'và gửi đúng câu');
    }
    p = await open(); await p.click('#btn-mic'); await p.waitForTimeout(150); ok(await p.evaluate(() => __starts === 1 && __inTap), 'nút mic: lần đầu bật mic ngay trong cú chạm');
    for (const [e, re] of [['not-allowed', /Đóng hẳn app rồi mở lại/], ['service-not-allowed', /Bật Đọc chính tả/], ['audio-capture', /Micrô đang bận/]]) { p = await open(); await p.evaluate(x => { __err = x; }, e); await p.click('#btn-mic'); await p.waitForTimeout(400); const t = await p.innerText('#toast-container'); ok(re.test(t) && /Chép lỗi/.test(t), 'báo đúng nguyên nhân: ' + e); }
    await p.screenshot({ path: '/tmp/ip_err.png' });
    ok(!errs.length, 'không có lỗi JavaScript ' + errs.join('|'));
    await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})();
