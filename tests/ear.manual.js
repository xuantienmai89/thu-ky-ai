const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'); let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { let f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
// iPhone giả, nhưng bộ nghe tiếng Việt là THẬT: phát file giọng nói vào mic giả, mô hình trong asr/ chép lời.
// Giọng mẫu (không nằm trong repo): SAY=/đường/dẫn/say, tên 0_0.wav … 0_13.wav
const SAY = process.env.SAY || '/home/claude/asr/say', W = { lich: 0, hoa: 1, viec: 2, hung: 3, giao: 4, met: 7, congty: 8, stk: 9, thoi: 23, trời: 13 };
const FAKE = () => {
    const w = window; Object.assign(w, { __spoken: [], __gum: 0, __deny: false, __allMute: false, __muteAfterTTS: false, __streams: [], __sr: 0 });
    class SR { start() { w.__sr++; } stop() {} abort() {} } w.SpeechRecognition = w.webkitSpeechRecognition = SR;
    navigator.mediaDevices.getUserMedia = async () => {
        w.__gum++; if (w.__deny) throw new DOMException('no', 'NotAllowedError');
        const c = w.__gen = w.__gen || new AudioContext(); await c.resume(); const d = c.createMediaStreamDestination(), g = c.createGain(), h = c.createOscillator(), hg = c.createGain();
        h.frequency.value = 90; hg.gain.value = w.__allMute ? 0 : 0.0015; h.connect(hg).connect(d); h.start(); g.connect(d); d.stream.__g = g; d.stream.__h = hg; w.__streams.push(d.stream); return d.stream;
    };
    w.__play = async (b64, vol = 1) => { const s = w.__streams.at(-1), c = w.__gen; if (!s || s.__dead || w.__allMute) return 0; const u = Uint8Array.from(atob(b64), x => x.charCodeAt(0)), a = await c.decodeAudioData(u.buffer), n = c.createBufferSource(); n.buffer = a; const g = c.createGain(); g.gain.value = vol; n.connect(g).connect(s.__g); n.start(); return a.duration; };
    let tm; const synth = { speak(u) { w.__spoken.push(u.text); if (w.__muteAfterTTS) w.__streams.forEach(s => { s.__dead = true; s.__h.gain.value = 0; }); setTimeout(() => u.onstart?.(), 5); tm = setTimeout(() => u.onend?.(), 150); }, cancel() { clearTimeout(tm); }, getVoices: () => [{ lang: 'vi-VN', name: 'Linh' }] };
    Object.defineProperty(w, 'speechSynthesis', { value: synth }); w.SpeechSynthesisUtterance = function (t) { this.text = t; };
};
(async () => {
    await new Promise(r => srv.listen(8127, r));
    const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] }), sent = [], outside = [], errs = []; let failModel = false;
    const ctx = await b.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1' });
    await ctx.route(u => !u.href.startsWith('http://localhost:8127') && !u.href.startsWith('blob:'), rt => { const u = rt.request().url(); outside.push([u, rt.request().postData()?.length || 0]); if (!u.includes('generativelanguage')) return rt.abort(); sent.push(rt.request().postDataJSON()); return rt.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify({ reply: 'Dạ em nghe rồi ạ.' }) }] }, finishReason: 'STOP' }] } }); });
    let models = 0; ctx.on('request', q => { if (/\/asr\//.test(q.url())) models++; });
    await ctx.addInitScript(FAKE); await ctx.addInitScript(() => localStorage.setItem('thuky_gemini_api_key', 'SECRETKEY'));
    async function open() {
        const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto('http://localhost:8127/index.html'); await p.waitForTimeout(500);
        p.st = (s, t = 20000) => p.waitForFunction(x => ThuKyVoice.state === x, s, { timeout: t }).then(() => true, () => false);
        p.label = re => p.waitForFunction(r => new RegExp(r).test(document.getElementById('conv-state')?.textContent), re, { timeout: 20000 }).then(() => true, () => false);
        return p;
    }
    const play = async (p, k, vol) => { await p.st('listening'); await p.waitForFunction(() => ThuKyEar.open, null, { timeout: 8000 }).catch(() => {}); await p.waitForTimeout(500); return p.evaluate(([x, v]) => __play(x, v), [fs.readFileSync(`${SAY}/0_${W[k]}.wav`).toString('base64'), vol || 1]); };
    const replied = (p, n) => p.waitForFunction(k => __spoken.filter(x => /nghe rồi/.test(x)).length >= k, n, { timeout: 25000 }).then(() => true, () => false);
    const asked = () => JSON.stringify(sent.at(-1).contents.at(-1)).toLowerCase();

    let p = await open(); await p.click('#btn-conv'); ok(await p.evaluate(() => __gum) === 0 && models === 0 && /94 MB/.test(await p.innerText('#conv-overlay')), 'hỏi trước, chưa đồng ý thì chưa tải và chưa mở mic'); await p.screenshot({ path: '/tmp/ear_ask.png' });
    let t0 = Date.now(); await p.click('text=Tải bộ nghe về máy'); const ready = await p.waitForSelector('text=Xong. Chạm để bắt đầu', { timeout: 90000 }).then(() => true, () => false); ok(ready, `tải và khởi động bộ nghe trong trình duyệt (${((Date.now() - t0) / 1000).toFixed(1)} giây)`);
    if (!ready) { console.log(await p.evaluate(() => ThuKyVoice.diaryText())); await b.close(); srv.close(); process.exit(1); }
    await p.click('text=Xong. Chạm để bắt đầu');
    let got = 0; const heard = [], lag = []; for (const [i, k] of ['met', 'viec', 'hoa', 'lich', 'trời', 'giao'].entries()) { const n = sent.length, d = await play(p, k); const t = Date.now() + d * 1000; await p.waitForFunction(c => document.querySelectorAll('#conv-overlay .me').length >= c, i + 1, { timeout: 25000 }).catch(() => {}); lag.push(((Date.now() - t) / 1000).toFixed(1)); if (i === 1) await p.screenshot({ path: '/tmp/ear_on.png' }); heard.push(await p.evaluate(() => [...document.querySelectorAll('#conv-overlay .me')].at(-1)?.textContent)); if (await p.waitForFunction(c => document.querySelectorAll('#conv-overlay .tk').length >= c, i + 2, { timeout: 15000 }).then(() => true, () => false)) got++; }
    ok(got === 6 && await p.evaluate(() => __gum) === 1, `nói 6 lượt: trả lời ${got}/6, mở mic ${await p.evaluate(() => __gum)} lần`); console.log('      nghe ra:', heard.join(' | ')); console.log('      ' + (await p.evaluate(() => document.querySelectorAll('#conv-overlay .tk').length)) + ' dòng của Orion'); console.log('      chờ từ lúc dứt lời tới khi hiện chữ:', lag.join(', '), 'giây');
    ok(await p.evaluate(() => __sr) === 0, 'không đụng mic của Safari');
    let k = sent.length; await play(p, 'congty'); ok(await p.st('asking') && sent.length === k, 'câu có dữ liệu khách hàng bị giữ lại ngay trên máy'); await p.click('text=Bỏ câu này');
    k = sent.length; await play(p, 'stk'); ok(await p.st('asking') && sent.length === k, 'đọc số tài khoản cũng bị giữ lại'); await p.click('text=Bỏ câu này');
    await play(p, 'thoi'); ok(await p.waitForFunction(() => !ThuKyVoice.active && !ThuKyEar.open, null, { timeout: 15000 }).then(() => true, () => false) && await p.evaluate(() => __streams.every(s => s.getTracks().every(t => t.readyState === 'ended'))), 'nói "kết thúc trò chuyện" thì kết thúc và tắt mic hẳn');
    ok(outside.filter(x => x[1]).every(x => x[1] < 60000 && /generateContent/.test(x[0])) && !sent.some(x => /inlineData/.test(JSON.stringify(x))), 'không có đoạn ghi âm nào rời máy');
    const dt = await p.evaluate(() => ThuKyVoice.diaryText()); ok(!/hoa cho|Công ty|SECRET|0912/i.test(dt), 'nhật ký không chứa lời nói'); console.log(dt.split('\n').filter(x => /mất/.test(x)).slice(0, 6).map(x => '      ' + x).join('\n'));
    await p.click('#btn-mic'); await p.waitForTimeout(600); await p.evaluate(x => __play(x), fs.readFileSync(`${SAY}/0_2.wav`).toString('base64')); ok(await p.waitForFunction(() => (document.getElementById('chat-messages').innerText.match(/anh có việc gì/gi) || []).length >= 2, null, { timeout: 15000 }).then(() => true, () => false), 'nút mic thường cũng dùng bộ nghe này'); await p.waitForTimeout(2500); ok(!await p.evaluate(() => ThuKyEar.open), 'xong thì tự tắt mic');
    await p.evaluate(() => { ThuKyPlanner.minutes(); }); await p.waitForTimeout(900); for (const i of [4, 13]) { await p.evaluate(x => __play(x), fs.readFileSync(`${SAY}/0_${i}.wav`).toString('base64')); await p.waitForTimeout(i === 4 ? 6600 : 7500); } const mt = await p.evaluate(() => document.querySelector('#pl-sheet textarea').value); ok(/tài liệu/.test(mt) && /cuối tuần/i.test(mt), 'Đọc biên bản nghe được nhiều đoạn nối nhau: ' + mt.replace('\n', ' / ')); await p.evaluate(() => ThuKyPlanner.closeSheet()); await p.waitForTimeout(300); await p.close();
    const m0 = models; p = await open(); t0 = Date.now(); await p.evaluate(() => { __muteAfterTTS = true; }); await p.click('#btn-conv'); got = 0; for (let i = 1; i <= 3; i++) { await p.st('listening'); await p.waitForTimeout(1900); const n = sent.length; await play(p, 'met'); if (await replied(p, i)) got++; } ok(got === 3, `mở lại app: không hỏi lại; mic bị câm sau khi Orion nói thì tự mở lại, trả lời ${got}/3`); await p.close();
    p = await open(); await p.evaluate(() => { __allMute = true; }); await p.click('#btn-conv'); ok(await p.waitForFunction(() => __spoken.some(x => /nói lại giúp em/.test(x)), null, { timeout: 12000 }).then(() => true, () => false) && await p.st('paused'), 'mic câm hẳn: báo rõ chứ không im lặng'); await p.close();
    p = await open(); await p.evaluate(() => { __deny = true; }); await p.click('#btn-conv'); ok(await p.label('Chưa dùng được micrô'), 'không cho quyền mic: chỉ cách bật');
    await p.evaluate(() => { ThuKyVoice.end(); ThuKyEar.allow(false); }); await p.waitForTimeout(300); ok(!await p.evaluate(() => caches.has('orion-asr-1')), 'tắt trong Cài đặt thì xóa 94 MB khỏi máy');
    ok(!errs.length, 'không có lỗi JavaScript ' + errs.join('|'));
    await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})();
