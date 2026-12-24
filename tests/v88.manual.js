// v8.8: chuông nhắc trong app và khi khóa máy. NODE_PATH=... node tests/v88.manual.js
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path'), { google, U, K, LINK } = require('./fake-google.js');
const ROOT = path.join(__dirname, '..'), H = 'http://localhost:8168'; let fails = 0; const G = google(), gs = []; G.nay = () => G.gio || Date.now();
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => {
    if (q.url === '/gs') { let b = ''; q.on('data', x => b += x); return q.on('end', () => { gs.push(JSON.parse(b)); r.writeHead(200, { 'content-type': 'application/json' }); r.end(G.post(b)); }); }   // sw.js hỏi đoạn mã Google
    const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f.endsWith('/') ? f + 'index.html' : f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }[path.extname(f)] || 'text/html' }); r.end(d); });
});
const IP = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
(async () => {
    await new Promise(r => srv.listen(8168, r)); const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=user-gesture-required'] }), errs = [];
    async function may(ten, { link = '', sw = 'block', clock = '', dungIcon = false, mot = false, perm = [], g = G, ...opt } = {}) {
        const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: sw, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', permissions: perm, ...opt }); ctx.setDefaultTimeout(8000); ctx.setDefaultNavigationTimeout(20000);
        if (dungIcon) await ctx.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true }));
        if (mot) await ctx.addInitScript(() => { if (location.protocol !== 'about:') localStorage.setItem('thuky_twin', '{"off":"tat"}'); });   // máy này không đồng bộ hai máy
        await ctx.addInitScript(l => {
            if (location.protocol === 'about:') return; localStorage.setItem('thuky_scout', '{"pause":true}'); if (l && !localStorage.getItem('thuky_glink')) localStorage.setItem('thuky_glink', l); window.__keu = [];
            const P = AudioContext.prototype, o = P.createOscillator; P.createOscillator = function () { __keu.push(Date.now()); return o.call(this); };
            // Chrome chạy ngầm không đăng ký được với máy chủ thông báo: giả lập địa chỉ nhận
            if (window.PushManager) { const q = PushManager.prototype; let s = null; q.getSubscription = async () => s; q.subscribe = async o => { window.__sub = o; return s = { endpoint: 'https://fcm.googleapis.com/fcm/send/may-thu', options: o, unsubscribe: async () => { s = null; return true; } }; }; }
        }, link);
        await ctx.route(u => !u.href.startsWith(H), async rt => { const q = rt.request(); if (q.url() !== U) return rt.abort(); try { const r = await g.fetch(U, { body: q.postData() }); return rt.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: await r.text() }); } catch (e) { return rt.abort(); } });
        const p = await ctx.newPage(); p.on('pageerror', e => errs.push(ten + ': ' + e.message)); p.on('console', m => /Content Security Policy/.test(m.text()) && errs.push(m.text())); if (clock) await p.clock.install({ time: new Date(clock) }); await p.goto(H + '/index.html'); await p.waitForTimeout(400);
        const E = (f, a) => p.evaluate(f, a); return {
            ctx, p, E, card: () => p.locator('#toast-container .bell-c'), nut: t => p.locator('#toast-container .bell-c button', { hasText: t }).first(), B: t => p.locator('#pl-sheet button', { hasText: t }).first(), sheet: () => p.innerText('#pl-sheet'), shot: n => process.env.SHOT && p.screenshot({ path: `${process.env.SHOT}/v88-${n}.png` }),
            until: async (f, a) => { for (let i = 0; i < 60; i++) { if (await E(f, a)) return true; await p.waitForTimeout(100); } return false; }, toi: async t => { await p.clock.setSystemTime(new Date(t)); await E(() => updateClockAndGreeting()); await p.waitForTimeout(250); }
        };
    }
    const D = '2026-12-23', at = t => `${D}T${t}+07:00`;

    // ---------- 1. App đang mở ----------
    const trongApp = async () => {
    const a = await may('trong app', { clock: at('09:00:00'), perm: ['notifications'] });
    await a.E(d => { settings.autoSpeak = false; events = [{ id: 'e1', title: 'Họp với Lan', date: d, time: '10:00', duration: 60, location: 'Phòng 3' }, { id: 'e2', title: 'Gặp Hùng', date: d, time: '13:00', duration: 90 }]; tasks = [{ id: 't1', title: 'Gọi khách', status: 'todo', category: 'Cá nhân', priority: 'medium', subtasks: [], dueDate: d, deadline: '11:20', createdAt: '2026-12-20T00:00:00Z' }]; saveAllData(); ThuKyCommands.renderAll(); }, D);
    await a.p.locator('#live-clock').tap(); await a.toi(at('09:45:10')); ok(/Còn 15 phút: Họp với Lan — Phòng 3/.test(await a.card().innerText()) && await a.card().count() === 1, 'trước 15 phút: hiện khung nhắc'); ok(await a.until(() => __keu.length === 6), 'có chuông'); await a.shot('khung');
    await a.p.clock.fastForward(120e3); await a.p.waitForTimeout(200); ok(await a.card().count() === 1, 'hai phút sau khung vẫn còn'); for (let i = 0; i < 5; i++) await a.E(i => showToast('Tin ' + i), i); ok(await a.card().count() === 1 && await a.p.locator('#toast-container > *').count() === 4, 'thông báo khác không đẩy mất khung nhắc');
    await a.nut('Nhắc lại sau 5 phút').tap(); ok(await a.card().count() === 0, 'bấm nhắc lại: cất khung'); await a.toi(at('09:52:30')); ok(await a.card().count() === 1, '5 phút sau nhắc lại'); await a.nut('Đã biết').tap(); await a.toi(at('09:53:30')); ok(await a.card().count() === 0, 'đã biết: không hiện lại');
    let n = await a.E(() => __keu.length); await a.toi(at('10:00:05')); ok(/Đến giờ \(10:00\)/.test(await a.card().innerText()) && await a.nut('Ghi nhanh').count() === 1, 'đúng giờ họp'); await a.toi(at('10:00:40')); await a.toi(at('10:01:40')); await a.toi(at('10:03:00')); await a.p.waitForTimeout(300); ok(await a.E(() => __keu.length) === n + 18, 'chưa bấm thì kêu thêm hai lần rồi thôi: ' + (await a.E(() => __keu.length) - n));
    await a.toi(at('11:01:00')); ok(!/Họp với Lan/.test((await a.card().allInnerTexts()).join()), 'họp tan: tự cất khung'); await a.toi(at('11:20:05')); ok(/Gọi khách/.test(await a.card().innerText()), 'việc tới giờ'); await a.shot('viec'); await a.nut('Đã xong').tap(); ok(await a.E(() => tasks[0].status === 'done') && await a.card().count() === 0, 'bấm Đã xong ngay trên khung');
    await a.toi(at('13:25:00')); ok(/Đang diễn ra từ 13:00: Gặp Hùng/.test(await a.card().innerText()), 'mở app muộn 25 phút: vẫn báo họp đang diễn ra'); await a.E(() => deleteEvent('e2')); ok(await a.until(() => !document.querySelector('.bell-c')), 'xóa lịch thì khung mất theo');
    n = await a.E(() => __keu.length); await a.E(() => ThuKyCommands.handleLocal('tắt chuông')); await a.E(d => { events.push({ id: 'e3', title: 'Bí mật nhân sự', date: d, time: '14:00', duration: 30, isConfidential: true }); saveAllData(); }, D); await a.toi(at('14:00:05')); ok(/một lịch Mật/.test(await a.card().innerText()) && !/nhân sự/.test(await a.card().innerText()), 'mục Mật không lộ tên'); await a.p.waitForTimeout(300); ok(await a.E(() => __keu.length) === n, 'đã tắt chuông: chỉ hiện khung');
    await a.nut('Đã biết').tap(); await a.p.reload(); await a.p.waitForTimeout(500); await a.toi(at('14:04:00')); ok(await a.card().count() === 0, 'tải lại trang: lời đã biết không hiện lại');
    await a.E(() => ThuKyCommands.handleLocal('nhắc lịch k thấy có cảnh báo nhỉ')); ok(/Chuông nhắc/.test(await a.sheet()) && /Kết nối vĩnh viễn/.test(await a.sheet()), 'hỏi sao không thấy cảnh báo: mở trang Chuông nhắc, nói cần gì'); ok(/chưa bật/i.test(await a.E(() => chatHistory.at(-1).text)), 'trả lời đúng tình trạng'); await a.shot('trang-chua-noi'); await a.ctx.close();

    };

    // ---------- 2. iPhone mở bằng Safari, chưa thêm ra màn hình chính ----------
    const safari = async () => {
    const i = await may('iPhone', { userAgent: IP, link: LINK, clock: at('09:00:00') }); await i.E(() => { ThuKyBell.open(); }); ok(/Thêm vào Màn hình chính/.test(await i.sheet()), 'iPhone trong Safari: chỉ cách thêm ra màn hình chính'); await i.shot('iphone'); await i.ctx.close();

    };

    // ---------- 3. Bật báo khi khóa máy ----------
    const khoaMay = async () => {
    const c = await may('khóa máy', { link: LINK, mot: true, sw: 'allow', perm: ['notifications'], isMobile: false, hasTouch: false }); const now = await c.E(() => Date.now()); const gio = m => { const d = new Date(now + m * 6e4 + 7 * 36e5); return [d.toISOString().slice(0, 10), d.toISOString().slice(11, 16)]; };
    await c.E(() => navigator.serviceWorker.ready.then(() => 1)); await c.E(([[d, t], [d2, t2]]) => { settings.autoSpeak = false; settings.gcalReminderMin = 15; events = [{ id: 'g1', title: 'Họp chi nhánh', date: d, time: t, duration: 60, location: 'Tầng 5' }, { id: 'g2', title: 'Thưởng Tết', isConfidential: true, date: d2, time: t2, duration: 60 }]; saveAllData(); ThuKyCommands.renderAll(); }, [gio(60), gio(26 * 60)]);
    ok(await c.until(() => /Chưa bật báo khi khóa máy/.test(document.getElementById('pl-today')?.textContent)), 'thẻ Hôm nay mời bật'); await c.p.locator('#pl-today .pl-row', { hasText: 'khi khóa máy' }).locator('button', { hasText: 'Bật chuông' }).click(); await c.B('Bật báo khi khóa máy').click(); ok(await c.until(() => /vừa gửi một thông báo thử/.test(document.getElementById('bl-st')?.textContent)), 'bật được: ' + await c.p.innerText('#bl-st')); await c.shot('da-bat');
    ok(await c.E(() => ThuKyBell.state) === 'on' && G.hen.length === 1 && G.go.length === 1 && /^vapid t=.+\..+\..+, k=.+/.test(G.go[0].headers.Authorization), 'đoạn mã Google giữ địa chỉ máy, đặt đồng hồ, gõ cửa thử'); const store = JSON.stringify(G.props); ok(!/chi nhánh|Tầng 5|Thưởng/.test(store), 'trên Google chỉ có mốc giờ, không có nội dung');
    const nid = Object.keys(G.props).find(k => /^cl_/.test(k)), moc = () => JSON.parse(G.props[nid]); ok(moc().length === 4, 'đủ mốc nhắc của hai lịch: ' + moc().length); await c.E(() => { tasks.push({ id: 'k1', title: 'Gọi bác sĩ', status: 'todo', category: 'Cá nhân', priority: 'medium', subtasks: [], dueDate: events[0].date, deadline: events[0].time, createdAt: new Date().toISOString() }); saveAllData(); }); await c.p.waitForTimeout(1800); ok(moc().length === 5, 'thêm việc có giờ: mốc mới lên ngay: ' + moc().length);

    // Gõ cửa thật vào service worker
    const cdp = await c.ctx.newCDPSession(c.p), regs = []; cdp.on('ServiceWorker.workerRegistrationUpdated', x => regs.push(...x.registrations)); await cdp.send('ServiceWorker.enable'); await c.p.waitForTimeout(300); const rid = regs.find(x => !x.isDeleted).registrationId; await c.E(() => ThuKyPlanner.closeSheet());
    const go = async () => { await cdp.send('ServiceWorker.deliverPushMessage', { origin: H, registrationId: rid, data: '' }); await c.p.waitForTimeout(700); }, hien = () => c.E(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map(x => ({ b: x.body, k: x.tag, im: x.silent }))), don = () => c.E(async () => (await (await navigator.serviceWorker.ready).getNotifications()).forEach(x => x.close()));
    await go(); let h = await hien(); ok(h.length === 1 && /Chuông chạy tốt/.test(h[0].b), 'gõ cửa thử: hiện thông báo ' + JSON.stringify(h)); await don();
    const L = (m, k, x) => ({ t: now + m * 6e4, k, x }); const mau = { list: [L(-300, 'E|a|1', 'Quá cũ'), L(-20, 'E|b|1', 'Còn 15 phút: Họp B'), L(-5, 'E|b|2', 'Đến giờ: Họp B'), L(-4, 'T|c|1', 'Đến giờ: Gọi C'), L(30, 'E|d|1', 'Chưa tới')], seen: now - 40 * 6e4, rung: [], shared: false };
    // Không còn trang nào mở: gõ cửa từ ngoài, rồi mở lại để xem thông báo đã hiện
    const dong = async (f = async () => {}) => { await c.p.goto('about:blank'); await f(); await cdp.send('ServiceWorker.deliverPushMessage', { origin: H, registrationId: rid, data: '' }); await c.p.waitForTimeout(700); await c.p.goto(H + '/privacy.html'); return hien2(); };
    const E = (f, a) => c.p.evaluate(f, a), hien2 = () => E(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map(x => ({ b: x.body, k: x.tag, im: x.silent }))), don2 = () => E(async () => (await (await navigator.serviceWorker.ready).getNotifications()).forEach(x => x.close())), kv2 = o => E(o => new Promise(ok => { const q = indexedDB.open('thuky_chuong', 1); q.onsuccess = () => { const t = q.result.transaction('kv', 'readwrite'); Object.entries(o).forEach(([k, v]) => t.objectStore('kv').put(v, k)); t.oncomplete = () => { q.result.close(); ok(); }; }; }), o);
    await c.p.goto(H + '/privacy.html'); await c.p.waitForTimeout(300); await kv2(mau); await go(); ok((await hien2()).length === 0, 'máy tính đang mở trang: thông báo nhường cho khung nhắc trong app');
    h = await dong(); ok(h.length === 2 && h.some(x => /^Lúc \d\d:\d\d\. Đến giờ: Họp B$/.test(x.b)) && h.some(x => /Gọi C$/.test(x.b)), 'app đã đóng: hiện đúng lời tới lượt, mỗi mục một lời ' + JSON.stringify(h.map(x => x.b)));
    await don2(); h = await dong(); ok(h.length === 1 && h[0].im && /Gọi C|Họp B/.test(h[0].b), 'gõ lần nữa mà không có gì mới: hiện lại, không kêu ' + JSON.stringify(h)); await don2();
    await kv2({ rung: [], list: [] }); h = await dong(); ok(h.length === 1 && /Chạm để mở app/.test(h[0].b), 'không rõ lời nhắc nào: vẫn báo một câu chung ' + h[0]?.b); await don2();
    // Hai máy đồng bộ: hỏi đoạn mã Google để lấy lời nhắc mới nhất của máy kia
    const B = require('../js/bell.js'), id = Object.keys(G.props).find(k => /^cm_/.test(k)).slice(3), m = JSON.parse(G.props['cm_' + id]); m.n = 'chung'; G.props['cm_' + id] = JSON.stringify(m); G.props.cb_chung = await B.pack([{ at: Date.now(), key: 'E|kia|1', text: 'Đến giờ: Lịch máy kia vừa đặt' }]);
    await kv2({ shared: true, link: { u: H + '/gs', k: K }, d: id, rung: [], list: [{ t: Date.now(), k: 'E|cu|1', x: 'Lời cũ trên máy này' }] }); h = await dong(); ok(h.length === 1 && /Lịch máy kia vừa đặt/.test(h[0].b) && gs.at(-1)?.x === 'bao', 'hai máy: lấy đúng lời của máy kia ' + JSON.stringify(h.map(x => x.b))); await don2();
    await kv2({ link: { u: 'http://localhost:1/x', k: K }, rung: [] }); h = await dong(); ok(h.length === 1 && /Lời cũ trên máy này/.test(h[0].b), 'không hỏi được Google: dùng bản trên máy ' + JSON.stringify(h.map(x => x.b))); await don2();
    const sw = c.ctx.serviceWorkers()[0]; ok(!!sw && await sw.evaluate(() => typeof goCua === 'function' && !/iPhone/.test(navigator.userAgent)), 'nhận ra máy tính'); await c.ctx.close();

    };

    // ---------- 4. iPhone đã thêm ra màn hình chính, đang đồng bộ với máy tính ----------
    const iphone = async () => {
        const G2 = google(), i = await may('iPhone 2', { userAgent: IP, link: LINK, sw: 'allow', perm: ['notifications'], g: G2, dungIcon: true }); await i.E(() => navigator.serviceWorker.ready.then(() => 1));
        const gio = await i.E(() => { const d = new Date(Date.now() + 90 * 6e4 + 7 * 36e5).toISOString(); return [d.slice(0, 10), d.slice(11, 16)]; }); await i.E(([d, t]) => { settings.autoSpeak = false; events = [{ id: 'p1', title: 'Họp sáng', date: d, time: t, duration: 60 }]; saveAllData(); }, gio);
        ok(await i.until(() => ThuKyTwin.on), 'đã đồng bộ hai máy'); await i.E(() => ThuKyBell.open()); await i.B('Bật báo khi khóa máy').tap(); ok(await i.until(() => /vừa gửi một thông báo thử/.test(document.getElementById('bl-st')?.textContent)), 'iPhone bật được'); await i.shot('iphone-bat');
        ok(await (async () => { for (let k = 0; k < 40; k++) { if (G2.props.cl_chung && G2.props.cb_chung) return true; await i.p.waitForTimeout(100); } })(), 'mốc giờ nằm ở nhóm chung, kèm lời nhắc đóng gói cho máy kia'); const me = Object.keys(G2.props).find(k => /^cm_/.test(k)).slice(3);
        await i.E(() => ThuKyTwin.run());
        // Máy tính ghi thêm lịch: iPhone đồng bộ xong thì gửi lại mốc đủ cả hai
        const j = await may('máy tính', { link: LINK, g: G2, isMobile: false, hasTouch: false }); ok(await j.until(() => events.some(e => e.title === 'Họp sáng')), 'máy tính nhận lịch từ iPhone'); await j.E(([d, t]) => { events.push({ id: 'p2', title: 'Họp chiều', date: d, time: t, duration: 30 }); saveAllData(); return ThuKyTwin.run(); }, gio);
        const cho = async f => { for (let k = 0; k < 40; k++) { if (await f()) return true; await i.p.waitForTimeout(300); } return false; };
        ok(await cho(async () => { await j.E(() => ThuKyTwin.run()); await i.E(() => ThuKyTwin.run()); return i.E(() => events.some(e => e.title === 'Họp chiều')); }), 'iPhone nhận lịch từ máy tính');
        let goi = ''; const xem = async () => goi = JSON.stringify((await i.E(async b => { const s = await new Response(new Blob([Uint8Array.from(atob(b.slice(1)), x => x.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).text(); return JSON.parse(s); }, G2.ask({ x: 'bao', d: me }).b)).map(x => x[2])); ok(await cho(async () => { await xem(); return /Họp sáng/.test(goi) && /Họp chiều/.test(goi); }), 'gói lời nhắc có lịch của cả hai máy ' + goi); await j.ctx.close();
        // App đang mở trên iPhone mà có tiếng gõ cửa: vẫn phải hiện, nếu không Apple thu quyền
        const w = i.ctx.serviceWorkers()[0]; const ua = await w.evaluate(() => navigator.userAgent); await i.E(l => ThuKyBell._.kv({ link: l, rung: [], test: 0 }), { u: 'http://localhost:1/x', k: K }); await w.evaluate(u => { Object.defineProperty(self.navigator, 'userAgent', { get: () => u, configurable: true }); return goCua(); }, IP); const n = await i.E(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map(x => x.body)); ok(n.length === 1, 'iPhone đang mở app: vẫn hiện thông báo ' + n + (/iPhone/.test(ua) ? '' : ' (giả tên máy trong sw)'));
        await i.E(() => { ThuKySync.useLink?.(null); ThuKyBell.unlink(); }); ok(await (async () => { for (let k = 0; k < 40; k++) { if (!Object.keys(G2.props).some(x => /^cm_/.test(x)) && !G2.hen.length) return true; await i.p.waitForTimeout(100); } })(), 'ngắt kết nối: Google thôi gõ cửa, tắt đồng hồ'); await i.ctx.close();
    };

    // ---------- 5. Đoạn mã cũ, bị chặn thông báo, chưa đủ quyền ----------
    const truongHopKho = async () => {
        const x = await may('mã cũ', { link: LINK, perm: ['notifications'], g: Object.assign(google(), { v72: true }) }); await x.E(() => ThuKyBell.open()); ok(await x.until(() => /bản cũ/.test(document.getElementById('bl-st')?.textContent)), 'đoạn mã cũ: nói rõ cần thay một lần'); await x.B('Cập nhật mã').tap(); ok(/Cập nhật mã để báo khi khóa máy/.test(await x.sheet()) && /Bước 1 trên 4/.test(await x.sheet()), 'mở phần cập nhật mã'); await x.E(() => ThuKyPlanner.closeSheet()); await x.ctx.close();
        const x2 = await may('mã cũ trên iPhone', { link: LINK, userAgent: IP, dungIcon: true, sw: 'allow', perm: ['notifications'], g: Object.assign(google(), { v72: true }) }); await x2.E(() => ThuKyBell.open()); await x2.B('Cập nhật mã').tap(); ok(/máy tính/.test(await x2.sheet()) && /Chuông nhắc/.test(await x2.sheet()), 'trên iPhone: bảo làm phần này trên máy tính, chỉ đúng mục'); await x2.shot('cap-nhat-iphone'); await x2.ctx.close();
        const y = await may('bị chặn', { link: LINK }); await y.E(() => ThuKyBell.open()); ok(await y.until(() => /đang chặn thông báo/.test(document.getElementById('bl-st')?.textContent)), 'bị chặn thông báo: chỉ cách mở lại'); await y.ctx.close();
        const G3 = google(); G3.thieuQuyen = true; const z = await may('thiếu quyền', { link: LINK, sw: 'allow', perm: ['notifications'], g: G3 }); await z.E(() => navigator.serviceWorker.ready.then(() => 1)); await z.E(() => ThuKyBell.open()); await z.B('Bật báo khi khóa máy').tap(); ok(await z.until(() => /đánh dấu hết các ô quyền/.test(document.getElementById('bl-st')?.textContent)), 'Google thiếu quyền canh giờ: nói cách cho đủ quyền'); ok(await z.E(() => ThuKyBell.state) !== 'on', 'chưa bật được thì không nói là đã bật');
        G3.thieuQuyen = false; await z.B('Thử lại').tap(); await z.B('Bật báo khi khóa máy').tap(); ok(await z.until(() => /vừa gửi một thông báo thử/.test(document.getElementById('bl-st')?.textContent)), 'cho đủ quyền rồi thì bật được'); await z.ctx.close();
    };
    const chay = await Promise.allSettled([trongApp(), safari(), khoaMay(), iphone(), truongHopKho()]); chay.forEach((x, i) => x.status === 'rejected' && ok(false, `phần ${i + 1} dừng giữa chừng: ${x.reason.stack.slice(0, 500)}`));
    ok(!errs.length, 'không lỗi JS ' + errs.join(' | ')); await b.close(); srv.close(); console.log(fails ? `\n${fails} MỤC HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
