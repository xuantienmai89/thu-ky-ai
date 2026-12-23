// v5.9: AI dự phòng tự động. NODE_PATH=... node tests/v59.manual.js
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), H = 'http://localhost:8139'; let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
const MAIN = 'gemini-3.8-flash', LITE = 'gemini-3.5-flash-lite', GEMMA = 'gemma-4-31b-it';
(async () => {
    await new Promise(r => srv.listen(8139, r)); const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = [];
    let calls = [], bad = {}, texts = {};
    const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 390, height: 844 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
    await ctx.addInitScript(() => { localStorage.setItem('thuky_scout', '{"pause":true}'); localStorage.setItem('thuky_gemini_api_key', 'khoa-thu'); });
    await ctx.route(u => !u.href.startsWith(H), rt => {
        const q = rt.request(), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }; if (!/:generateContent/.test(q.url())) return rt.abort(); if (q.method() === 'OPTIONS') return rt.fulfill({ status: 204, headers: h });
        const m = q.url().match(/models\/([^:]+):/)[1], d = q.postDataJSON(); calls.push({ m, d });
        if (bad[m]) return rt.fulfill({ status: bad[m], headers: h, contentType: 'application/json', body: JSON.stringify({ error: { message: 'lỗi thử', details: bad.daily ? [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] : [] } }) });
        return rt.fulfill({ status: 200, headers: h, contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: 'nghĩ thầm', thought: true }, { text: texts[m] || '{"reply":"Dạ từ ' + m + '"}' }] } }] }) });
    });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.clock.install({ time: new Date('2026-12-23T13:00:00+07:00') }); await p.goto(H + '/index.html');
    const G = (f, a) => p.evaluate(f, a), sub = () => p.textContent('#ai-subtitle'), order = () => calls.map(c => c.m).join();
    const say = async t => { calls = []; await p.fill('#chat-input', t); const done = G(() => handleChatSubmit()); for (let i = 0; i < 12; i++) { await p.clock.runFor(500); await p.waitForTimeout(20); } await done; return p.innerText('#chat-messages'); };
    // Tự đổi model mặc định cũ, giữ model tự chọn
    ok(await G(() => upgradeModel({ aiModel: 'gemini-3-flash-preview' }).aiModel) === MAIN && await G(() => upgradeModel({ aiModel: 'gemini-3.1-pro-preview' }).aiModel) === 'gemini-3.1-pro-preview' && await G(() => upgradeModel({ aiModel: 'gemini-3-flash-preview', modelV: 59 }).aiModel) === 'gemini-3-flash-preview', 'đổi model mặc định cũ đúng một lần, model tự chọn giữ nguyên');
    await G(() => { applyWorkspaceSnapshot({ settings: { aiModel: 'gemini-3-flash-preview' } }); saveAllData(); }); await p.clock.runFor(1000); await p.reload(); ok(await G(() => getAIModel()) === MAIN, 'dữ liệu cũ trên máy tự lên model mới');
    let t = await say('kể chuyện vui đi em'); ok(order() === MAIN && t.includes('Dạ từ ' + MAIN), 'bình thường: chỉ gọi model chính');
    bad = { [MAIN]: 503 }; t = await say('kể chuyện khác đi em'); ok(order() === `${MAIN},${LITE}` && t.includes('Dạ từ ' + LITE), 'chính nghẽn: chuyển ngay, không thử lại lâu: ' + order());
    ok(/dự phòng gemini-3\.5-flash-lite/.test(await sub()) && !await G(() => ThuKyOutbox.list().length), 'ghi rõ đang dùng dự phòng, không phải giữ câu lại: ' + await sub()); await p.screenshot({ path: '/tmp/v59.png' });
    await say('thêm một chuyện nữa em'); ok(order() === LITE, 'trong lúc chính còn nghẽn: đi thẳng dự phòng');
    bad = {}; await p.clock.runFor(125000); await say('chuyện cuối nhé em'); ok(order() === MAIN && !/dự phòng/.test(await sub()), 'chính ổn lại: tự quay về');
    bad = { [MAIN]: 429, [LITE]: 500 }; texts[GEMMA] = '```json\n{"reply":"Dạ từ Gemma"}\n```'; t = await say('hỏi thăm em chút nhé'); const g = calls.at(-1).d;
    ok(order() === `${MAIN},${LITE},${GEMMA}` && /Dạ từ Gemma/.test(t) && !/nghĩ thầm|```/.test(t), 'cả hai bận: tới Gemma, bỏ phần nghĩ thầm');
    ok(!g.generationConfig?.responseSchema && !g.generationConfig?.responseMimeType && /ĐỊNH DẠNG BẮT BUỘC/.test(JSON.stringify(g.systemInstruction)) && g.generationConfig.thinkingConfig.thinkingLevel === 'minimal', 'Gemma được dặn khuôn JSON bằng lời');
    await p.clock.runFor(125000); texts[GEMMA] = 'Dạ em đã đặt lịch rồi ạ'; t = await say('sắp xếp giúp anh buổi chiều thật hợp lý'); ok(!/em đã đặt lịch rồi/.test(t) && await G(() => ThuKyOutbox.list().length) === 1, 'dự phòng trả sai khuôn: không báo đã làm, giữ câu lại');
    await G(() => ThuKyOutbox.list().forEach(x => ThuKyOutbox.remove(x.id))); await p.clock.runFor(125000); texts = {};
    bad = { [MAIN]: 429, daily: true }; await say('chào em nhé'); await p.clock.runFor(600000); await say('chào em lần nữa'); ok(order() === LITE, 'hết lượt trong ngày: 10 phút sau vẫn đi thẳng dự phòng'); await p.clock.runFor(3600000);
    bad = { [MAIN]: 403 }; await say('em còn đó không'); ok(order() === MAIN, 'key bị từ chối: không đổi model vô ích'); await G(() => ThuKyOutbox.list().forEach(x => ThuKyOutbox.remove(x.id)));
    bad = { [MAIN]: 503 }; calls = []; const mask = await G(() => { hiddenTitles.clear(); return callGeminiAPI({ contents: [{ role: 'user', parts: [{ text: 'Khách có MST 0312345678 nhé' }] }] }, 0, { quiet: true }).then(() => 1); }); ok(mask && calls.length === 2 && calls.every(c => !JSON.stringify(c.d).includes('0312345678')), 'dự phòng vẫn che dữ liệu nhạy cảm');
    await p.clock.runFor(125000); calls = []; await G(() => callGeminiAPI({ contents: [{ role: 'user', parts: [{ inlineData: { mimeType: 'audio/webm', data: 'AA' } }] }] }, 0, { quiet: true })); ok(order() === `${MAIN},${LITE}`, 'âm thanh cũng có dự phòng'); 
    bad = {}; calls = []; await G(() => webSearchAnswer('giá vàng').catch(() => {})); ok(!calls.some(c => c.m === 'gemini-2.5-flash'), 'tra web không gọi model đã bị Google chuyển hướng');
    ok(!errs.length, 'không lỗi trang ' + errs.join(' | ')); await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 900)); process.exit(1); });
