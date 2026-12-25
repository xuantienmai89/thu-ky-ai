// v8.5: kho tri thức hiểu cách nói khác. NODE_PATH=... node tests/v85.manual.js
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), H = 'http://localhost:8165'; let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
const NQ = 'Điều 1. Nghỉ phép hằng năm\nNgười lao động làm đủ 12 tháng được nghỉ 14 ngày phép.\nĐiều 2. Trang phục\nNhân viên giao dịch mặc đồng phục từ thứ Hai đến thứ Sáu.\nĐiều 3. Tất toán\nKhách hàng trả nợ trước hạn chịu phí bằng 2% số tiền trả trước.\nĐiều 4. Ký quỹ\nBên được bảo lãnh ký quỹ tối thiểu 10% giá trị bảo lãnh.';
(async () => {
    await new Promise(r => srv.listen(8165, r)); const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = [], ai = []; let out = {};
    const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' }); ctx.setDefaultTimeout(8000); ctx.setDefaultNavigationTimeout(30000);
    await ctx.addInitScript(() => localStorage.setItem('thuky_scout', '{"pause":true}'));
    await ctx.route(u => !u.href.startsWith(H), r => { if (/generateContent/.test(r.request().url())) { ai.push(r.request().postData()); return r.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify({ reply: 'AI nói chung chung', actions: [], ...out }) }] } }] } }); } return r.abort(); });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(H + '/index.html'); await p.waitForTimeout(500);
    const G = (f, a) => p.evaluate(f, a), last = n => p.locator('#chat-messages button', { hasText: n }).last(), shot = n => process.env.SHOT && p.screenshot({ path: `${process.env.SHOT}/v85-${n}.png` });
    const say = async t => { const n = ai.length; await G(x => handleChatSubmit(null, { text: x }), t); await p.waitForTimeout(200); return { t: await G(() => chatHistory.at(-1).text), ai: ai.length - n }; };
    await G(() => { localStorage.setItem(LS_KEY_API, 'AIza' + 'x'.repeat(35)); settings.autoSpeak = false; saveAllData(); });

    let r = await say('Đi làm phải mặc gì?'); ok(r.ai === 1 && !/librarySearch/.test(ai.at(-1)), 'kho trống: không hỏi AI thêm gì'); await G(t => ThuKyKnow.add({ title: 'Nội quy', pages: t }), NQ);
    r = await say('Trả sớm có bị phạt không?'); ok(!r.ai && /bằng 2%/.test(r.t), 'nói khác chữ: máy tự hiểu, không gọi AI');
    r = await say('Bảo lãnh thì phải để lại bao nhiêu tiền?'); ok(!r.ai && /tối thiểu 10%/.test(r.t), '"để lại bao nhiêu tiền" là ký quỹ');

    out = { librarySearch: ['đồng phục nhân viên', 'trang phục'] }; r = await say('Đi làm phải ăn vận ra sao?'); ok(r.ai === 1 && /em hiểu ý Sếp là "(?:đồng phục nhân viên|trang phục)"/.test(r.t) && /mặc đồng phục/.test(r.t), 'AI chỉ gợi ý chữ, máy tìm ra đoạn trong kho'); await shot('hieuy');
    const sent = ai.at(-1); ok(/librarySearch/.test(sent) && !/14 ngày phép|đồng phục từ thứ|tối thiểu 10%|Nội quy/.test(sent), 'không gửi chữ nào trong tài liệu cho AI');
    ok(await G(() => chatHistory.at(-1).priv === true), 'đoạn của kho không đi theo câu hỏi sau'); await ctx.setOffline(true); r = await say('Đi làm ăn vận ra sao?'); ok(/mặc đồng phục/.test(r.t), 'đã hiểu một lần thì nhớ: mất mạng vẫn ra'); await ctx.setOffline(false);
    out = {}; await G(() => localStorage.removeItem('thuky_know_y')); out = { librarySearch: ['trang phục'] }; await say('Đi làm phải ăn vận ra sao?'); await last('Xem AI trả lời').click(); await p.waitForTimeout(100); ok(await G(() => chatHistory.at(-1).text) === 'AI nói chung chung' && await G(() => JSON.parse(localStorage.getItem('thuky_know_y')).length) === 0, 'xem lại lời AI, và không nhớ cách hiểu đó nữa');
    out = { librarySearch: ['trang phục'], webSearch: 'trang phục công sở' }; r = await say('Đi làm phải ăn vận ra sao?'); ok(/mặc đồng phục/.test(r.t), 'AI định tra mạng nhưng kho có: lấy ở kho');
    out = { librarySearch: ['thủ đô nước Pháp', 'Paris'] }; r = await say('Thủ đô của Pháp là gì?'); ok(r.t === 'AI nói chung chung', 'ngoài kho: vẫn là lời AI');
    for (const bad of ['trang phục', null, [null, 5, {}, ''], { a: 1 }]) { out = { librarySearch: bad }; r = await say('Thủ đô của Lào là gì?'); if (r.t !== 'AI nói chung chung') break; } ok(r.t === 'AI nói chung chung', 'AI trả sai kiểu: không hỏng');
    out = { librarySearch: ['trang phục'], actions: [{ type: 'create_task', title: 'Mua đồng phục mới' }] }; r = await say('Em ghi việc mua đồng phục mới, có cần mặc gì khác không?'); ok(await G(() => tasks.some(t => /đồng phục/i.test(t.title))) && !/trong kho/.test(r.t), 'câu vừa là lệnh: vẫn làm lệnh'); out = {};
    r = await say('Khách bên em bảo lãnh thì giữ lại mấy phần?'); ok(!r.ai, 'câu có chữ nhạy cảm: tìm đoạn gần nhất hoặc hỏi trước, không tự gửi');
    await G(() => { resetAllData(); resetAllData(); }); await p.waitForTimeout(300); ok(await G(() => JSON.parse(localStorage.getItem('thuky_know_y') || '[]').length) === 0, 'xóa dữ liệu: cách hỏi đã nhớ cũng sạch');
    ok(!errs.length, 'không lỗi JS ' + errs.join(' | ')); await b.close(); srv.close(); console.log(fails ? `\n${fails} MỤC HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
