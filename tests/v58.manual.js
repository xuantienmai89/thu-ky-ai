// v5.8: làm ngầm có tra Google, kèm nguồn; không tra được thì nói rõ. NODE_PATH=... node tests/v58.manual.js
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), H = 'http://localhost:8138'; let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
(async () => {
    await new Promise(r => srv.listen(8138, r)); const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = []; let calls = [], mode = 'web';
    const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 390, height: 844 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
    await ctx.route(u => !u.href.startsWith(H), rt => {
        const q = rt.request(), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }; if (!/:generateContent/.test(q.url())) return rt.abort(); if (q.method() === 'OPTIONS') return rt.fulfill({ status: 204, headers: h });
        const d = q.postDataJSON(), web = !!d.tools?.[0]?.google_search; calls.push({ web, body: JSON.stringify(d) });
        if (web && mode === 'quota') return rt.fulfill({ status: 429, headers: h, body: '{}' }); if (web && mode === 'down') return rt.fulfill({ status: 503, headers: h, body: '{}' });
        const c = { content: { parts: [{ text: web ? '## Kết quả\n**Lãi suất** 12 tháng khoảng 5%.\n- Ý một' : 'Theo hiểu biết của em.' }] } };
        if (web && mode === 'web') c.groundingMetadata = { groundingChunks: [{ web: { uri: 'https://vertexaisearch.cloud.google.com/a', title: 'sbv.gov.vn' } }, { web: { uri: 'https://vertexaisearch.cloud.google.com/b', title: 'vnexpress.net' } }, { web: { uri: 'javascript:alert(1)', title: 'xấu' } }], searchEntryPoint: { renderedContent: '<a href="https://google.com/x">lãi suất</a>' } };
        return rt.fulfill({ status: 200, headers: h, contentType: 'application/json', body: JSON.stringify({ candidates: [c] }) });
    });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.clock.install({ time: new Date('2026-12-23T13:00:00+07:00') }); await p.goto(H + '/index.html');
    await p.evaluate(() => { localStorage.setItem('thuky_gemini_api_key', 'khoa-thu'); applyWorkspaceSnapshot({ tasks: [], events: [], notes: [], delegations: [], contacts: [], weeklyReviews: [], chatHistory: [] }); memories.push({ id: 'm', kind: 'fact', text: 'BÍ MẬT RIÊNG' }); saveAllData(); });
    const G = (f, a) => p.evaluate(f, a), chat = () => p.innerText('#chat-messages'), say = async t => { calls = []; await p.fill('#chat-input', t); await G(() => handleChatSubmit()); await p.clock.runFor(300); };
    const wait = n => p.waitForFunction(k => notes.length === k, n, { timeout: 8000 }), reset = () => G(() => { localStorage.removeItem('thuky_search_skip_v2'); });
    await say('tìm hiểu lãi suất tiết kiệm rồi báo anh nhé'); ok(/em sẽ tra Google/.test(await chat()), 'nhận việc, nói trước là sẽ tra Google'); await p.clock.runFor(2500); await wait(1);
    let n = await G(() => notes[0]); ok(await G(() => /BÍ MẬT RIÊNG/.test(memoryPromptBlock())) && calls.length === 1 && calls[0].web && !/BÍ MẬT/.test(calls[0].body), 'chỉ gửi nội dung việc, không gửi điều riêng'); ok(n.sources.length === 2 && !/\*\*|#|Chưa tra|⚠️/.test(n.content), 'Sổ tay có bài sạch dấu và 2 nguồn hợp lệ');
    ok(/có tra Google, 2 nguồn/.test(await chat()) && await p.locator('#chat-messages a[href^="https://vertex"]').count() === 2 && await p.locator('#chat-messages .search-chip').count() === 1, 'tin báo xong kèm nguồn và gợi ý Google'); await p.screenshot({ path: '/tmp/v58-chat.png' });
    await G(() => switchWorkspaceTab('notes')); ok(await p.locator('#notes-container a', { hasText: 'sbv.gov.vn' }).count() === 1, 'Sổ tay bấm được nguồn'); await p.locator('#notes-container').scrollIntoViewIfNeeded(); await p.screenshot({ path: '/tmp/v58-note.png' });
    await G(() => { openNoteEditorById(notes[0].id); saveNote(); }); ok(await G(() => notes[0].sources?.length) === 2, 'sửa ghi chú không mất nguồn'); await G(() => switchWorkspaceTab('ai'));
    mode = 'quota'; await say('tra giá vàng rồi báo anh'); await p.clock.runFor(2500); await wait(2); n = await G(() => notes[0]); ok(/^⚠️ Lần này em chưa tra được mạng/.test(n.content) && !n.sources && calls.some(c => !c.web) && /chưa tra được mạng/.test(await chat()), 'key không được tra: làm bằng hiểu biết sẵn có và nói rõ'); await reset();
    mode = 'lazy'; await say('so sánh hai loại thẻ rồi báo anh'); await p.clock.runFor(2500); await wait(3); ok(/^⚠️/.test(await G(() => notes[0].content)), 'AI không thật sự tra: cũng ghi rõ');
    mode = 'web'; await say('soạn lời chúc giáng sinh rồi báo anh'); await p.clock.runFor(2500); await wait(4); ok(calls.length === 1 && !calls[0].web && !/^⚠️/.test(await G(() => notes[0].content)), 'việc soạn chữ thì không tốn lượt tra');
    mode = 'down'; await say('tìm hiểu thị trường bất động sản rồi báo anh'); await p.clock.runFor(2500); await p.waitForTimeout(400); ok(await G(() => notes.length === 4 && JSON.parse(localStorage.getItem('thuky_scout')).jobs.at(-1).tries === 1), 'máy chủ lỗi: giữ việc lại, chưa bỏ'); mode = 'web';
    await p.clock.runFor(1000); await p.reload(); await p.clock.runFor(200000); await wait(5); ok(await G(() => notes[0].sources?.length) === 2, 'đóng mở lại app: tự làm tiếp và tra được');
    await G(() => { settings.webSearch = 'off'; }); await say('tìm hiểu tỷ giá rồi báo anh'); await p.clock.runFor(2500); await wait(6); ok(/không tra mạng được/.test(await chat()) && calls.every(c => !c.web), 'đã tắt tra cứu trong Cài đặt thì không tra');
    ok(!errs.length, 'không lỗi trang ' + errs.join(' | ')); await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 900)); process.exit(1); });
