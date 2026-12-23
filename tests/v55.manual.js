const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), U = 'http://localhost:8133/index.html'; let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
// Loa trên máy giả: nhớ câu đã đọc
const FAKE = () => {
    const w = window, t = new EventTarget(); w.__said = []; let tm; localStorage.setItem('thuky_gemini_api_key', 'khoa-thu');
    Object.assign(t, { speak(u) { if (u.volume === 0) return; w.__said.push(u.text); u.onstart?.(); tm = setTimeout(() => u.onend?.(), 20); }, cancel() { clearTimeout(tm); }, getVoices: () => [{ name: 'Linh', voiceURI: 'linh', lang: 'vi-VN', localService: true }] });
    Object.defineProperty(w, 'speechSynthesis', { value: t }); w.SpeechSynthesisUtterance = function (x) { this.text = x; };
    w.__played = 0; w.__live = []; addEventListener('DOMContentLoaded', () => { const o = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { if (!this.__seen) { this.__seen = 1; this.addEventListener('ended', () => { if (this.duration > 0.1) w.__played++; }); } w.__live.push(this); return o.call(this); }; });
};
(async () => {
    await new Promise(r => srv.listen(8133, r));
    const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] }), errs = [], calls = []; let mode = 'ok';
    const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 390, height: 844 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' }); await ctx.addInitScript(() => localStorage.setItem('thuky_scout', '{"pause":true}'));
    const pcm = Buffer.alloc(24000 * 2 * 0.4).toString('base64');
    await ctx.route(u => !u.href.startsWith('http://localhost:8133'), async rt => {
        const q = rt.request(); if (!/tts:generateContent/.test(q.url())) return rt.abort();
        if (q.method() === 'OPTIONS') return rt.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
        calls.push({ url: q.url(), key: q.headers()['x-goog-api-key'], body: q.postDataJSON() }); const h = { 'access-control-allow-origin': '*' };
        if (mode === 'quota') return rt.fulfill({ status: 429, headers: h, body: '{"error":{"details":[{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}}' });
        if (mode === 'slow') { await new Promise(r => setTimeout(r, 1500)); }
        return rt.fulfill({ status: 200, headers: h, contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;rate=24000', data: pcm } }] } }] }) }).catch(() => {});
    });
    await ctx.addInitScript(FAKE); const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => /Content Security/.test(m.text()) && errs.push(m.text())); await p.goto(U); await p.waitForTimeout(400);
    const reset = () => { calls.length = 0; return p.evaluate(() => { __said = []; __played = 0; }); };
    const heard = () => p.waitForFunction(() => __played || __said.length, null, { timeout: 6000 }).then(() => p.evaluate(() => ({ played: __played, said: __said.length })), () => ({ played: 0, said: 0 }));
    ok(await p.evaluate(() => getApiKey()) === 'khoa-thu', 'có key thử');
    await p.evaluate(() => speakText('Dạ em chào Sếp')); let r = await heard(); ok(r.said === 1 && !calls.length, 'chưa chọn thì không gửi gì lên Google');
    await p.evaluate(() => openSettingsModal()); ok(await p.locator('#set-voice optgroup option').count() === 10, 'có 10 giọng Gemini trong Cài đặt');
    await p.selectOption('#set-voice', 'gemini:Sulafat'); ok(/gửi lên Google/.test(await p.innerText('#set-voice-hint')), 'nói rõ lời đọc được gửi lên Google');
    await p.locator('#set-voice').scrollIntoViewIfNeeded(); await p.screenshot({ path: '/tmp/v55_voice.png' });
    await reset(); await p.click('text=Nghe thử'); r = await heard();
    ok(r.played === 1 && !r.said && calls.length === 1 && calls[0].key === 'khoa-thu' && calls[0].body.generationConfig.speechConfig.voiceConfig.voice === 'Sulafat', 'Nghe thử phát giọng Gemini, một lượt gọi ' + JSON.stringify(r));
    await p.evaluate(() => saveSettingsModal()); await p.waitForTimeout(200); await p.reload(); await p.waitForTimeout(400);
    await reset(); await p.evaluate(() => speakText('Dạ em nghe đây')); r = await heard(); ok(r.played === 1 && calls.length === 1, 'mở lại app vẫn đúng giọng');
    await reset(); await p.evaluate(() => speakText('Dạ em nghe đây')); r = await heard(); ok(r.played === 1 && !calls.length, 'câu ngắn lặp lại không tốn lượt');
    await reset(); await p.evaluate(() => { tasks.push({ id: 'm', title: 'Thương vụ Sao Mai', isConfidential: true }); speakText('Còn việc thương vụ Sao Mai'); }); r = await heard(); ok(r.said === 1 && !calls.length, 'việc Mật không gửi, đọc bằng giọng trên máy');
    await reset(); await p.evaluate(() => speakText('Gọi số 0912345678')); r = await heard(); ok(r.said === 1 && !calls.length, 'số điện thoại không gửi');
    mode = 'slow'; await reset(); await p.evaluate(() => { speakText('Câu thứ nhất dài và chậm 1'); setTimeout(() => speakText('Câu thứ hai 2'), 200); }); r = await heard(); await p.waitForTimeout(700); r = await heard(); ok(r.played === 1 && !r.said, 'câu mới thay câu cũ, không đọc chồng ' + JSON.stringify(r));
    mode = 'quota'; await reset(); await p.evaluate(() => speakText('Hết lượt rồi 3')); r = await heard(); ok(r.said === 1 && !r.played, 'hết lượt thì đọc bằng giọng trên máy');
    await reset(); await p.evaluate(() => speakText('Câu sau 4')); r = await heard(); ok(r.said === 1 && !calls.length, 'đã hết lượt ngày thì không gọi thêm');
    // Trò chuyện: đọc bằng Gemini xong phải tự nghe tiếp
    mode = 'ok'; await p.evaluate(() => { ThuKyCloudVoice.forget(); window.SpeechRecognition = window.webkitSpeechRecognition = function () { window.__mic = (window.__mic || 0) + 1; this.start = () => this.onstart?.(); this.stop = this.abort = () => this.onend?.(); }; });
    await reset(); await p.evaluate(() => ThuKyVoice.start()); await p.waitForFunction(() => window.__mic, null, { timeout: 8000 }).catch(() => {});
    ok(await p.evaluate(() => window.__mic >= 1 && __played === 1 && ThuKyVoice.state === 'listening'), 'trò chuyện: nói bằng giọng Gemini xong thì bật mic');
    await p.evaluate(() => { ThuKyVoice.end(); __live = []; speakText('Đang đọc dở 5'); }); await p.waitForFunction(() => __live.length); await p.evaluate(() => ThuKyVoice.end()); ok(await p.evaluate(() => __live.at(-1).paused && !ThuKyCloudVoice.busy), 'ngắt là im ngay');
    ok(await p.evaluate(() => document.getElementById('lunar-today').textContent.startsWith('Âm lịch: ')), 'đầu app có lịch âm');
    ok(!errs.length, 'không lỗi trang ' + errs.join(' | '));
    await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 900)); process.exit(1); });
