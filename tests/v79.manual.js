// v7.9: mức nhắc riêng bằng lời, giờ đi đường, nhắc lại việc chưa xong, ô sửa và Cài đặt. NODE_PATH=... node tests/v79.manual.js
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), H = 'http://localhost:8158'; let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
(async () => {
    await new Promise(r => srv.listen(8158, r)); const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = [];
    const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', viewport: { width: 390, height: 844 } }); ctx.setDefaultTimeout(5000); ctx.setDefaultNavigationTimeout(30000);
    await ctx.addInitScript(() => localStorage.setItem('thuky_scout', '{"pause":true}')); await ctx.route(u => !u.href.startsWith(H), r => r.abort());
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.clock.install({ time: new Date('2026-12-24T08:00:00+07:00') });   // thứ Năm
    await p.goto(H + '/index.html'); await p.waitForFunction(() => window.ThuKyCommands && window.ThuKyDayCal);
    const G = (f, a) => p.evaluate(f, a), noi = t => G(x => ThuKyCommands.handleLocal(x), t), dap = () => G(() => [...document.querySelectorAll('#chat-messages > *')].pop().innerText), shot = n => process.env.SHOT && p.screenshot({ path: `${process.env.SHOT}/${n}.png` });
    const E = ten => G(t => { const e = events.find(x => x.title === t); return e ? { ...e } : null; }, ten);
    await G(() => { tasks = []; events = []; delegations = []; notes = []; settings.gcalPush = false; saveAllData(); ThuKyCommands.renderAll(); });

    const T = ten => G(t => { const x = tasks.find(x => x.title === t); return x ? { ...x } : null; }, ten), ai = (a, t) => G(([x, y]) => ThuKyCommands.apply(x, y, { chat: true, reply: 'Dạ em đặt rồi ạ.' }).badges.join('\n'), [a, t]);
    const toast = async at => { await p.clock.setSystemTime(new Date(at)); await G(() => { document.querySelectorAll('#toast-container > *').forEach(x => x.remove()); checkMeetingReminders(); }); return G(() => document.getElementById('toast-container').innerText); };

    // Đặt lịch kèm mức nhắc
    ok(await noi('đặt lịch họp với Minh 9h mai, nhắc trước 1 tiếng') === true, 'đặt lịch kèm mức nhắc, không cần AI'); let e = await E('Họp với Minh'); ok(e.time === '09:00' && e.remind?.[0] === 60, 'ghi mức nhắc 1 tiếng'); ok(/Em nhắc trước 1 tiếng và lúc tới giờ/.test(await dap()), 'Orion nói lại mức nhắc');
    await noi('mai 14h họp ở Thủ Đức, đi mất 40 phút'); e = await E('Họp ở Thủ Đức'); ok(e?.travel === 40 && e.location === 'Thủ Đức', 'họp ở xa: nhớ 40 phút đi đường'); ok(/em nhắc Sếp đi lúc 13:20/.test(await dap()) && !/ở Thủ Đức.*ở Thủ Đức/.test(await dap().then(x => x.split('\n')[0])), 'nói giờ phải đi, không lặp nơi họp');

    // Đổi mức nhắc của lịch vừa đặt, của lịch gọi tên, của lịch có rồi
    ok(await noi('lịch này nhắc từ tối hôm trước') === true && (await E('Họp ở Thủ Đức')).remind[0] === 'eve', '"lịch này" là lịch vừa đặt'); ok(/nhắc từ 20:00 tối hôm trước/i.test(await dap()), 'nói lại 20:00');
    await noi('hoàn tác'); ok(!(await E('Họp ở Thủ Đức')).remind && (await E('Họp ở Thủ Đức')).travel === 40, 'hoàn tác chỉ bỏ mức nhắc vừa đổi');
    ok(await noi('nhắc anh trước 30 phút họp với Minh') === true && (await E('Họp với Minh')).remind[0] === 30 && await G(() => events.length + tasks.length) === 2, 'gọi tên lịch: đổi mức nhắc, không tạo việc mới');
    ok(await noi('mai 9h họp với Minh, nhắc trước 2 tiếng') === true && (await E('Họp với Minh')).remind[0] === 120 && await G(() => events.length) === 2, 'nói lại lịch đã có: chỉ đổi mức nhắc, không đặt trùng');
    ok(await noi('nhắc anh trước 30 phút họp hội đồng') === false, 'không có lịch đó thì để AI'); ok(await noi('nhắc anh trước 3h họp với Minh') === false, '3 tiếng hay 3 giờ chiều: để AI hỏi');
    await noi('đặt lịch gặp Lan ngày mai'); ok(/Mấy giờ/.test(await dap()), 'thiếu giờ thì hỏi'); await noi('10 giờ, nhắc trước 45 phút'); e = await E('Gặp Lan'); ok(e?.time === '10:00' && e.remind[0] === 45, 'trả lời giờ kèm mức nhắc');
    await noi('đặt lịch họp gấp 8 giờ 30 hôm nay, nhắc trước 1 tiếng'); ok(/đã qua, nên em chỉ nhắc lúc tới giờ/.test(await dap()), 'mốc đã qua thì nói thật');
    await noi('đi Hải Phòng từ 28 đến 30, nhắc trước 2 ngày'); e = await E('Đi Hải Phòng'); ok(e?.allDay && e.remind[0] === 2880, 'lịch cả ngày nhắc theo ngày');
    await noi('mỗi thứ hai 8 giờ họp giao ban'); ok(await noi('họp giao ban nhắc trước 10 phút') === true, 'đổi mức nhắc cho lịch lặp'); ok(await G(() => { const l = events.filter(x => x.title === 'Họp giao ban'); return l.length > 3 && l.every(x => x.remind?.[0] === 10); }), 'áp dụng cho mọi buổi trong chuỗi');
    await noi('nhắc anh gọi Hùng 11 giờ, nhắc trước 20 phút'); ok((await T('Gọi Hùng'))?.remind?.[0] === 20, 'việc cũng có mức nhắc riêng');

    // AI trả về
    await ai([{ type: 'create_event', title: 'Thăm nhà máy', date: '2026-12-29', time: '15:00', duration: 60, remindBefore: -1, travelMinutes: 90 }], 'hôm 29 anh qua thăm nhà máy lúc ba giờ chiều, chạy xe cỡ tiếng rưỡi, tối hôm trước nhắc anh'); e = await E('Thăm nhà máy'); ok(e.remind?.[0] === 'eve' && e.travel === 90, 'AI hiểu tối hôm trước và giờ đi đường');
    await ai([{ type: 'create_event', title: 'Ăn trưa', date: '2026-12-29', time: '12:00', duration: 60, remindBefore: 60, travelMinutes: 30 }], 'trưa 29 ăn trưa với phòng'); e = await E('Ăn trưa'); ok(!e.remind && !e.travel, 'Sếp không nói mà AI tự điền thì bỏ');
    await ai([{ type: 'create_event', title: 'Họp vùng', date: '2026-12-30', time: '09:00', duration: 60 }], 'xếp giúp họp vùng 9 giờ sáng ngày 30, nhắc anh trước 2 tiếng'); ok((await E('Họp vùng')).remind?.[0] === 120, 'AI quên mức nhắc thì lấy từ lời Sếp');
    ok(await G(() => { ThuKyCommands.buildContext('họp vùng'); return ThuKyCommands.buildContext('họp vùng').includes('nhắc trước 2 tiếng'); }), 'AI thấy mức nhắc riêng để trả lời khi được hỏi');

    // Tab Lịch và ô sửa
    await G(() => switchWorkspaceTab('schedule')); const the = p.locator('#schedule-container > div', { hasText: 'Họp ở Thủ Đức' }); ok(/đi mất 40 phút, đi lúc 13:20/.test(await the.innerText()), 'thẻ lịch hiện giờ phải đi'); await the.scrollIntoViewIfNeeded(); await shot('v79-the');
    await the.getByText('Sửa').click(); ok(await p.locator('#sc-v').inputValue() === '40' && await p.locator('#sc-r').inputValue() === 'null', 'ô sửa: đúng mức đang có'); await p.selectOption('#sc-r', '["eve"]'); await p.selectOption('#sc-v', '60'); await p.locator('#sc-r').scrollIntoViewIfNeeded(); await shot('v79-sua'); await p.getByText('Lưu', { exact: true }).click(); e = await E('Họp ở Thủ Đức'); ok(e.travel === 60 && e.remind[0] === 'eve' && e.time === '14:00', 'lưu mức nhắc mới');
    await the.getByText('Sửa').click(); await p.selectOption('#sc-r', 'null'); await p.selectOption('#sc-v', '0'); await p.getByText('Lưu', { exact: true }).click(); e = await E('Họp ở Thủ Đức'); ok(!('remind' in e) && !('travel' in e), 'chọn lại mức chung thì bỏ mức riêng');
    await p.locator('#schedule-container > div', { hasText: 'Gặp Lan' }).getByText('Sửa').click(); ok(await p.locator('#sc-r').inputValue() === '[45]', 'mức lạ (45 phút) vẫn hiện trong ô chọn'); const n0 = await G(() => document.querySelectorAll('#chat-messages > *').length); await p.getByText('Lưu', { exact: true }).click(); ok(await G(() => document.querySelectorAll('#chat-messages > *').length) === n0 && (await E('Gặp Lan')).remind[0] === 45, 'không đổi gì thì không ghi gì');
    ok(/TRIGGER:-PT120M/.test(await G(() => buildVEventBlock(events.find(x => x.title === 'Họp với Minh')))) && /TRIGGER:-PT0M/.test(await G(() => buildVEventBlock(events.find(x => x.title === 'Họp với Minh')))), 'file .ics có đủ mốc nhắc');

    // Nhắc khi app đang mở
    await G(() => { tasks = tasks.filter(x => x.title === 'Gọi Hùng'); events = [{ id: 'x1', title: 'Họp xa', date: '2026-12-24', time: '14:00', duration: 60, location: 'Thủ Đức', travel: 40 }]; saveAllData(); });
    ok(/Còn 20 phút: Gọi Hùng/.test(await toast('2026-12-24T10:40:00+07:00')), 'việc: nhắc đúng mức riêng'); ok(/Đến giờ \(11:00\): Gọi Hùng/.test(await toast('2026-12-24T11:00:30+07:00')), 'đúng giờ'); ok(!/Gọi Hùng/.test(await toast('2026-12-24T11:20:00+07:00')), 'giữa chừng thì im');
    ok(/Nhắc lại: Gọi Hùng hẹn 11:00/.test(await toast('2026-12-24T11:30:30+07:00')), 'quá 30 phút chưa xong: nhắc lại'); await shot('v79-nhaclai'); await p.locator('#toast-container button', { hasText: 'Đã xong' }).click(); ok((await T('Gọi Hùng')).status === 'done', 'bấm Đã xong ngay trên lời nhắc');
    ok(/Đến giờ đi: Họp xa lúc 14:00/.test(await toast('2026-12-24T13:20:10+07:00')), 'tới giờ phải đi'); ok(!/Họp xa/.test(await toast('2026-12-24T13:21:00+07:00')), 'mỗi mốc chỉ nhắc một lần');

    // Cài đặt
    await G(() => openSettingsModal()); ok(await p.locator('#set-nag').inputValue() === '30', 'Cài đặt: mặc định nhắc lại sau 30 phút'); await p.locator('#set-nag').scrollIntoViewIfNeeded(); await shot('v79-caidat'); await p.selectOption('#set-nag', '0'); await G(() => saveSettingsModal()); ok(await G(() => settings.nagMin) === 0, 'tắt nhắc lại được');
    ok(await G(() => document.documentElement.scrollWidth <= innerWidth), 'màn hình điện thoại không bị tràn ngang');
    ok(!errs.length, 'không lỗi trang ' + errs.join(' | ')); await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 900)); process.exit(1); });
