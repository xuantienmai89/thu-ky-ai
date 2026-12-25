// v7.6: câu nói gọn làm ngay trên máy; sao lưu và xóa sạch có cả lời chép cuộc họp. NODE_PATH=... node tests/v76.manual.js
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), H = 'http://localhost:8155'; let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/json' }[path.extname(f)] || 'text/plain' }); r.end(d); }); });
(async () => {
    await new Promise(r => srv.listen(8155, r)); const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = [];
    const may = async () => {
        const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', viewport: { width: 390, height: 844 } }); ctx.setDefaultTimeout(5000); ctx.setDefaultNavigationTimeout(30000);
        await ctx.addInitScript(() => localStorage.setItem('thuky_scout', '{"pause":true}')); await ctx.route(u => !u.href.startsWith(H), r => r.abort());
        const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(H + '/index.html'); await p.waitForFunction(() => window.ThuKyMeet && window.ThuKyCommands);
        return { p, G: (f, a) => p.evaluate(f, a), until: async (f, a) => { for (let i = 0; i < 60; i++) { if (await p.evaluate(f, a)) return true; await p.waitForTimeout(100); } return false; } };
    };
    const a = await may(), noi = t => a.G(x => ThuKyCommands.handleLocal(x), t);

    ok(await noi('mai 9h họp với phòng tín dụng') === true && await a.G(() => events.some(e => e.title === 'Họp với phòng tín dụng' && e.time === '09:00')), 'câu nói gọn thành lịch, không cần AI');
    const n = await a.G(() => events.length); ok(await noi('mai 9h họp với phòng tín dụng') === false && await a.G(() => events.length) === n, 'đã có lịch giờ đó: không đặt trùng, để AI xem');
    ok(await noi('mai nhớ nộp tiền điện') === true && await a.G(() => tasks.some(t => t.title === 'Nộp tiền điện' && t.dueDate)), '"mai nhớ…" thành việc');
    ok(await noi('thêm việc rà soát nợ quá hạn') === true && await a.G(() => tasks.some(t => t.title === 'Rà soát nợ quá hạn')), 'tên việc giữ đủ chữ "quá hạn"');

    // Một cuộc họp đã chép, còn file tiếng
    const rec = { id: 'm_thu', at: Date.now(), title: 'Họp giao ban', date: '2026-12-24', mime: 'audio/m4a', size: 3, dur: 60, status: 'done', savedAt: Date.now(), meeting: { title: 'Họp giao ban', date: '2026-12-24' }, turns: [{ s: 0, t: 1, x: 'chốt nộp báo cáo thứ sáu' }], doc: { names: {}, decisions: [], points: [], items: [], open: [] } };
    await a.G(async r => { await ThuKyMeet.addTexts([r]); await new Promise((ok, no) => { const q = indexedDB.open('thuky_meet', 1); q.onsuccess = () => { const t = q.result.transaction('audio', 'readwrite'); t.objectStore('audio').put(new Blob(['abc']), 'm_thu'); t.oncomplete = () => { q.result.close(); ok(); }; t.onerror = no; }; }); }, rec);
    const goi = await a.G(async () => JSON.stringify(await ThuKyVault.collect())); ok(/chốt nộp báo cáo thứ sáu/.test(goi), 'bản sao lưu có lời chép cuộc họp');

    const c = await may(); await c.G(async t => { await ThuKyVault.restore(JSON.parse(t)); }, goi);
    ok(await c.G(async () => (await ThuKyMeet.all())[0]?.turns[0].x === 'chốt nộp báo cáo thứ sáu'), 'máy mới khôi phục được lời chép'); await c.G(() => ThuKyMeet.openRec('m_thu')); ok(await c.until(() => /chốt nộp báo cáo/.test(document.getElementById('pl-sheet')?.textContent || '')), 'mở lại đọc được'); ok(/không còn trên máy này/.test(await c.G(() => document.getElementById('pl-sheet').textContent)), 'nói rõ là không có tiếng');
    await c.G(async t => { const d = JSON.parse(t); delete d.meets; await ThuKyVault.restore(d); d.meets = [{ id: 5 }, null]; await ThuKyVault.restore(d); }, goi); ok(await c.G(async () => (await ThuKyMeet.all()).length) === 1, 'bản sao lưu cũ hoặc hỏng phần này vẫn khôi phục được');

    const tieng = () => a.G(() => new Promise(ok => { const q = indexedDB.open('thuky_meet', 1); q.onsuccess = () => { const r = q.result.transaction('audio').objectStore('audio').count(); r.onsuccess = () => { q.result.close(); ok(r.result); }; }; }));
    await a.G(() => { openSettingsModal(); resetAllData(); }); ok(await a.G(async () => (await ThuKyMeet.all()).length) === 1, 'bấm một lần chưa xóa gì');
    await a.G(() => resetAllData()); ok(await a.until(async () => !(await ThuKyMeet.all()).length) && await tieng() === 0, 'xóa dữ liệu thì xóa cả ghi âm và lời chép');
    await a.p.getByText('Hoàn tác').last().click(); ok(await a.until(async () => (await ThuKyMeet.all()).length === 1) && await tieng() === 1 && await a.G(() => tasks.length > 0), 'Hoàn tác lấy lại đủ, cả tiếng');
    ok(!errs.length, 'không lỗi trang ' + errs.join(' | ')); await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 900)); process.exit(1); });
