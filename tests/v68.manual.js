// v6.8: nút Kiểm tra khóa AI nói rõ lý do. NODE_PATH=... node tests/v68.manual.js
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), H = 'http://localhost:8149'; let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
(async () => {
    await new Promise(r => srv.listen(8149, r));
    const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = []; let out = {}, calls = 0, busy = true;
    const ctx = await b.newContext({ reducedMotion: 'reduce', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15', serviceWorkers: 'block', viewport: { width: 390, height: 844 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
    await ctx.addInitScript(() => { localStorage.setItem('thuky_scout', '{"pause":true}'); localStorage.setItem('thuky_gemini_api_key', 'AIzaGIA'); });
    const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, OK = JSON.stringify({ candidates: [{ content: { parts: [{ text: 'OK' }] }, finishReason: 'STOP' }] }); let mode = {}, keys = [];
    await ctx.route(u => !u.href.startsWith(H), rt => { const q = rt.request(), u = q.url(); if (!/generativelanguage/.test(u)) return rt.abort(); if (q.method() === 'OPTIONS') return rt.fulfill({ status: 200, headers: CORS }); if (!/generateContent/.test(u)) return rt.fulfill({ status: 401, headers: CORS, body: '{}' });
        keys.push(q.headers()['x-goog-api-key']); if (mode.net) return rt.abort(); const main = /gemini-3\.8-flash/.test(u), bad = main ? mode.main : mode.backup ?? mode.main; return bad ? rt.fulfill({ status: bad, headers: CORS, body: JSON.stringify({ error: { message: mode.msg || '' } }) }) : rt.fulfill({ status: 200, headers: CORS, body: OK }); });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(H + '/index.html'); await p.waitForTimeout(500); await p.evaluate(() => openSettingsModal());
    const K = 'AQ.' + 'Ab8xY'.repeat(10), go = async (m, key = K) => { mode = m; keys = []; await p.fill('#set-api-key', key); await p.evaluate(() => testAIConnection()); return { s: await p.locator('#set-ai-status').innerText(), w: await p.locator('#set-ai-why').innerText(), see: await p.locator('#set-ai-why').isVisible() }; };
    let r = await go({ main: 401, msg: 'Request had invalid authentication credentials.' }); ok(r.see && /1 phút/.test(r.w) && keys.length === 1, 'khóa mới chưa chạy: bảo chờ ' + r.s); await p.locator('#set-ai-why').scrollIntoViewIfNeeded(); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '/v68.png' });
    r = await go({ main: 400, msg: 'API key not valid. Please pass a valid API key.' }); ok(r.s === 'Khóa sai' && keys.length === 1, 'khóa sai');
    r = await go({ main: 403, msg: 'Your API key was reported as leaked.' }); ok(/bị lộ/.test(r.w), 'khóa bị Google chặn vì lộ');
    r = await go({ main: 403, msg: 'Project 123 must be verified before it can use the Gemini API Free tier. Verify the project at https://aistudio.google.com/verify?project=123, or set up billing.' }); ok(r.s === 'Google cần xác minh' && await p.locator('#set-ai-why a').getAttribute('href') === 'https://aistudio.google.com/verify?project=123', 'cần xác minh: có nút mở đúng trang'); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '/v68b.png' });
    r = await go({ main: 429, msg: 'quota' }); ok(r.s === 'Hết lượt' && /Khóa đúng/.test(r.w), 'hết lượt cả dự phòng: khóa vẫn đúng');
    r = await go({ main: 503, backup: 0 }); ok(/Khóa tốt/.test(r.s) && /flash-lite/.test(r.w), 'model chính bận, dự phòng chạy: khóa tốt');
    r = await go({ net: true }); ok(r.s === 'Không gọi được' && /4G/.test(r.w), 'mạng chặn');
    r = await go({}, K.slice(0, 20) + ' ' + K.slice(20) + ' '); ok(/Kết nối OK/.test(r.s) && /Lưu cài đặt/.test(r.w) && keys[0] === K && await p.inputValue('#set-api-key') === K, 'dán dính khoảng trắng vẫn chạy');
    r = await go({}, '1-a.apps.googleusercontent.com'); ok(/Client ID/.test(r.w) && !keys.length, 'dán nhầm Client ID: báo ngay, không gửi đi');
    await p.evaluate(() => { closeModal('settings-modal'); openSettingsModal(); }); ok(!await p.locator('#set-ai-why').isVisible(), 'mở lại Cài đặt thì không còn lỗi cũ');
    ok(!errs.length, 'không lỗi trang ' + errs.join(' | ')); await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 900)); process.exit(1); });
