// v8.0: đoạn mã Google Script chỉ được xem lịch thì lịch vẫn phải lên Google. NODE_PATH=... node tests/v80.manual.js
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), H = 'http://localhost:8160', U = 'https://script.google.com/macros/s/AKfycbTESTTESTTESTTESTTEST/exec', LINK = U + '#k=' + 'a'.repeat(40); let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
const CAL = 'tk@group.calendar.google.com', BAD = { error: { code: 403, message: 'Request had insufficient authentication scopes.', status: 'PERMISSION_DENIED' } };
(async () => {
    await new Promise(r => srv.listen(8160, r)); const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = [], lich = new Map(), qua = []; let ghi = false;
    /** Google Calendar giả: [mã trả lời, nội dung] */
    const google = (m, p, x) => {
        if (/calendarList/.test(p)) return [200, { items: [{ id: CAL, summary: 'Thư Ký', accessRole: 'owner' }] }]; const id = p.match(/\/events\/(\w+)/)?.[1];
        if (/thu-quyen/.test(p)) return [404, {}]; if (m === 'GET') return [200, { items: [] }];
        if (m === 'DELETE') return lich.delete(id) ? [204, {}] : [404, {}]; if (m === 'PUT' && !lich.has(id)) return [404, {}]; if (m === 'POST' && lich.has(x.id)) return [409, {}]; lich.set(x.id, x); return [200, { id: x.id }];
    };
    async function may(opt) {
        const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', permissions: ['clipboard-read', 'clipboard-write'], ...opt }); ctx.setDefaultTimeout(5000); ctx.setDefaultNavigationTimeout(30000);
        await ctx.addInitScript(l => {
            localStorage.setItem('thuky_scout', '{"pause":true}'); if (!localStorage.getItem('thuky_glink')) localStorage.setItem('thuky_glink', l); window.xin = 0; window.mo = []; window.open = u => { window.mo.push(u); return {}; };
            window.google = { accounts: { oauth2: { initTokenClient: o => ({ requestAccessToken: () => { window.xin++; o.callback({ access_token: 't', expires_in: 3600, scope: o.scope }); } }), hasGrantedAllScopes: () => true, revoke() {} } } };
        }, LINK);
        await ctx.route(u => !u.href.startsWith(H), rt => {
            const q = rt.request(), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, js = (s, o) => rt.fulfill({ status: s, headers: h, contentType: 'application/json', body: s === 204 ? '' : JSON.stringify(o) });
            if (q.method() === 'OPTIONS') return rt.fulfill({ status: 204, headers: h });
            if (/calendar\/v3/.test(q.url())) { qua.push('phiên ' + q.method()); return js(...google(q.method(), q.url().split('/calendar/v3')[1], q.postDataJSON())); }
            if (q.url() !== U) return rt.abort(); const x = q.postDataJSON(); if (x.x) return js(200, { e: 'cam' });
            qua.push('mã ' + x.m); const r = x.m !== 'GET' && !ghi ? [403, BAD] : google(x.m, x.p, x.b); return js(200, { s: r[0], d: JSON.stringify(r[1]) });
        });
        const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(H + '/index.html'); await p.waitForFunction(() => window.ThuKySync?.meta); const G = (f, a) => p.evaluate(f, a);
        return { p, G, until: async (f, a) => { for (let i = 0; i < 80; i++) { if (await G(f, a)) return true; await p.waitForTimeout(100); } return false; }, B: t => p.locator('#pl-sheet button', { hasText: t }).first(), txt: () => p.innerText('#pl-sheet'), chip: () => p.innerText('#gcal-chip'), shot: n => process.env.SHOT && p.screenshot({ path: `${process.env.SHOT}/${n}.png` }) };
    }
    const mai = (await (async () => { const d = new Date(Date.now() + 2 * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })());

    console.log('— iPhone: lịch đang báo lỗi từ bản cũ —');
    const dt = await may({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await dt.G(([d, c]) => { settings.gcalPush = true; ThuKySync.meta.calendarId = c; events.push({ id: 'e1', title: 'Họp thử', date: d, time: '14:00', duration: 60, location: 'Phòng họp' }); saveAllData(); }, [mai, CAL]); await dt.until(() => ThuKySync.state === 'needs_auth');
    await dt.G(() => { events[0].gcalPending = false; events[0].gcalError = 'Request had insufficient authentication scopes.'; persistLocal(); }); await dt.p.reload(); await dt.p.waitForFunction(() => window.ThuKySync?.meta);
    ok(await dt.until(() => ThuKySync.state === 'needs_auth') && /Đăng nhập lại Google \(1\)/.test(await dt.chip()) && !lich.size, 'mở app: không báo lỗi chung chung nữa mà mời đăng nhập: ' + await dt.chip()); ok(/chưa cho ghi/.test(await dt.p.innerText('#toast-container')), 'nói rõ là Google chưa cho ghi'); await dt.shot('v80a');
    await dt.p.click('#gcal-chip'); ok(await dt.until(() => ThuKySync.state === 'ok') && [...lich.values()].some(e => e.summary === 'Họp thử'), 'chạm một lần: lịch lên Google'); ok(/đã đồng bộ/.test(await dt.chip()), 'chip báo đã đồng bộ'); ok([...lich.values()][0].reminders.overrides.map(x => x.minutes).join() === '15,0', 'đủ hai lần nhắc');
    ok(/Cấp quyền ghi lịch/.test(await dt.p.innerText('#toast-container')), 'chỉ cách khỏi đăng nhập mỗi giờ'); await dt.shot('v80b');
    await dt.G(d => { events.push({ id: 'e2', title: 'Gặp Lan', date: d, time: '16:00', duration: 60, location: '' }); saveAllData(); }, mai); ok(await dt.until(() => events.find(e => e.id === 'e2').gcal) && await dt.G(() => window.xin) === 1, 'lịch sau lên luôn, không hỏi lại');
    await dt.G(() => { openSettingsModal(); ThuKySync.renderSettingsStatus(); }); ok(/chỉ được xem lịch/.test(await dt.p.innerText('#set-gcal-status')), 'Cài đặt nói đúng tình trạng');

    console.log('— Máy tính: cấp quyền ghi —');
    const pc = await may({ viewport: { width: 1280, height: 860 } }); await pc.G(c => { settings.gcalPush = true; ThuKySync.meta.calendarId = c; }, CAL);
    await pc.G(() => ThuKyGLink.open()); ok(await pc.until(() => /chưa cho ghi/.test(document.getElementById('pl-sheet')?.innerText)) && !/App tự ghi lịch/.test(await pc.txt()), 'trang Kết nối vĩnh viễn tự thử và báo thiếu quyền ghi'); await pc.shot('v80c');
    await pc.B('Cấp quyền ghi lịch').click(); ok(/Bước 1 trên 4/.test(await pc.txt()), 'hướng dẫn bốn bước'); await pc.B('Chép mã mới').click(); await pc.until(() => window.mo.length); const code = await pc.G(() => navigator.clipboard.readText()); ok(/Calendar\.Events\.insert/.test(code) && code.includes("'" + 'a'.repeat(40) + "'"), 'mã mới xin quyền ghi, giữ khóa cũ');
    for (const n of [2, 3, 4]) { await pc.B('sang bước ' + n).click(); await pc.shot('v80p' + n); } await pc.B('Kiểm tra').click(); ok(await pc.until(() => /chưa cho ghi lịch/.test(document.getElementById('gl-msg')?.textContent)), 'chưa cấp: kiểm tra báo đúng');
    ghi = true; const truoc = lich.size; await pc.B('Kiểm tra').click(); ok(await pc.until(() => !document.getElementById('pl-sheet')) && lich.size === truoc, 'cấp rồi: kiểm tra đạt, không ghi thử gì lên lịch'); qua.length = 0;
    await pc.G(d => { events.push({ id: 'e3', title: 'Họp phòng', date: d, time: '09:00', duration: 60, location: '' }); saveAllData(); }, mai); ok(await pc.until(() => events.find(e => e.id === 'e3').gcal) && !qua.some(x => /phiên/.test(x)) && await pc.G(() => window.xin) === 0, 'lịch lên qua đoạn mã, không đăng nhập');
    await pc.G(() => ThuKyGLink.open()); await pc.p.waitForTimeout(400); ok(!/chưa cho ghi/.test(await pc.txt()), 'đủ quyền thì không cảnh báo');

    console.log('— iPhone: mở lại sau khi đã cấp quyền —');
    await dt.G(() => localStorage.removeItem('thuky_gsession')); await dt.p.reload(); await dt.p.waitForFunction(() => window.ThuKySync?.meta); await dt.G(d => { events.push({ id: 'e4', title: 'Ký hồ sơ', date: d, time: '10:00', duration: 60, location: '' }); saveAllData(); }, mai);
    ok(await dt.until(() => events.find(e => e.id === 'e4').gcal) && await dt.G(() => window.xin) === 0, 'điện thoại không phải làm gì, không hỏi đăng nhập');
    ok(!errs.length, 'không lỗi trang ' + errs.join(' | ')); await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 900)); process.exit(1); });
