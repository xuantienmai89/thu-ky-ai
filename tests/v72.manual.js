// v7.2: đồng bộ điện thoại với máy tính. NODE_PATH=... node tests/v72.manual.js
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path'), { google, U, LINK } = require('./fake-google.js');
const ROOT = path.join(__dirname, '..'), H = 'http://localhost:8152'; let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
(async () => {
    await new Promise(r => srv.listen(8152, r)); const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = [], G = google({ old: true });
    async function may(ten, opt, linked) {
        const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', permissions: ['clipboard-read', 'clipboard-write'], ...opt }); ctx.setDefaultTimeout(5000); ctx.setDefaultNavigationTimeout(30000);
        await ctx.addInitScript(l => { localStorage.setItem('thuky_scout', '{"pause":true}'); if (l && !localStorage.getItem('thuky_glink')) localStorage.setItem('thuky_glink', l); window.mo = []; window.open = u => { window.mo.push(u); return {}; }; }, linked);
        await ctx.route(u => !u.href.startsWith(H), async rt => {
            const q = rt.request(), h = { 'access-control-allow-origin': '*' }; if (q.url() !== U) return rt.abort();
            try { const r = await G.fetch(U, { body: q.postData() }); return rt.fulfill({ status: 200, headers: h, contentType: 'application/json', body: await r.text() }); } catch (e) { return rt.abort(); }
        });
        const p = await ctx.newPage(); p.on('pageerror', e => errs.push(ten + ': ' + e.message)); p.on('console', m => /Content Security Policy/.test(m.text()) && errs.push(m.text())); await p.goto(H + '/index.html');
        const until = async (f, a) => { for (let i = 0; i < 80; i++) { if (await p.evaluate(f, a)) return true; await p.waitForTimeout(100); } return false; };
        return { p, until, G: (f, a) => p.evaluate(f, a), B: t => p.locator('#pl-sheet button', { hasText: t }).first(), txt: () => p.innerText('#pl-sheet'), shot: n => process.env.SHOT && p.screenshot({ path: `${process.env.SHOT}/${n}.png` }) };
    }
    const pc = await may('máy tính', { viewport: { width: 1280, height: 860 } }, LINK), dt = await may('điện thoại', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    // Mã cũ: thẻ Hôm nay mời cập nhật
    ok(await pc.until(() => ThuKyTwin.ask), 'nhận ra Google đang chạy mã cũ'); ok(/Đồng bộ điện thoại với máy tính\?/.test(await pc.p.innerText('#pl-today')), 'thẻ Hôm nay mời đồng bộ'); await pc.shot('v72a');
    await pc.p.locator('#pl-today .pl-row', { hasText: 'Đồng bộ điện thoại' }).locator('button', { hasText: 'Làm luôn' }).click(); ok(/Bước 1 trên 4/.test(await pc.txt()), 'mở hướng dẫn cập nhật mã, 4 bước'); await pc.shot('v72b');
    await pc.B('Chép mã mới').click(); await pc.until(() => window.mo.length); const code = await pc.G(() => navigator.clipboard.readText()); ok(/function kho/.test(code) && code.includes("'" + 'a'.repeat(40) + "'"), 'mã mới giữ đúng khóa đang dùng'); ok((await pc.G(() => window.mo[0])) === 'https://script.google.com/home', 'mở danh sách dự án, không tạo dự án mới');
    await pc.B('sang bước 2').click(); await pc.shot('v72c'); await pc.B('sang bước 3').click(); ok(/quyenLich/.test(await pc.txt()), 'bước 3: cho phép ghi lịch'); await pc.B('sang bước 4').click(); ok(/Manage deployments/.test(await pc.txt()), 'bước 4: sửa bản đang chạy'); await pc.shot('v72d');
    await pc.B('Kiểm tra').click(); ok(await pc.until(() => /mã cũ/.test(document.getElementById('gl-msg')?.textContent)), 'chưa đưa mã mới vào chạy: nói đúng chỗ thiếu');
    await pc.G(() => { addTaskItem({ title: 'Trình hồ sơ hạn mức' }); addEventItem({ title: 'Họp phòng', date: getOffsetDateISO(1), time: '09:00' }); saveAllData(); });
    G.old = false; await pc.B('Kiểm tra').click(); ok(await pc.until(() => ThuKyTwin.on), 'cập nhật xong là chạy'); ok(!/Đồng bộ điện thoại với máy tính\?/.test(await pc.p.innerText('#pl-today').catch(() => '')) || await pc.until(() => !ThuKyTwin.ask), 'thôi mời');
    // Điện thoại: có sẵn dữ liệu riêng, dán liên kết
    await dt.G(() => { addTaskItem({ title: 'Gọi khách chiều nay' }); saveAllData(); openSettingsModal(); }); ok(/Cần làm Kết nối vĩnh viễn trước/.test(await dt.p.innerText('#set-twin-status')), 'điện thoại chưa nối: nói rõ'); await dt.p.locator('#set-twin').scrollIntoViewIfNeeded(); await dt.shot('v72e'); await dt.p.click('#set-twin');
    await dt.p.fill('#gl-url', LINK); await dt.B(/^Kết nối$/).click(); ok(await dt.until(() => ThuKyTwin.on && tasks.some(t => t.title === 'Trình hồ sơ hạn mức') && events.some(e => e.title === 'Họp phòng')), 'dán liên kết là có đủ dữ liệu máy tính'); ok(await dt.G(() => tasks.some(t => t.title === 'Gọi khách chiều nay')), 'việc riêng của điện thoại còn nguyên');
    ok(await dt.until(() => /nhận thêm/.test(document.getElementById('toast-container').textContent)), 'báo đã gộp'); await pc.G(() => ThuKyTwin.run()); ok(await pc.until(() => /Gọi khách chiều nay/.test(document.getElementById('workspace-tasks').innerText)), 'máy tính hiện việc của điện thoại');
    // Tự gửi sau khi ghi, không cần bấm; sửa và xóa truyền sang
    await dt.G(() => { const t = tasks.find(x => x.title === 'Trình hồ sơ hạn mức'); t.title = 'Trình hồ sơ hạn mức mới'; events.splice(events.findIndex(e => e.title === 'Họp phòng'), 1); saveAllData(); }); const v = JSON.parse(G.props.dau).v; for (let i = 0; i < 70 && JSON.parse(G.props.dau).v === v; i++) await dt.p.waitForTimeout(100); ok(JSON.parse(G.props.dau).v > v, 'ghi xong tự gửi trong vài giây');
    await pc.G(() => ThuKyTwin.run()); ok(await pc.until(() => tasks.some(t => t.title === 'Trình hồ sơ hạn mức mới') && !events.some(e => e.title === 'Họp phòng')), 'máy tính nhận bản sửa và xóa');
    // Trí nhớ, và chữ đang gõ dở không bị mất
    await dt.G(() => { addMemory('Báo cáo cho anh luôn ngắn gọn'); }); await dt.G(() => ThuKyTwin.run()); await pc.G(() => ThuKyTwin.run()); ok(await pc.until(() => memories.some(m => /ngắn gọn/.test(m.text))), 'trí nhớ của Orion sang máy kia');
    const o = pc.p.locator('#workspace-tasks input[type=text]:visible').first(); if (await o.count()) { await o.click(); await pc.p.keyboard.type('đang gõ dở'); await dt.G(() => { addTaskItem({ title: 'Việc mới từ điện thoại' }); return ThuKyTwin.run(); }); await pc.G(() => ThuKyTwin.run()); ok(await o.inputValue() === 'đang gõ dở', 'chữ đang gõ còn nguyên'); }
    // Bảng trạng thái, tắt và bật lại
    await pc.G(() => { document.activeElement.blur(); ThuKyTwin.open(); }); await pc.G(() => ThuKyTwin.run()); ok(await pc.until(() => /Đã đồng bộ lúc.*Máy kia: iPhone/.test(document.getElementById('tw-st')?.textContent)), 'bảng ghi giờ và máy kia'); await pc.shot('v72f');
    await pc.B('Tắt trên máy này').click(); ok(/Đang tắt/.test(await pc.txt()), 'tắt được'); await pc.B('Bật lại').click(); ok(await pc.until(() => ThuKyTwin.on && tasks.some(t => t.title === 'Việc mới từ điện thoại')), 'bật lại thì lấy đủ'); await pc.G(() => ThuKyPlanner.closeSheet());
    // Đóng mở lại: giữ nguyên, không nhân đôi. Xóa sạch điện thoại: máy tính còn nguyên
    const n = await pc.G(() => tasks.length); await pc.p.reload(); await pc.until(() => window.ThuKyTwin?.on); await pc.p.waitForTimeout(1500); ok(await pc.G(() => tasks.length) === n, 'mở lại app: không nhân đôi');
    await dt.G(() => { openSettingsModal(); resetAllData(); resetAllData(); }); ok(await dt.until(() => /Máy kia giữ nguyên/.test(document.getElementById('toast-container').textContent)) && await dt.G(() => tasks.length === 0 && !ThuKyTwin.on), 'xóa sạch điện thoại: nói rõ, tự rời nhóm'); await pc.G(() => ThuKyTwin.run()); ok(await pc.G(() => tasks.length) === n, 'máy tính còn nguyên');
    await dt.p.locator('#toast-container button', { hasText: 'Hoàn tác' }).last().click(); ok(await dt.until(n => tasks.length === n && ThuKyTwin.on, n), 'hoàn tác xóa: đủ dữ liệu, nối lại'); await pc.G(() => ThuKyTwin.run()); ok(await pc.G(() => tasks.length) === n, 'máy tính không bị nhân đôi');
    // Mất mạng: báo nhẹ, có mạng tự làm tiếp
    G.down = true; await pc.G(() => { addTaskItem({ title: 'Ghi lúc mất mạng' }); return ThuKyTwin.run(); }); ok(/thử lại|mất mạng/.test(await pc.G(() => ThuKyTwin.status())), 'mất mạng: nói sẽ thử lại'); G.down = false; await pc.G(() => window.dispatchEvent(new Event('online'))); ok(await pc.until(() => /Đã đồng bộ/.test(ThuKyTwin.status())), 'có mạng tự làm tiếp');
    ok(!JSON.stringify(await pc.G(() => ThuKyVault.collect())).includes('script.google.com'), 'file sao lưu không chứa liên kết'); ok(!errs.length, 'không lỗi trang ' + errs.join(' | '));
    await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 900)); process.exit(1); });
