// v6.9: kết nối Google vĩnh viễn, nhớ phiên. NODE_PATH=... node tests/v69.manual.js
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), H = 'http://localhost:8150', U = 'https://script.google.com/macros/s/AKfycbTESTTESTTESTTESTTEST/exec'; let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
(async () => {
    await new Promise(r => srv.listen(8150, r)); const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = [], calls = []; let mode = 'ok';
    const ctx = await b.newContext({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1', reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 390, height: 844 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', permissions: ['clipboard-read', 'clipboard-write'] });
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
    ctx.setDefaultTimeout(5000); ctx.setDefaultNavigationTimeout(30000); const p = await ctx.newPage(), G = (f, a) => p.evaluate(f, a); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => /Content Security Policy/.test(m.text()) && errs.push(m.text()));
    const until = async (f, a) => { for (let i = 0; i < 60; i++) { if (await G(f, a)) return true; await p.waitForTimeout(100); } return false; };
    await p.goto(H + '/index.html'); await p.waitForTimeout(500); await G(() => openSettingsModal()); await p.click('#set-gcal-link'); await p.waitForTimeout(150); 
    // Điện thoại: chỉ hai việc, không bày các bước của máy tính
    const B = t => p.locator('#pl-sheet button', { hasText: t }).first(), shot = n => process.env.SHOT && p.screenshot({ path: `${process.env.SHOT}/${n}.png` }), txt = () => p.innerText('#pl-sheet');
    ok(/trên máy tính/.test(await txt()) && !/Deploy|Services/.test(await txt()) && /localhost:8150/.test(await txt()), 'điện thoại: chỉ chỉ đường sang máy tính'); await shot('v69a');
    // Máy tính: từng bước một
    await B('Đang dùng máy tính').click(); ok(/Bước 1 trên 6/.test(await txt()), 'máy tính: bắt đầu từ bước 1'); await p.evaluate(() => { window.mo = []; window.open = u => { window.mo.push(u); return {}; }; });
    await B('Chép mã và mở Google Script').click(); await until(() => window.mo.length); const code = await G(() => navigator.clipboard.readText()), key = await G(() => localStorage.getItem('thuky_glink_key')); ok(code.includes(`'${key}'`) && /function doPost/.test(code) && await G(() => /script\.google\.com\/create/.test(window.mo[0])), 'một nút: chép mã có khóa riêng và mở Google Script');
    ok(/Bước 2 trên 6/.test(await txt()), 'tự sang bước 2'); await B('Quay lại').click(); ok(/Bước 1 trên 6/.test(await txt()), 'quay lại được'); await B('Sang bước 2').click();
    for (const n of [3, 4, 5, 6]) { await B('sang bước ' + n).click(); ok(new RegExp(`Bước ${n} trên 6`).test(await txt()), 'sang bước ' + n); await shot('v69w' + n); }
    const thu = async (m, url = U, nut = /^Kiểm tra$/) => { mode = m; await p.fill('#gl-url', url); await p.locator('#pl-sheet button', { hasText: nut }).click({ timeout: 5000 }); await until(() => !/Đang kiểm tra/.test(document.getElementById('gl-msg')?.textContent || '')); return txt(); };
    ok(/chưa đúng/.test(await thu('ok', 'https://example.com')), 'địa chỉ lạ: từ chối'); ok(/không khớp máy này/.test(await thu('khoa')), 'sai khóa: chỉ cách'); ok(/bước 3/.test(await thu('api')), 'thiếu Calendar API: chỉ bước 3');
    await B('Về bước 3').click(); ok(/Bước 3 trên 6/.test(await txt()), 'nút về đúng bước phải làm lại'); for (const n of [4, 5, 6]) await B('sang bước ' + n).click();
    ok(/bước 4/.test(await thu('chặn')), 'chưa mở quyền Anyone: chỉ bước 4'); ok(/chạy tốt/.test(await thu('ok')), 'kiểm tra đạt'); ok(!await G(() => settings.gcalPush), 'chưa bật trên máy này khi Sếp chưa chọn'); await shot('v69b');
    await B('Chép liên kết cho điện thoại').click(); const shared = await G(() => navigator.clipboard.readText()); ok(shared === `${U}#k=${key}`, 'chép sang điện thoại kèm khóa');
    // Điện thoại thật: khóa khác, dán liên kết, một nút là xong
    await G(() => { localStorage.removeItem('thuky_glink_key'); ThuKyGLink.open(); });
    ok(/Cần sửa trên máy tính/.test(await thu('api', shared, /^Kết nối$/)), 'điện thoại báo lỗi: nói rõ sửa trên máy tính'); mode = 'ok'; await B(/^Kết nối$/).click(); ok(await until(() => ThuKySync.linked) && await G(() => localStorage.getItem('thuky_glink')) === shared && !await p.locator('#pl-sheet').count(), 'điện thoại dán liên kết: một nút là xong');
    await G(() => ThuKyGLink.open()); ok(/đang kết nối vĩnh viễn/.test(await txt()) && !/Bước 1/.test(await txt()), 'mở lại: báo đang kết nối'); await G(() => ThuKyPlanner.closeSheet());
    calls.length = 0; await G(() => { events.push({ id: 'e1', title: 'Họp phòng', date: '2027-01-05', time: '09:00', duration: 60 }); saveAllData(); }); ok(await until(() => events.find(e => e.id === 'e1').gcal), 'lịch mới tự lên Google'); ok(calls.length && !calls.includes('thẳng') && !(await G(() => window.xin.length)), 'không mở cửa sổ đăng nhập');
    ok(/vĩnh viễn/.test(await p.innerText('#set-gcal-status')), 'Cài đặt ghi đã kết nối vĩnh viễn'); ok(!JSON.stringify(await G(() => ThuKyVault.collect())).includes('script.google.com'), 'file sao lưu không chứa liên kết');
    await p.reload(); await p.waitForTimeout(600); await G(() => { events.push({ id: 'e2', title: 'Gặp khách', date: '2027-01-06', time: '10:00', duration: 60 }); saveAllData(); }); ok(await until(() => events.find(e => e.id === 'e2').gcal) && !(await G(() => window.xin.length)), 'mở lại app: vẫn tự đẩy, không hỏi');
    // Không dùng kết nối vĩnh viễn: nhớ phiên, xin ngay trong lần chạm, không hỏi chọn tài khoản
    await G(() => { ThuKySync.disconnect(); }); ok(!await G(() => localStorage.getItem('thuky_glink')), 'ngắt kết nối: xóa liên kết'); await G(() => ThuKySync.connect()); await until(() => ThuKySync.state === 'ok'); ok(calls.includes('thẳng'), 'quay lại cách đăng nhập cũ vẫn chạy');
    await p.reload(); await p.waitForTimeout(500); ok(await G(() => ThuKySync.connected) && !(await G(() => window.xin.length)), 'đóng mở lại trong 1 giờ: còn phiên');
    await G(() => localStorage.removeItem('thuky_gsession')); await p.reload(); await p.waitForTimeout(500); await G(() => { window.xin = []; events.push({ id: 'e3', title: 'Ký hồ sơ', date: '2027-01-07', time: '10:00', duration: 60 }); saveAllData(); }); const x = await G(() => window.xin); ok(x.length === 1 && x[0].login_hint === 'thu@example.com', 'hết phiên: xin ngay trong lần chạm lưu, không hỏi tài khoản'); ok(await until(() => events.find(e => e.id === 'e3').gcal), 'và lịch lên luôn');
    ok(!errs.length, 'không lỗi trang ' + errs.join(' | ')); await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 900)); process.exit(1); });
