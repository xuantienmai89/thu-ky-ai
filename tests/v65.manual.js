// v6.5: giao việc cho người mới khi AI đang bận; danh bạ có nhiều người trùng tên; câu trong hàng chờ. NODE_PATH=... node tests/v65.manual.js
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), H = 'http://localhost:8146'; let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
(async () => {
    await new Promise(r => srv.listen(8146, r));
    const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = []; let out = {}, calls = 0, busy = true;
    const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 390, height: 844 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
    await ctx.addInitScript(() => { localStorage.setItem('thuky_scout', '{"pause":true}'); localStorage.setItem('thuky_gemini_api_key', 'AIzaGIA'); });
    await ctx.route(u => !u.href.startsWith(H), rt => { if (!/generateContent/i.test(rt.request().url())) return rt.abort(); calls++; if (busy) return rt.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, body: '{}' }); return rt.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }) }); });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.clock.install({ time: new Date('2026-12-23T20:05:00+07:00') }); await p.goto(H + '/index.html'); await p.clock.runFor(1500);
    const send = async (t, o) => { if (o) out = o; const n = calls; await p.fill('#chat-input', t); await p.evaluate(() => { handleChatSubmit(); }); for (let i = 0; i < 10; i++) { await p.clock.runFor(300); await p.waitForTimeout(40); } return { ai: calls - n, last: await p.evaluate(() => document.getElementById('chat-messages').lastElementChild.innerText) }; };
    p.setDefaultTimeout(5000); p.setDefaultNavigationTimeout(30000);
    const D = () => p.evaluate(() => delegations.map(d => `${d.assignee}|${d.title}|${d.dueDate}`).join(';')), C = () => p.evaluate(() => contacts.map(c => c.name).join(','));
    const reset = names => p.evaluate(names => { delegations.length = tasks.length = contacts.length = 0; undoLog = []; names.forEach(n => ensureContactExists(n)); saveAllData(); }, names);
    await reset([]); let r = await send('Giao lan làm báo cáo thứ sáu nộp'); ok(r.ai === 0 && await D() === 'Lan|Làm báo cáo|2026-12-25' && await C() === 'Lan', 'câu trong ảnh, AI bận, danh bạ trống: giao xong ngay ' + await D());
    ok(/em giao Lan: Làm báo cáo/.test(r.last) && /chưa có trong danh bạ/.test(r.last), 'báo rõ đã thêm người mới');
    await send('hoàn tác'); ok(await D() === '' && await C() === '', 'hoàn tác: bỏ cả việc giao và người mới');
    await reset(['Nguyễn Thị Lan', 'Chị Lan']); r = await send('giao Lan làm báo cáo thứ sáu nộp'); ok(r.ai === 0 && await D() === '' && /giao cho ai/.test(r.last), 'danh bạ có hai Lan: hỏi lại');
    r = await send('số 2'); ok(/^(?:Nguyễn Thị Lan|Chị Lan)\|Làm báo cáo\|2026-12-25$/.test(await D()), 'trả lời "số 2": giao đúng người ' + await D());
    await reset(['Nguyễn Thị Lan']); r = await send('bảo Lan mai nộp hồ sơ vay'); ok(r.ai === 0 && await D() === 'Nguyễn Thị Lan|Nộp hồ sơ vay|2026-12-24' && !/danh bạ/.test(r.last), 'gọi tên tắt: ra đúng người trong danh bạ ' + await D());
    ok(await p.evaluate(() => { const l = buildChatHistoryContents(20, true).map(c => c.parts[0].text).join('|'); return !/hồ sơ vay/.test(l) && /đã ẩn/.test(l); }), 'câu có chữ nhạy cảm: máy làm luôn không hỏi, và không gửi kèm cho AI lượt sau');
    await reset([]); await p.evaluate(() => { localStorage.setItem('thuky_outbox', JSON.stringify([{ id: 'q1', text: 'Giao lan làm báo cáo thứ sáu nộp', at: Date.now() - 60000, reason: 'busy', tries: 1, next: Date.now() + 9e6 }])); }); const n = calls; await p.evaluate(() => ThuKyOutbox.retry('q1')); await p.clock.runFor(1500);
    ok(calls === n && await D() === 'Lan|Làm báo cáo|2026-12-25' && await p.evaluate(() => !ThuKyOutbox.list().length), 'câu đang giữ, bấm Thử lại: làm ngay dù AI bận, và ra khỏi hàng chờ');
    ok(!errs.length, 'không lỗi trang ' + errs.join(' | ')); await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 900)); process.exit(1); });
