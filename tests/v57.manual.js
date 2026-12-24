// v5.7: micrô iPhone chỉ mở được trong cú chạm, báo đúng nguyên nhân; nút Sửa trong tab Lịch. NODE_PATH=... node tests/v57.manual.js
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), H = 'http://localhost:8136'; let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
(async () => {
    await new Promise(r => srv.listen(8136, r)); const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = [];
    const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' });
    await ctx.route(u => !u.href.startsWith(H), r => r.abort());
    await ctx.addInitScript(() => {
        localStorage.setItem('thuky_scout', '{"pause":true}'); localStorage.setItem('thuky_ear_no', '1'); const w = window; w.__said = []; w.__log = []; w.__err = ''; w.__granted = false; let tap = false;
        document.addEventListener('click', () => { tap = true; setTimeout(() => { tap = false; }, 0); }, true);
        const t = new EventTarget(); Object.assign(t, { speak(u) { w.__said.push(u.text); w.__log.push('nói'); u.onstart?.(); setTimeout(() => u.onend?.(), 20); }, cancel() {}, getVoices: () => [] }); Object.defineProperty(w, 'speechSynthesis', { value: t }); w.SpeechSynthesisUtterance = function (x) { this.text = x; };
        // Như iPhone: chưa có quyền thì chỉ hỏi được trong cú chạm
        w.SpeechRecognition = w.webkitSpeechRecognition = function () {
            this.start = () => { w.__rec = this; w.__log.push(tap ? 'mic trong cú chạm' : 'mic ngoài cú chạm'); const e = w.__err || (!w.__granted && !tap ? 'not-allowed' : ''); setTimeout(() => { if (e) { this.onerror?.({ error: e }); this.onend?.(); } else { w.__granted = true; this.onstart?.(); } }, 5); };
            this.stop = this.abort = () => setTimeout(() => this.onend?.(), 5);
        };
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async x => { w.__clip = x; } } });
    });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(H + '/index.html'); await p.waitForTimeout(400);
    const G = (f, a) => p.evaluate(f, a), toast = () => p.innerText('#toast-container'), clear = () => G(() => { document.getElementById('toast-container').innerHTML = ''; __log.length = 0; });
    // Micrô
    await p.click('#btn-mic'); await p.waitForTimeout(150); ok(await G(() => __log.join()) === 'mic trong cú chạm' && await G(() => __granted), 'lần đầu: mic mở ngay trong cú chạm, iPhone cho phép'); await G(() => __rec.stop()); await p.waitForTimeout(700); await clear();
    await p.click('#btn-mic'); await p.waitForTimeout(900); ok(/^nói,mic/.test(await G(() => __log.join())), 'từ lượt hai vẫn có tiếng "Dạ" lót: ' + await G(() => __log.join())); await G(() => __rec.stop()); await p.waitForTimeout(700); await clear();
    for (const [code, re, name] of [['not-allowed', /chưa cho phép/, 'chưa cho phép'], ['service-not-allowed', /tắt Đọc chính tả/, 'tắt Đọc chính tả'], ['audio-capture', /đang bận/, 'micrô bận']]) {
        await G(c => { __err = c; }, code); await p.click('#btn-mic'); await p.waitForTimeout(900); ok(re.test(await toast()), 'báo đúng nguyên nhân: ' + name);
        if (code === 'audio-capture') { await p.screenshot({ path: '/tmp/v57-mic.png' }); await p.locator('#toast-container').getByText('Báo lỗi').click(); ok(/Orion v\d+\.\d+[\s\S]*mic báo lỗi audio-capture/.test(await G(() => document.getElementById('rp-info').textContent)), 'nút Báo lỗi kèm nhật ký micrô'); await G(() => ThuKyPlanner.closeSheet()); }
        await G(() => { __err = ''; }); await clear();
    }
    await p.click('#btn-mic'); await p.waitForTimeout(100); ok(/^mic trong cú chạm/.test(await G(() => __log.join())), 'sau khi bị từ chối, chạm lại là hỏi quyền ngay'); await G(() => __rec.stop()); await p.waitForTimeout(700);
    await G(() => { __err = 'service-not-allowed'; ThuKyVoice.start(); }); await p.waitForFunction(() => /Đọc chính tả/.test(document.querySelector('#conv-overlay')?.innerText || ''), null, { timeout: 8000 }); ok(true, 'chế độ Trò chuyện cũng báo đúng nguyên nhân'); await G(() => { ThuKyVoice.end(); __err = ''; }); await clear();
    // Sửa lịch
    const day = n => G(k => getOffsetDateISO(k), n), T = await day(1), T2 = await day(2);
    await G(([d, d2]) => { events.length = 0; events.push({ id: 'a', title: 'Họp với Lan', date: d, time: '09:00', duration: 60, location: 'Hội sở' }, { id: 'b', title: 'Gặp Hùng', date: d2, time: '14:00', duration: 60, location: '' }, { id: 'c', title: 'Giao ban tháng', date: d, time: '07:00', duration: 25, location: '', repeat: 'weekly' }); sortEvents(); saveAllData(); renderSchedule(); switchWorkspaceTab('schedule'); }, [T, T2]);
    const row = t => p.locator('#schedule-container > div', { hasText: t }).getByRole('button', { name: 'Sửa' }); await p.waitForTimeout(200); await row('Họp với Lan').scrollIntoViewIfNeeded(); await p.screenshot({ path: '/tmp/v57-list.png' });
    ok(await G(() => document.documentElement.scrollWidth <= 390 && [...document.querySelectorAll('#schedule-container button')].every(x => x.getBoundingClientRect().right <= 390)), 'thêm nút mà không tràn khung iPhone');
    await row('Họp với Lan').click(); await p.fill('#sc-d', T2); await p.fill('#sc-t', '14:30'); ok(/Trùng giờ với "Gặp Hùng" lúc 14:00/.test(await p.innerText('#sc-w')), 'chọn giờ trùng thì báo ngay'); await p.waitForTimeout(150); await p.screenshot({ path: '/tmp/v57-edit.png' });
    await p.fill('#sc-t', '16:00'); ok(await p.isHidden('#sc-w'), 'đổi giờ khác thì hết báo'); await p.fill('#sc-n', 'Họp với Lan và Tuấn'); await p.selectOption('#sc-m', '90'); await p.fill('#sc-l', 'Cầu Giấy'); await p.locator('#pl-sheet').getByRole('button', { name: 'Lưu' }).click();
    const a = () => G(() => { const { title, date, time, duration, location } = events.find(e => e.id === 'a'); return [title, date, time, duration, location].join('|'); });
    ok(await a() === `Họp với Lan và Tuấn|${T2}|16:00|90|Cầu Giấy`, 'lưu đủ tên, ngày, giờ, thời lượng, nơi'); ok(/Họp với Lan và Tuấn/.test(await p.innerText('#schedule-container')), 'danh sách cập nhật ngay');
    await p.locator('#toast-container').getByText('Hoàn tác').click(); ok(await a() === `Họp với Lan|${T}|09:00|60|Hội sở`, 'Hoàn tác trả lại như cũ');
    await row('Giao ban tháng').click(); ok(await p.inputValue('#sc-m') === '25' && /chỉ sửa buổi này/.test(await p.innerText('#pl-sheet')), 'thời lượng lạ vẫn giữ, có nhắc lịch lặp'); await p.fill('#sc-d', T2); await p.locator('#pl-sheet').getByRole('button', { name: 'Lưu' }).click();
    ok(await G(([d, d2]) => { const l = events.filter(e => e.title === 'Giao ban tháng'), x = l.find(e => e.id === 'c'), rest = l.filter(e => e.id !== 'c'), dw = s => new Date(s + 'T12:00:00').getDay(); return x.date === d2 && !x.repeat && rest.length >= 4 && rest.every(e => dw(e.date) === dw(d)) && rest.filter(e => e.repeat).length === 1; }, [T, T2]), 'dời một buổi của lịch lặp không kéo cả chuỗi');
    await row('Gặp Hùng').click(); await p.fill('#sc-n', ' '); await p.locator('#pl-sheet').getByRole('button', { name: 'Lưu' }).click(); ok(await G(() => events.find(e => e.id === 'b').title === 'Gặp Hùng' && !!document.getElementById('pl-sheet')), 'bỏ trống tên thì không lưu');
    ok(!errs.length, 'không lỗi trang ' + errs.join(' | ')); await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 900)); process.exit(1); });
