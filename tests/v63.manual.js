// v6.3: giờ nói tắt, chữa giờ, AI nói một đằng làm một nẻo. NODE_PATH=... node tests/v63.manual.js
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), H = 'http://localhost:8144'; let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
(async () => {
    await new Promise(r => srv.listen(8144, r));
    const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = []; let out = {}, calls = 0;
    const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 390, height: 844 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
    await ctx.addInitScript(() => { localStorage.setItem('thuky_scout', '{"pause":true}'); localStorage.setItem('thuky_gemini_api_key', 'AIzaGIA'); });
    await ctx.route(u => !u.href.startsWith(H), rt => { if (!/generateContent/i.test(rt.request().url())) return rt.abort(); calls++; return rt.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }) }); });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.clock.install({ time: new Date('2026-12-23T20:05:00+07:00') }); await p.goto(H + '/index.html'); await p.clock.runFor(1500);
    const send = async (t, o) => { if (o) out = o; const n = calls; await p.fill('#chat-input', t); await p.evaluate(() => { handleChatSubmit(); }); for (let i = 0; i < 10; i++) { await p.clock.runFor(300); await p.waitForTimeout(40); } return { ai: calls - n, last: await p.evaluate(() => document.getElementById('chat-messages').lastElementChild.innerText) }; };
    const evs = () => p.evaluate(() => events.map(e => `${e.title}|${e.date}|${e.time}`).join(';')), said = 'Dạ em đã đặt lịch cho Sếp rồi ạ.';
    const reset = (t, time) => p.evaluate(([t, time]) => { events.length = 0; undoLog = []; if (t) addEventItem({ title: t, date: '2026-12-24', time }); saveAllData(); }, [t, time]), ref = () => p.evaluate(() => ThuKyCommands.buildContext('ăn sáng').match(/(E\d+) 2026-12-24/)[1]);
    let r = await send('Đặt lịch bảy giờ bốn lăm ngày mai ăn sáng'); ok(r.ai === 0 && await evs() === 'Ăn sáng|2026-12-24|07:45', 'câu trong ảnh: "bốn lăm" là 45, đặt đúng 07:45');
    r = await send('không, bảy giờ rưỡi cơ'); ok(r.ai === 0 && await evs() === 'Ăn sáng|2026-12-24|07:30' && /07:30/.test(r.last), 'chữa giờ ngay sau đó: sửa đúng lịch vừa đặt, không gọi AI');
    await reset('Bốn lăm ăn sáng', '07:00'); r = await send('em ghi nhầm rồi, anh ăn sáng bảy giờ bốn lăm', { reply: 'Dạ em sửa lại lịch ăn sáng ngày mai thành 7 giờ 45 rồi ạ.', actions: [{ type: 'update', ref: await ref(), title: 'Ăn sáng lúc 7:45' }] }); ok(r.ai === 1 && await evs() === 'Ăn sáng|2026-12-24|07:45', 'AI chỉ đổi tên mà quên đổi giờ: app đổi cả giờ ' + await evs());
    await reset('Ăn sáng', '07:00'); r = await send('em xem lại cuộc ăn sáng giúp anh', { reply: 'Dạ em đã sửa thành 7 giờ 45 rồi ạ.', actions: [{ type: 'update', ref: await ref(), location: 'Quán phở' }] }); ok(/nói lại cho đúng/.test(r.last) && !/7 giờ 45 rồi/.test(r.last), 'AI nói giờ khác với lịch: nói lại đúng sự thật');
    r = await send('A bồi nhất trí à', { reply: 'Dạ chuẩn luôn, em đã chốt lịch sáng mai 7 giờ 45 ăn sáng rồi nhé ạ!', actions: [] }); ok(/chưa có mục nào lúc 7:45/.test(r.last) && !/chốt lịch/.test(r.last), 'AI bảo đã chốt 7:45 mà lịch không có: không cho nói sai');
    await reset('Ăn sáng', '07:45'); r = await send('A bồi nhất trí à', { reply: 'Dạ chuẩn luôn, em đã chốt lịch sáng mai 7 giờ 45 rồi ạ!', actions: [] }); ok(/chốt lịch sáng mai/.test(r.last), 'lịch đúng 7:45 thì giữ nguyên câu của AI');
    ok(!errs.length, 'không lỗi trang ' + errs.join(' | ')); await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 900)); process.exit(1); });
