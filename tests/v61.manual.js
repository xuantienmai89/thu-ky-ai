// v6.1: đọc lịch Google chính. NODE_PATH=... node tests/v61.manual.js
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), H = 'http://localhost:8142'; let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
const g = (id, t, h, x = {}) => ({ id, status: 'confirmed', summary: t, start: { dateTime: `2026-12-${h}:00+07:00` }, end: { dateTime: `2026-12-${h.replace(/T(\d\d)/, (m, a) => 'T' + String(+a + 1).padStart(2, '0'))}:00+07:00` }, htmlLink: 'https://www.google.com/calendar/event?eid=' + id, ...x });
(async () => {
    await new Promise(r => srv.listen(8142, r)); const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = [], writes = [];
    let items = [g('a', 'Họp hội đồng tín dụng', '24T09:00'), g('b', 'Ăn trưa đối tác', '24T12:00')];
    const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 390, height: 844 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
    await ctx.addInitScript(() => {
        localStorage.setItem('thuky_scout', '{"pause":true}'); window.xin = [];
        window.google = { accounts: { oauth2: { initTokenClient: o => ({ requestAccessToken: () => { window.xin.push(o.scope); o.callback({ access_token: 't', expires_in: 3600, scope: o.scope }); } }), hasGrantedAllScopes: () => true, revoke() {} } } };
    });
    await ctx.route(u => !u.href.startsWith(H), rt => {
        const q = rt.request(), u = decodeURIComponent(q.url()), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, js = o => rt.fulfill({ status: 200, headers: h, contentType: 'application/json', body: JSON.stringify(o) });
        if (!/calendar\/v3/.test(u)) return rt.abort(); if (q.method() === 'OPTIONS') return rt.fulfill({ status: 204, headers: h });
        if (/primary\/events/.test(u)) { if (q.method() !== 'GET') writes.push('SỬA LỊCH CHÍNH'); return js({ items }); }
        if (/calendarList/.test(u)) return js({ items: [{ id: 'tk', summary: 'Thư Ký' }] }); if (q.method() !== 'GET') writes.push(q.postDataJSON()?.summary || q.method()); return js({ id: 'tk' });
    });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.clock.install({ time: new Date('2026-12-23T10:00:00+07:00') }); await p.goto(H + '/index.html');
    const G = (f, a) => p.evaluate(f, a), tick = async (n = 4) => { for (let i = 0; i < n; i++) { await p.clock.runFor(700); await p.waitForTimeout(30); } };
    ok(await G(() => !ThuKySync.askMain), 'chưa nối Google: không hỏi'); await G(() => { settings.gcalPush = true; ThuKySync.meta.consented = true; settings.backupSnooze = 9e15; saveAllData(); ThuKyPlanner.renderCard(); }); await tick();
    ok(await p.locator('#pl-today >> text=Cho phép').count() === 1, 'thẻ Hôm nay hỏi một lần'); await p.screenshot({ path: '/tmp/v61a.png' });
    await p.click('#pl-today >> text=Cho phép'); await tick(); ok(/owned\.readonly/.test((await G(() => window.xin)).at(-1)) && await G(() => events.filter(e => e.gext).length) === 2, 'cho phép: đọc được 2 lịch'); ok(!await p.locator('#pl-today >> text=Cho phép').count(), 'không hỏi lại');
    // Hiện trong tab Lịch, chỉ xem
    await G(() => switchWorkspaceTab('schedule')); let t = await p.innerText('#workspace-schedule'); ok(/Họp hội đồng tín dụng/.test(t) && /Lịch Google, chỉ xem/.test(t) && await p.locator('#workspace-schedule >> text=Mở Google').count() === 2 && !await p.locator('#workspace-schedule >> text=Sửa').count(), 'tab Lịch: có nút Mở Google, không có Sửa, Xóa'); await p.screenshot({ path: '/tmp/v61b.png' });
    await G(() => deleteEvent('ga')); ok(await G(() => events.some(e => e.id === 'ga')) && /chỉ đọc được/.test(await p.innerText('#toast-container')), 'xóa cũng không được, nói rõ lý do');
    const r = await G(() => { ThuKyCommands.buildContext?.('dời họp hội đồng'); const c = ThuKyCommands.buildContext('dời họp hội đồng tín dụng sang 10 giờ'), ref = c.match(/(E\d+) 2026-12-24 09:00/)[1]; return { c, r: ThuKyCommands.apply([{ type: 'update', ref, time: '10:00' }, { type: 'delete', ref }], 'dời họp hội đồng tín dụng'), still: events.find(e => e.id === 'ga')?.time }; });
    ok(/chỉ đọc/.test(r.c) && r.still === '09:00' && /Google Calendar/.test(JSON.stringify(r.r)), 'bảo AI dời hoặc xóa: giữ nguyên, hướng dẫn sửa bên Google');
    // Trùng giờ với lịch chính
    await G(() => switchWorkspaceTab('ai')); await G(() => ThuKyCommands.apply([{ type: 'create_event', title: 'Gặp Hà', date: '2026-12-24', time: '09:30' }], 'gặp Hà', { chat: true })); await tick(); await G(() => switchWorkspaceTab('schedule')); ok(await p.locator('#workspace-schedule .ring-2').count() === 2, 'đặt đè lên lịch chính: báo trùng giờ');
    await G(() => { localStorage.setItem('thuky_scout', '{}'); switchWorkspaceTab('ai'); ThuKyPlanner.renderCard(); document.getElementById('pl-today').open = true; }); await tick();
    const row = await p.innerText('#pl-today'); ok(/Trùng giờ ngày mai/.test(row), 'thẻ Hôm nay báo trùng với lịch chính'); await p.locator('#pl-today button', { hasText: /^Sửa$/ }).first().click(); ok(await p.inputValue('#sc-n') === 'Gặp Hà', 'nút Sửa trỏ vào lịch sửa được'); await G(() => { ThuKyPlanner.closeSheet(); localStorage.setItem('thuky_scout', '{"pause":true}'); });
    ok(!writes.includes('SỬA LỊCH CHÍNH') && !writes.some(x => /hội đồng|Ăn trưa/.test(x)) && writes.some(x => /Gặp Hà/.test(x)), 'chỉ đẩy lịch của app: ' + writes.filter(x => !/Giao ban/.test(x)));
    // Google đổi, app theo
    items = [g('a', 'Họp hội đồng tín dụng', '24T15:00')]; await p.clock.runFor(301000); await tick(); ok(await G(() => events.filter(e => e.gext).map(e => e.time).join()) === '15:00', 'Google đổi giờ, bỏ lịch: 5 phút sau app theo');
    // Mở lại sau 5 tiếng: phiên hết, xin ở lần chạm kế tiếp, không chen vào nút nói
    await p.reload(); await tick(); await G(() => { window.xin = []; }); await p.clock.runFor(5 * 3600e3); await p.reload(); await tick(); await G(() => { window.xin = []; switchWorkspaceTab('ai'); }); ok(await G(() => events.some(e => e.id === 'ga')), 'mở lại vẫn thấy lịch đã đọc');
    items = [g('a', 'Họp hội đồng tín dụng', '24T16:00')]; await p.click('#chat-input'); await tick(); ok(await G(() => window.xin.length) === 1 && await G(() => events.find(e => e.id === 'ga').time) === '16:00', 'quá 4 giờ: chạm một cái là tự cập nhật');
    await G(() => openSettingsModal()); ok(/Đọc lịch Google lúc/.test(await p.innerText('#set-gcal-status')) && /Thôi đọc/.test(await p.innerText('#set-gcal-main')), 'Cài đặt ghi lần đọc gần nhất, có nút tắt'); await G(() => ThuKySync.toggleMain()); ok(await G(() => events.length) === 1, 'tắt: bỏ lịch Google, giữ lịch của app');
    ok(!errs.length, 'không lỗi trang ' + errs.join(' | ')); await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 900)); process.exit(1); });
