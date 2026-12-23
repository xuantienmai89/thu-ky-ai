const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), U = 'http://localhost:8134/index.html'; let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
(async () => {
    await new Promise(r => srv.listen(8134, r));
    const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = [], calls = []; let mode = 'hang';
    const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 390, height: 844 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' }); await ctx.addInitScript(() => localStorage.setItem('thuky_scout', '{"pause":true}'));
    await ctx.route(u => !u.href.startsWith('http://localhost:8134'), rt => {
        const q = rt.request(); if (!/:generateContent/.test(q.url())) return rt.abort(); const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
        if (q.method() === 'OPTIONS') return rt.fulfill({ status: 204, headers: h });
        const lv = q.postDataJSON().generationConfig?.thinkingConfig?.thinkingLevel; calls.push(lv);
        if (mode === 'hang') return;   // không bao giờ trả lời
        if (mode === 'old' && lv === 'minimal') return rt.fulfill({ status: 400, headers: h, body: '{"error":{"message":"thinking level"}}' });
        return rt.fulfill({ status: 200, headers: h, contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"reply":"Dạ em đây."}' }] } }] }) });
    });
    await ctx.addInitScript(() => {
        localStorage.setItem('thuky_gemini_api_key', 'khoa-thu'); const t = new EventTarget(); window.__said = [];
        Object.assign(t, { speak(u) { __said.push(u.text); u.onstart?.(); setTimeout(() => u.onend?.(), 20); }, cancel() {}, getVoices: () => [] }); Object.defineProperty(window, 'speechSynthesis', { value: t }); window.SpeechSynthesisUtterance = function (x) { this.text = x; };
        window.SpeechRecognition = window.webkitSpeechRecognition = function () { this.start = () => this.onstart?.(); this.stop = this.abort = () => this.onend?.(); };
    });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(U); await p.waitForTimeout(400);
    const talk = async t => { await p.fill('#conv-text', t); await p.press('#conv-text', 'Enter'); };
    const last = () => p.evaluate(() => [...document.querySelectorAll('#conv-overlay .tk')].at(-1).textContent), state = s => p.waitForFunction(x => ThuKyVoice.state === x, s, { timeout: 40000 });
    await p.evaluate(() => ThuKyVoice.start()); await state('listening');
    const t0 = Date.now(); await talk('Đặt lịch sáng mai đi ăn sáng với thầy đụ'); await p.waitForFunction(() => /Mấy giờ ạ/.test(document.querySelector('#conv-overlay').textContent)); const ms = Date.now() - t0;
    ok(ms < 1500 && !calls.length, `thiếu giờ thì hỏi lại ngay, không gọi AI (${ms} ms): ${await last()}`); await state('listening'); await p.screenshot({ path: '/tmp/v56.png' });
    await talk('bảy giờ'); await p.waitForFunction(() => events.length === 1 || events.some(e => /thầy đụ/.test(e.title))); const ev = await p.evaluate(() => events.find(e => /thầy đụ/.test(e.title)));
    ok(ev.time === '07:00' && ev.date === await p.evaluate(() => getOffsetDateISO(1)) && !calls.length, 'trả lời "bảy giờ" là đặt xong: ' + ev.date + ' ' + ev.time); await state('listening');
    await talk('Đặt lịch sáng mai chạy bộ với Lan'); await state('listening'); await p.waitForTimeout(100); await talk('thôi'); await p.waitForTimeout(500); ok(await p.evaluate(() => !events.some(e => /chạy bộ/i.test(e.title))), 'nói "thôi" thì không đặt');
    if (!await p.evaluate(() => ThuKyVoice.active)) await p.evaluate(() => ThuKyVoice.start()); await state('listening');
    await talk('Đặt lịch gặp Quỳnh'); await p.waitForFunction(() => /Ngày nào, mấy giờ ạ/.test(document.querySelector('#conv-overlay').textContent)); await state('listening');
    await talk('thứ sáu tuần sau'); await state('listening'); await p.waitForFunction(() => /gặp Quỳnh [^.]*\. Mấy giờ ạ/.test(document.querySelector('#conv-overlay').textContent)); await talk('ba giờ chiều'); await p.waitForFunction(() => events.some(e => /Quỳnh/.test(e.title)));
    ok(await p.evaluate(() => events.find(e => /Quỳnh/.test(e.title)).time) === '15:00' && !calls.length, 'thiếu cả ngày và giờ: hỏi lần lượt, không gọi AI'); await state('listening');
    // AI treo
    const t1 = Date.now(); await talk('Kể anh nghe một chuyện vui'); await p.waitForTimeout(6000); ok(/vẫn đang nghĩ/.test(await p.innerText('#conv-state')), 'quá 5 giây có báo: ' + await p.innerText('#conv-state'));
    await p.waitForFunction(() => ThuKyVoice.state !== 'thinking', null, { timeout: 30000 }); const s = (Date.now() - t1) / 1000;
    ok(s < 27 && calls.length === 2, `AI treo thì dừng sau ${s.toFixed(0)} giây, thử ${calls.length} lần`); ok(/chưa làm được câu này/.test(await last()) && (await p.evaluate(() => ThuKyOutbox.list().length)) === 1, 'giữ câu lại để làm sau');
    mode = 'old'; calls.length = 0; await p.evaluate(() => { settings.aiModel = 'gemini-3-flash-preview'; }); await state('listening').catch(() => {}); await talk('Em khỏe không'); await p.waitForFunction(() => /Dạ em đây/.test(document.querySelector('#conv-overlay').textContent)); ok(calls.join() === 'minimal,low', 'model không nhận mức nghĩ ngắn nhất thì tự lùi một mức: ' + calls);
    ok(!errs.length, 'không lỗi trang ' + errs.join(' | '));
    await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 900)); process.exit(1); });
