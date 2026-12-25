// v8.2: nút Báo lỗi / Góp ý. NODE_PATH=... node tests/v82.manual.js
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), H = 'http://localhost:8162'; let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
(async () => {
    await new Promise(r => srv.listen(8162, r)); const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = [], ra = [], mo = [];
    const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' }); ctx.setDefaultTimeout(5000); ctx.setDefaultNavigationTimeout(30000);
    await ctx.addInitScript(() => localStorage.setItem('thuky_scout', '{"pause":true}')); await ctx.route(u => !u.href.startsWith(H), r => { ra.push(r.request().url()); return r.abort(); });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(H + '/index.html'); await p.waitForTimeout(500);
    const G = (f, a) => p.evaluate(f, a), sheet = () => p.innerText('#pl-sheet'), B = t => p.locator('#pl-sheet button', { hasText: t }).first(), chat = () => p.innerText('#chat-messages');
    const say = async t => { await G(x => handleChatSubmit(null, { text: x }), t); await p.waitForTimeout(150); }, pick = async t => { await p.locator('#chat-messages button', { hasText: t }).last().click(); await p.waitForTimeout(150); };
    await G(() => { window.open = u => { __mo = u; return {}; }; navigator.clipboard.writeText = t => { __chep = t; return Promise.resolve(); }; Object.defineProperty(navigator, 'share', { configurable: true, value: undefined }); });
    const toast = () => p.innerText('#toast-container'), info = () => G(() => document.getElementById('rp-info').textContent), clear = () => G(() => document.getElementById('toast-container').replaceChildren()), shot = n => process.env.SHOT && p.screenshot({ path: `${process.env.SHOT}/v82-${n}.png` });

    // Từ thông báo lỗi; câu nhắc nhập thiếu thì không mời báo lỗi
    await G(() => showToast('Mã PIN phải gồm đúng 4 chữ số.', 'error')); ok(!/Báo lỗi/.test(await toast()), 'nhắc nhập thiếu: không có nút Báo lỗi');
    await G(() => { showToast('Lỗi Google Calendar: "Họp chị Lan" hỏng', 'error'); showToast('Lỗi Google Calendar: "Họp chị Lan" hỏng', 'error'); }); await p.locator('#toast-container').getByText('Báo lỗi').last().click();
    let t = await info(); ok(/Orion v\d+\.\d+ · Mozilla[\s\S]*\(2 lần\) Lỗi Google Calendar: "…" hỏng/.test(t) && !/Lan/.test(t), 'điền sẵn số bản, loại máy, lỗi gần nhất; tên lịch bị che'); await clear();
    await B('Gửi').click(); ok(/ghi giúp em một câu/.test(await toast()), 'chưa ghi gì thì nhắc');
    await p.fill('#rp-text', 'Bấm Lưu mà không thấy gì'); await p.locator('#pl-sheet summary').click(); await clear(); await shot('khung'); await G(() => ThuKyPlanner.closeSheet());

    // Chưa có biểu mẫu thì dùng bảng Chia sẻ hoặc chép
    const form = await G(() => { const u = ThuKyReport.FORM.url; ThuKyReport.FORM.url = ''; return u; });
    // Cài đặt, giữ lời đang ghi dở
    await G(() => openSettingsModal()); await p.locator('#btn-report').scrollIntoViewIfNeeded(); await shot('caidat'); await p.click('#btn-report'); ok(await p.inputValue('#rp-text') === 'Bấm Lưu mà không thấy gì' && await G(() => document.getElementById('settings-modal').classList.contains('hidden')), 'mở từ Cài đặt, giữ lời đang ghi dở');
    await B('Gửi').click(); await p.waitForTimeout(80); let c = await G(() => __chep); ok(/^\[Báo lỗi Orion\] Bấm Lưu mà không thấy gì\n\nOrion v\d+\.\d+/.test(c) && !await p.locator('#pl-sheet').count() && /Zalo/.test(await toast()), 'chưa có biểu mẫu, máy không có Chia sẻ: chép để dán');

    // Bằng lời, bỏ phần kỹ thuật, dữ liệu khách hàng
    await clear(); await say('báo lỗi'); ok(await p.locator('#rp-text').count() === 1 && await p.inputValue('#rp-text') === '', 'nói "báo lỗi": mở khung trống'); await p.uncheck('#rp-tech');
    await p.fill('#rp-text', 'Khách vay 5 tỷ bấm không được'); await B('Gửi').click(); ok(/dữ liệu khách hàng/.test(await toast()) && await p.locator('#pl-sheet').count() === 1, 'có vẻ có dữ liệu khách hàng: hỏi lại'); await clear();
    await p.fill('#rp-text', 'Nút to quá'); await B('Chép').click(); await p.waitForTimeout(80); ok(await G(() => __chep) === '[Báo lỗi Orion] Nút to quá', 'bỏ dấu tích: chỉ gửi lời góp ý');

    // Có biểu mẫu
    await G(u => { ThuKyReport.FORM.url = u; ThuKyReport.open(); }, form); await p.fill('#rp-text', 'Lỗi A & B'); await B('Gửi').click(); const u = new URL(await G(() => __mo)); ok(u.host === 'tally.so' && u.searchParams.get('noi_dung') === 'Lỗi A & B' && /^Orion v\d+\.\d+/.test(u.searchParams.get('ky_thuat')), 'có biểu mẫu: mở sẵn nội dung');
    await ctx.setOffline(true); await G(() => ThuKyReport.open()); await p.fill('#rp-text', 'Mất mạng'); await clear(); await B('Gửi').click(); ok(/mất mạng/.test(await toast()) && await p.locator('#pl-sheet').count() === 1, 'mất mạng: giữ lại'); await ctx.setOffline(false); await G(() => ThuKyPlanner.closeSheet());

    // Lỗi mã được ghi; xóa dữ liệu thì xóa luôn
    await G(() => { setTimeout(() => { throw new Error('thử hỏng'); }); Promise.reject(new Error('hứa hỏng')); }); await p.waitForTimeout(60); t = await G(() => ThuKyReport.info()); ok(/Lỗi mã: .*thử hỏng/.test(t) && /hứa hỏng/.test(t), 'lỗi mã tự ghi lại'); errs.length = 0;
    ok(!ra.some(x => /tally/.test(x)), 'app không tự gửi gì đi'); await G(() => { resetAllData(); resetAllData(); }); ok(!/hỏng/.test(await G(() => ThuKyReport.info())), 'xóa dữ liệu: nhật ký lỗi cũng sạch');
    ok(!errs.length, 'không lỗi trang ' + errs.join(' | ')); await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 900)); process.exit(1); });
