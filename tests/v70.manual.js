// v7.0: tự báo khi có bản mới, có service worker thật. NODE_PATH=... node tests/v70.manual.js
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), H = 'http://localhost:8151'; let fails = 0, ver = '', slow = 0, down = false, asks = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const now = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').match(/id="app-version"[^>]*>v([\d.]+)</)[1];
const srv = http.createServer((q, r) => {
    let f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (/moi=/.test(q.url)) asks++; if (down) return q.socket.destroy();
    fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } const home = f.endsWith('index.html'); if (home && ver) d = d.toString().replace(`>v${now}<`, `>v${ver}<`);
        setTimeout(() => { r.writeHead(200, { 'cache-control': 'max-age=600', 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/json' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }, home ? slow : 0); });
});
(async () => {
    await new Promise(r => srv.listen(8151, r)); const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = [];
    const ctx = await b.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
    await ctx.addInitScript(() => localStorage.setItem('thuky_scout', '{"pause":true}')); await ctx.route(u => !u.href.startsWith(H), rt => rt.abort());
    const p = await ctx.newPage(), G = (f, a) => p.evaluate(f, a), bar = p.locator('#update-bar'); p.on('pageerror', e => errs.push(e.message));
    const until = async (f, a) => { for (let i = 0; i < 100; i++) { try { if (await G(f, a)) return true; } catch (e) { /* đang tải lại */ } await p.waitForTimeout(100); } return false; };
    await p.goto(H + '/index.html'); ok(await until(() => !!navigator.serviceWorker.controller), 'service worker chạy'); ok(await until(async () => !!await (await caches.open('orion-shell-1')).match(location.origin + '/index.html')), 'đã cất bản đang dùng');
    await G(() => ThuKyUpdate.check(true)); ok(!await bar.count(), 'cùng số phiên bản: không báo');
    const n = asks; await G(() => ThuKyUpdate.check()); ok(asks === n, 'vừa hỏi xong: không hỏi lại ngay');
    ver = '6.1'; await G(() => ThuKyUpdate.check(true)); ok(!await bar.count(), 'mạng trả bản cũ hơn: không báo');
    down = true; await G(() => ThuKyUpdate.check(true)); ok(!await bar.count(), 'mất mạng: im lặng'); down = false;
    ver = '99.1'; await G(() => ThuKyUpdate.check(true)); ok(/Có bản mới v99\.1/.test(await bar.innerText()), 'có bản mới: hiện dòng báo');
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '/v70.png' }); ok(await G(() => { const h = document.getElementById('update-bar').getBoundingClientRect(), hit = q => { const r = document.querySelector(q).getBoundingClientRect(); return r.width && !(r.right <= h.left || r.left >= h.right || r.bottom <= h.top || r.top >= h.bottom); }; return h.left >= 0 && h.right <= innerWidth && !['#chat-input', '#workspace-ai', 'nav.mobile-nav', 'button[title^="Cài đặt"]'].some(hit); }), 'không che ô nhắn tin, thanh dưới và nút Cài đặt');
    await p.click('#update-bar button[aria-label="Để sau"]'); await G(() => ThuKyUpdate.check(true)); ok(!await bar.count(), 'bấm ×: không làm phiền ngay');
    // Bản mới, mạng chậm hơn 4 giây: vẫn phải lên bản mới, giữ chữ đang gõ và dữ liệu vừa ghi
    await G(() => ThuKyUpdate.show('99.1')); slow = 4600; await p.fill('#chat-input', 'nhắc anh gọi'); await G(() => { tasks.unshift({ id: 'moi1', title: 'Việc vừa ghi', category: 'Khác', priority: 'medium', completed: false }); saveAllData(); }); await p.click('#update-bar button >> nth=0');
    ok(await p.innerText('#update-bar') === 'Đang tải bản mới…', 'chạm: báo đang tải');
    await p.waitForEvent('load', { timeout: 20000 }); ok(await until(() => document.getElementById('app-version')?.textContent === 'v99.1'), 'mạng chậm vẫn lên đúng bản mới'); slow = 0;
    ok(await until(() => document.getElementById('chat-input').value === 'nhắc anh gọi'), 'giữ chữ đang gõ'); ok(await G(() => tasks.some(t => t.id === 'moi1')), 'giữ việc vừa ghi');
    await G(() => ThuKyUpdate.check(true)); ok(!await bar.count(), 'lên bản mới rồi thì thôi báo');
    // Tự hỏi khi quay lại app
    await p.reload(); await p.waitForTimeout(300); ver = '99.2'; const k = asks; await G(() => document.dispatchEvent(new Event('visibilitychange'))); ok(await until(() => !!document.getElementById('update-bar')) && asks > k, 'quay lại app: tự hỏi và tự báo');
    ok(!errs.length, 'không lỗi trang ' + errs.join(' | ')); await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 900)); process.exit(1); });
