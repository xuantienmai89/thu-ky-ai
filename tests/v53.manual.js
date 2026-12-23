const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), U = 'http://localhost:8131/'; let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { let f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
const FAKE = () => {
    const w = window; w.__spoken = [];
    class SR { start() { w.__rec = this; setTimeout(() => this.onstart?.(), 5); } stop() { setTimeout(() => this.onend?.(), 10); } abort() { } } w.SpeechRecognition = w.webkitSpeechRecognition = SR;
    let tm; const synth = { speak(u) { w.__spoken.push(u.text); u.onstart?.(); tm = setTimeout(() => u.onend?.(), 30); }, cancel() { clearTimeout(tm); }, getVoices: () => [{ lang: 'vi-VN', name: 'Linh' }] };
    Object.defineProperty(w, 'speechSynthesis', { value: synth }); w.SpeechSynthesisUtterance = function (t) { this.text = t; };
    // Như iPhone: có quyền nhưng new Notification() luôn báo lỗi
    const N = function () { throw new TypeError('Illegal constructor'); }; N.permission = 'granted'; N.requestPermission = async () => 'granted'; Object.defineProperty(w, 'Notification', { value: N });
    w.__notes = []; ServiceWorkerRegistration.prototype.showNotification = async function (t, o) { w.__notes.push(o.body); };
};
(async () => {
    await new Promise(r => srv.listen(8131, r));
    const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }), sent = [], errs = [];
    const ctx = await b.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' }); await ctx.addInitScript(() => localStorage.setItem('thuky_scout', '{"pause":true}'));
    await ctx.route(u => !u.href.startsWith(U), rt => { if (!rt.request().url().includes('generativelanguage')) return rt.abort(); sent.push(rt.request().postDataJSON()); return rt.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify({ reply: 'Dạ vâng ạ.' }) }] }, finishReason: 'STOP' }] } }); });
    await ctx.addInitScript(FAKE); await ctx.addInitScript(() => localStorage.setItem('thuky_gemini_api_key', 'KEY'));
    await ctx.clock.install({ time: new Date('2026-12-23T11:18:00+07:00') });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(U); await p.evaluate(() => navigator.serviceWorker.ready.then(() => 1)); await p.waitForTimeout(500);
    const go = async t => { await p.clock.setSystemTime(new Date(`2026-12-23T${t}:01+07:00`)); await p.evaluate(() => updateClockAndGreeting()); await p.waitForTimeout(300); }, toast = () => p.innerText('#toast-container');
    await p.evaluate(() => { settings.meetingNotify = true; events.push({ id: 'e1', title: 'Ăn trưa', date: '2026-12-23', time: '12:00', duration: 60 }, { id: 'e2', title: 'Gặp Hùng', date: '2026-12-23', time: '12:30', duration: 30 }); addTaskItem({ title: 'Gọi Lan', dueDate: '2026-12-23', deadline: '11:20' }); });
    await go('11:19'); ok(!/Ăn trưa|Gọi Lan/.test(await toast()), '11:19 chưa nhắc gì');
    await go('11:20'); ok(/Đến giờ \(11:20\): Gọi Lan/.test(await toast()), 'việc 11:20 được nhắc đúng giờ'); ok(await p.evaluate(() => __notes.length === 1 && /Gọi Lan/.test(__notes[0])), 'thông báo hệ thống đi qua service worker như iPhone cần');
    await go('11:21'); ok(await p.evaluate(() => __notes.length) === 1, 'không nhắc lặp');
    await p.evaluate(() => { document.getElementById('chat-input').value = 'phân tích giúp anh vì sao em chưa nhắc lịch'; return handleChatSubmit(); }); const sys = sent.at(-1)?.systemInstruction.parts[0].text || '';
    ok(/12:00 \(dài 60 phút\) Ăn trưa/.test(sys) && /CÁCH NHẮC GIỜ: lịch họp nhắc trước 15 phút/.test(sys) && /CHƯA kết nối/.test(sys), 'AI biết đúng mức nhắc và tình trạng Google');
    await p.evaluate(() => ThuKyVoice.start()); await p.waitForFunction(() => ThuKyVoice.state === 'listening'); await p.evaluate(() => { __spoken = []; });
    await go('11:46'); await p.waitForFunction(() => __spoken.some(x => /Ăn trưa/.test(x)), null, { timeout: 5000 }).catch(() => {});
    ok(await p.evaluate(() => __spoken.some(x => /Còn 14 phút: Ăn trưa/.test(x))) && /Ăn trưa/.test(await p.innerText('#conv-overlay .log')), 'đang trò chuyện: nói ra và hiện trong màn hình: ' + await p.evaluate(() => __spoken.join('|')));
    ok(await p.waitForFunction(() => ThuKyVoice.state === 'listening', null, { timeout: 5000 }).then(() => true, () => false), 'nhắc xong nghe tiếp');
    await p.waitForTimeout(500); await p.evaluate(() => { __spoken = []; const r = [{ transcript: 'mai anh' }]; __rec.onresult({ results: [r], resultIndex: 0 }); }); await go('12:00');
    ok(/🔔 Đến giờ \(12:00\): Ăn trưa/.test(await p.innerText('#conv-overlay .log')) && !await p.evaluate(() => __spoken.some(x => /Đến giờ/.test(x))), 'Sếp đang nói thì chỉ hiện chữ, không cắt lời');
    ok(!errs.length, 'không lỗi trang ' + errs.join(' | '));
    await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 900)); process.exit(1); });
