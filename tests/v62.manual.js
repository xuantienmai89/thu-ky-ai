// v6.2: không báo "đã đặt" khi chưa đặt. NODE_PATH=... node tests/v62.manual.js
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), H = 'http://localhost:8143'; let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
const BAD = "Ăn sáng cùng thầy Đụ / Ăn sáng ngày mai (24/12 lúc 07:45 - 60 phút)? Sếp nói: 'Đặt lịch cho anh' → Ăn sáng với thầy Đụ. Title: Ăn sáng. Date: 2026-12-24, Time: 07:45, Duration: 60.";
(async () => {
    await new Promise(r => srv.listen(8143, r));
    const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = []; let out = {}, calls = 0;
    const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 390, height: 844 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
    await ctx.addInitScript(() => { localStorage.setItem('thuky_scout', '{"pause":true}'); localStorage.setItem('thuky_gemini_api_key', 'AIzaGIA'); });
    await ctx.route(u => !u.href.startsWith(H), rt => { if (!/generateContent/i.test(rt.request().url())) return rt.abort(); calls++; return rt.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }) }); });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.clock.install({ time: new Date('2026-12-23T20:05:00+07:00') }); await p.goto(H + '/index.html'); await p.clock.runFor(1500);
    const send = async (t, o) => { if (o) out = o; const n = calls; await p.fill('#chat-input', t); await p.evaluate(() => { handleChatSubmit(); }); for (let i = 0; i < 10; i++) { await p.clock.runFor(300); await p.waitForTimeout(40); } return { ai: calls - n, last: await p.evaluate(() => document.getElementById('chat-messages').lastElementChild.innerText) }; };
    const evs = () => p.evaluate(() => events.map(e => `${e.title}|${e.date}|${e.time}`).join(';')), said = 'Dạ em đã đặt lịch cho Sếp rồi ạ.';
    let r = await send('Đặt lịch cho anh bảy giờ bốn mươi lăm ngày mai ăn sáng'); ok(r.ai === 0 && await evs() === 'Ăn sáng|2026-12-24|07:45', 'câu trong ảnh: làm ngay trên máy, không gọi AI'); await p.evaluate(() => { events.length = 0; saveAllData(); });
    r = await send('mai 7 giờ 45 anh muốn ăn sáng, ghi vào lịch giúp anh', { reply: said, actions: [{ type: 'create_event', title: BAD }] }); ok(r.ai === 1 && await evs() === 'Ăn sáng|2026-12-24|07:45' && !/Title:|Chưa đặt/.test(r.last), 'AI ghi suy luận vào tên, bỏ trống ngày giờ: vẫn đặt đúng'); await p.evaluate(() => { events.length = 0; saveAllData(); });
    r = await send('anh muốn ăn sáng cùng thầy ngày mai, ghi vào lịch giúp anh', { reply: said, actions: [{ type: 'create_event', title: 'Ăn sáng cùng thầy' }] }); ok(await evs() === '' && /Mấy giờ/.test(r.last) && !/đã đặt/.test(r.last), 'thiếu giờ: hỏi mấy giờ, không nói đã đặt');
    r = await send('bảy giờ bốn mươi lăm'); ok(await evs() === 'Ăn sáng cùng thầy|2026-12-24|07:45', 'trả lời giờ: đặt xong'); await p.evaluate(() => { events.length = 0; saveAllData(); });
    r = await send('đặt lịch gặp thầy và đặt lịch ăn trưa', { reply: said, actions: [{ type: 'create_event', title: 'Gặp thầy', date: '2026-12-25', time: '09:00' }, { type: 'create_event', title: 'Ăn trưa' }] }); ok(await evs() === 'Gặp thầy|2026-12-25|09:00' && /chưa đặt lịch "Ăn trưa"/i.test(r.last) && !r.last.includes(said), 'hai lịch, một thiếu: nói rõ cái nào chưa đặt');
    r = await send('đặt lịch cho đội bóng tuần tới nhé', { reply: said, actions: [] }); ok(/chưa ghi hay đổi được gì/.test(r.last) && !r.last.includes(said), 'AI nói đã đặt mà không làm gì: nói thật');
    r = await send('hôm qua em đã đặt gì cho anh', { reply: 'Dạ em đã đặt lịch gặp thầy ạ.', actions: [] }); ok(/đã đặt lịch gặp thầy/.test(r.last), 'câu hỏi thường thì không chặn nhầm');
    ok(!errs.length, 'không lỗi trang ' + errs.join(' | ')); await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 900)); process.exit(1); });
