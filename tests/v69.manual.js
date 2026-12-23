// v6.9: kết nối Google vĩnh viễn, nhớ phiên. NODE_PATH=... node tests/v69.manual.js
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), H = 'http://localhost:8150', U = 'https://script.google.com/macros/s/AKfycbTESTTESTTESTTESTTEST/exec'; let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
(async () => {
    await new Promise(r => srv.listen(8150, r)); const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = [], calls = []; let mode = 'ok';
    const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 390, height: 844 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', permissions: ['clipboard-read', 'clipboard-write'] });
    await ctx.addInitScript(() => { localStorage.setItem('thuky_scout', '{"pause":true}'); window.xin = []; window.google = { accounts: { oauth2: { initTokenClient: o => ({ requestAccessToken: c => { window.xin.push(c); o.callback({ access_token: 't', expires_in: 3600, scope: o.scope }); } }), hasGrantedAllScopes: () => true, revoke() {} } } }; });
    await ctx.route(u => !u.href.startsWith(H), rt => {
        const q = rt.request(), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
        if (q.method() === 'OPTIONS') return rt.fulfill({ status: 204, headers: h });
        if (/calendar\/v3/.test(q.url())) { calls.push('thẳng'); const x = q.postDataJSON() || {}; return rt.fulfill({ status: 200, headers: h, contentType: 'application/json', body: JSON.stringify({ id: x.id || 'tk@group.calendar.google.com', creator: { email: 'thu@example.com' }, items: [] }) }); }
        if (q.url() !== U) return rt.abort(); if (mode === 'chặn') return rt.abort();
        const x = q.postDataJSON(); calls.push(x.m + ' ' + x.p); const js = o => rt.fulfill({ status: 200, headers: h, contentType: 'application/json', body: JSON.stringify(o) });
        if (mode === 'khoa') return js({ e: 'khoa' }); if (mode === 'api') return js({ s: 403, d: '{"error":{"message":"Google Calendar API has not been used in project 1 before or it is disabled."}}' });
        return js({ s: 200, d: JSON.stringify(/calendarList/.test(x.p) ? { items: [{ id: 'tk@group.calendar.google.com', summary: 'Thư Ký' }] } : { id: x.b?.id }) });
    });
    const p = await ctx.newPage(), G = (f, a) => p.evaluate(f, a); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => /Content Security Policy/.test(m.text()) && errs.push(m.text()));
    const until = async (f, a) => { for (let i = 0; i < 60; i++) { if (await G(f, a)) return true; await p.waitForTimeout(100); } return false; };
    await p.goto(H + '/index.html'); await p.waitForTimeout(500); await G(() => openSettingsModal()); await p.click('#set-gcal-link'); await p.waitForTimeout(150); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '/v69a.png' });
    await p.click('#pl-sheet button:text-is("Chép mã")'); const code = await G(() => navigator.clipboard.readText()), key = await G(() => localStorage.getItem('thuky_glink_key')); ok(code.includes(`'${key}'`) && /function doPost/.test(code), 'chép mã có khóa riêng của máy');
    const thu = async (m, url = U) => { mode = m; await p.fill('#gl-url', url); await p.locator('#pl-sheet button', { hasText: /^Kiểm tra( lại)?$/ }).click({ timeout: 5000 }); await until(() => !/Đang kiểm tra/.test(document.getElementById('gl-msg').textContent)); return p.innerText('#gl-msg'); };
    ok(/chưa đúng/.test(await thu('ok', 'https://example.com')), 'địa chỉ lạ: từ chối'); ok(/Chép mã/.test(await thu('khoa')), 'sai khóa: chỉ cách'); ok(/bước 3/.test(await thu('api')), 'thiếu Calendar API: chỉ bước 3'); ok(/bước 4/.test(await thu('chặn')), 'chưa mở quyền Anyone: chỉ bước 4');
    ok(/chạy tốt/.test(await thu('ok')), 'kiểm tra đạt'); ok(!await G(() => settings.gcalPush), 'chưa bật trên máy này khi Sếp chưa chọn'); if (process.env.SHOT) { await p.locator('#gl-msg').scrollIntoViewIfNeeded(); await p.screenshot({ path: process.env.SHOT + '/v69b.png' }); }
    await p.click('#pl-sheet >> text=Chép liên kết sang máy khác'); const shared = await G(() => navigator.clipboard.readText()); ok(shared === `${U}#k=${key}`, 'chép sang máy khác kèm khóa');
    // Máy thứ hai: khóa khác, dán liên kết là chạy
    await G(() => localStorage.removeItem('thuky_glink_key')); await thu('ok', shared); await p.click('#pl-sheet button:text-is("Dùng trên máy này")'); ok(await G(() => ThuKySync.linked) && await G(() => localStorage.getItem('thuky_glink')) === shared, 'máy khác dán liên kết: bật được');
    calls.length = 0; await G(() => { events.push({ id: 'e1', title: 'Họp phòng', date: '2027-01-05', time: '09:00', duration: 60 }); saveAllData(); }); ok(await until(() => events.find(e => e.id === 'e1').gcal), 'lịch mới tự lên Google'); ok(calls.length && !calls.includes('thẳng') && !(await G(() => window.xin.length)), 'không mở cửa sổ đăng nhập');
    ok(/vĩnh viễn/.test(await p.innerText('#set-gcal-status')), 'Cài đặt ghi đã kết nối vĩnh viễn'); ok(!JSON.stringify(await G(() => ThuKyVault.collect())).includes('script.google.com'), 'file sao lưu không chứa liên kết');
    await p.reload(); await p.waitForTimeout(600); await G(() => { events.push({ id: 'e2', title: 'Gặp khách', date: '2027-01-06', time: '10:00', duration: 60 }); saveAllData(); }); ok(await until(() => events.find(e => e.id === 'e2').gcal) && !(await G(() => window.xin.length)), 'mở lại app: vẫn tự đẩy, không hỏi');
    // Không dùng kết nối vĩnh viễn: nhớ phiên, xin ngay trong lần chạm, không hỏi chọn tài khoản
    await G(() => { ThuKySync.disconnect(); }); ok(!await G(() => localStorage.getItem('thuky_glink')), 'ngắt kết nối: xóa liên kết'); await G(() => ThuKySync.connect()); await until(() => ThuKySync.state === 'ok'); ok(calls.includes('thẳng'), 'quay lại cách đăng nhập cũ vẫn chạy');
    await p.reload(); await p.waitForTimeout(500); ok(await G(() => ThuKySync.connected) && !(await G(() => window.xin.length)), 'đóng mở lại trong 1 giờ: còn phiên');
    await G(() => localStorage.removeItem('thuky_gsession')); await p.reload(); await p.waitForTimeout(500); await G(() => { window.xin = []; events.push({ id: 'e3', title: 'Ký hồ sơ', date: '2027-01-07', time: '10:00', duration: 60 }); saveAllData(); }); const x = await G(() => window.xin); ok(x.length === 1 && x[0].login_hint === 'thu@example.com', 'hết phiên: xin ngay trong lần chạm lưu, không hỏi tài khoản'); ok(await until(() => events.find(e => e.id === 'e3').gcal), 'và lịch lên luôn');
    ok(!errs.length, 'không lỗi trang ' + errs.join(' | ')); await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 900)); process.exit(1); });
