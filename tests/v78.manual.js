// v7.8: lịch cả ngày do app tạo, việc lặp, cuối tháng, tuần sau, hỏi bận, báo đã làm. NODE_PATH=... node tests/v78.manual.js
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), H = 'http://localhost:8156'; let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
(async () => {
    await new Promise(r => srv.listen(8156, r)); const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = [];
    const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', viewport: { width: 390, height: 844 } }); ctx.setDefaultTimeout(5000); ctx.setDefaultNavigationTimeout(30000);
    await ctx.addInitScript(() => localStorage.setItem('thuky_scout', '{"pause":true}')); await ctx.route(u => !u.href.startsWith(H), r => r.abort());
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.clock.install({ time: new Date('2026-12-24T08:00:00+07:00') });   // thứ Năm
    await p.goto(H + '/index.html'); await p.waitForFunction(() => window.ThuKyCommands && window.ThuKyDayCal);
    const G = (f, a) => p.evaluate(f, a), noi = t => G(x => ThuKyCommands.handleLocal(x), t), dap = () => G(() => [...document.querySelectorAll('#chat-messages > *')].pop().innerText), shot = n => process.env.SHOT && p.screenshot({ path: `${process.env.SHOT}/${n}.png` });
    const E = ten => G(t => { const e = events.find(x => x.title === t); return e ? { ...e } : null; }, ten);
    await G(() => { tasks = []; events = []; delegations = []; notes = []; settings.gcalPush = false; saveAllData(); ThuKyCommands.renderAll(); });

    // Lịch cả ngày
    await noi('đặt lịch họp chi nhánh 9 giờ ngày 27'); ok(await noi('Đi Hải Phòng từ 26 đến 28') === true, 'nói một câu là xong, không cần AI');
    let e = await E('Đi Hải Phòng'), d = await dap(); ok(e?.allDay && e.date === '2026-12-26' && e.to === '2026-12-28' && e.time === '', 'lịch ba ngày'); ok(/cả ngày từ thứ Bảy 26\/12 đến hết thứ Hai 28\/12/.test(d) && /1 lịch họp: Họp chi nhánh/.test(d), 'đọc lại ngày, kể lịch họp nằm trong mấy ngày đó');
    ok(await noi('đi Hải Phòng từ 26 đến 28') === false && await G(() => events.length) === 2, 'nói lại câu cũ: không ghi hai lần');
    await noi('mai tiếp đoàn kiểm tra cả ngày'); ok((await E('Tiếp đoàn kiểm tra'))?.date === '2026-12-25', 'cả ngày mai');
    ok(await noi('mai có lịch gì') === true && /Cả ngày:.*Tiếp đoàn kiểm tra/.test(await dap()), 'hỏi mai có gì: có lịch cả ngày'); ok(await noi('9 giờ sáng mai anh có bận không') === true && /không có lịch họp, nhưng cả ngày có Tiếp đoàn kiểm tra/.test(await dap()), 'hỏi bận: nhắc lịch cả ngày');
    await noi('9 giờ sáng chủ nhật anh có bận không'); ok(/Dạ có, 09:00.*Họp chi nhánh/.test(await dap()), 'hỏi bận mà có họp thì trả lời "có"');
    ok(await G(() => meetings().length) === 1 && await G(() => findScheduleConflicts().length) === 0 && await G(() => ThuKyPlanner.freeSlots(meetings(), '2026-12-26').length) > 0, 'không tính là họp, không báo trùng giờ');
    ok(await noi('đặt lịch hội thảo thẩm định cả ngày') === true && /Ngày nào ạ/.test(await dap()), 'thiếu ngày thì hỏi'); await noi('thứ hai'); ok((await E('Hội thảo thẩm định'))?.date === '2026-12-28', 'trả lời ngày là xong');
    await noi('đặt lịch khảo sát nhà xưởng ngày 30'); ok(/Mấy giờ ạ/.test(await dap()), 'chưa nói giờ thì hỏi giờ'); await noi('cả ngày'); e = await E('Khảo sát nhà xưởng'); ok(e?.allDay && e.date === '2026-12-30', 'trả lời "cả ngày"');

    // Dời, sửa, xóa, hoàn tác
    await noi('dời lịch đi Hải Phòng sang ngày 29'); e = await E('Đi Hải Phòng'); ok(e.date === '2026-12-29' && e.to === '2026-12-31', 'dời ngày đầu thì giữ đủ ba ngày'); await noi('hoàn tác'); e = await E('Đi Hải Phòng'); ok(e.date === '2026-12-26' && e.to === '2026-12-28', 'hoàn tác');
    await noi('dời lịch đi Hải Phòng sang từ 27 đến 28'); e = await E('Đi Hải Phòng'); ok(e.date === '2026-12-27' && e.to === '2026-12-28', 'đổi cả ngày đầu và ngày cuối');
    await G(() => switchWorkspaceTab('schedule')); const the = p.locator('#schedule-container [data-day]', { hasText: 'Đi Hải Phòng' }); ok(/Cả ngày/.test(await the.innerText()) && /Đến hết 28\/12/.test(await the.innerText()) && /Lịch của Sếp/.test(await the.innerText()), 'tab Lịch hiện đúng'); await shot('v78-lich');
    await the.getByText('Sửa').click(); ok(await p.locator('#sc-a').isChecked() && !await p.locator('#sc-t').isVisible() && await p.locator('#sc-e').inputValue() === '2026-12-28', 'ô sửa: tick Cả ngày, có ngày kết thúc, không có giờ'); await shot('v78-sua');
    await p.fill('#sc-e', '2026-12-30'); await p.getByText('Lưu', { exact: true }).click(); ok((await E('Đi Hải Phòng')).to === '2026-12-30', 'kéo dài thêm hai ngày');
    await p.locator('#schedule-container [data-day]', { hasText: 'Hội thảo' }).getByText('Sửa').click(); await p.uncheck('#sc-a'); await p.fill('#sc-t', '14:00'); await p.getByText('Lưu', { exact: true }).click(); e = await E('Hội thảo thẩm định'); ok(!e.allDay && e.time === '14:00' && await G(() => meetings().length) === 2, 'đổi sang lịch có giờ thì thành cuộc họp');
    await p.locator('#schedule-container [data-day]', { hasText: 'Khảo sát' }).getByLabel('Xóa lịch này').click(); ok(!await E('Khảo sát nhà xưởng'), 'xóa được'); await p.locator('button:visible', { hasText: 'Hoàn tác' }).last().click(); ok(!!await E('Khảo sát nhà xưởng'), 'xóa nhầm thì hoàn tác');

    // Ô nhập ở tab Lịch
    await p.fill('#event-title-input', 'Nghỉ phép'); await p.fill('#event-date-input', '2027-01-04'); await p.check('#event-allday-input'); ok(!await p.locator('#event-time-input').isVisible() && await p.locator('#event-to-input').isVisible(), 'tick Cả ngày: ẩn giờ, hiện ngày kết thúc'); await shot('v78-nhap');
    await p.fill('#event-to-input', '2027-01-03'); await p.getByText('Đặt lịch', { exact: true }).click(); ok(!await E('Nghỉ phép'), 'ngày cuối trước ngày đầu: không nhận'); await p.fill('#event-to-input', '2027-01-06'); await p.getByText('Đặt lịch', { exact: true }).click(); e = await E('Nghỉ phép'); ok(e?.allDay && e.to === '2027-01-06' && await p.locator('#event-time-input').isVisible(), 'nhập tay được, xong thì ô giờ trở lại');
    ok(/DTSTART;VALUE=DATE:20270104\r\nDTEND;VALUE=DATE:20270107/.test(await G(() => buildVEventBlock(events.find(x => x.title === 'Nghỉ phép')))), 'xuất .ics thành sự kiện cả ngày');

    // AI trả về
    const ai = (a, t) => G(([x, y]) => ThuKyCommands.apply(x, y, { chat: true, reply: 'Dạ em đặt rồi ạ.' }).badges.join('\n'), [a, t]);
    ok(/cả ngày: 11\/01.* đến 13\/01/.test(await ai([{ type: 'create_event', title: 'Tập huấn Hội An', date: '2027-01-11', endDate: '2027-01-13', allDay: true }], 'tuần thứ hai của tháng giêng dương lịch anh tập huấn Hội An ba hôm')) && (await E('Tập huấn Hội An')).to === '2027-01-13', 'AI đặt lịch nhiều ngày');
    await ai([{ type: 'create_event', title: 'Tiếp khách Nhật', date: '2027-01-15', time: '09:00', duration: 60 }], 'đặt giúp anh lịch tiếp khách Nhật cả ngày 15/1'); ok((await E('Tiếp khách Nhật')).allDay === true, 'AI tự điền 9 giờ mà Sếp nói cả ngày: theo lời Sếp');
    await ai([{ type: 'create_event', title: 'Họp vùng', date: '2027-01-18', time: '09:00', duration: 60, allDay: true }], 'họp vùng 9 giờ sáng 18/1'); ok((await E('Họp vùng')).time === '09:00' && !(await E('Họp vùng')).allDay, 'Sếp nói giờ thì vẫn là lịch có giờ');
    ok(await G(() => { const c = ThuKyCommands.buildContext('đi Hải Phòng'); return /E\d+ 2026-12-27 đến 2026-12-30 \(CẢ NGÀY\) Đi Hải Phòng/.test(c) && !/chỉ đọc\): .*Hải Phòng/.test(c); }), 'AI biết mục này và sửa được');

    // Lặp, cuối tháng, tuần sau, báo đã làm
    const T = ten => G(t => { const x = tasks.find(y => y.title === t && y.status !== 'done'); return x ? { ...x } : null; }, ten);
    await noi('Mỗi sáng thứ hai gửi báo cáo tuần'); let t = await T('Gửi báo cáo tuần'); ok(t?.repeat === 'weekly' && t.dueDate === '2026-12-28' && t.deadline === '09:00' && /lặp hằng tuần, lần đầu thứ Hai 28\/12 09:00/.test(await dap()), 'việc lặp hằng tuần');
    await noi('Mỗi thứ ba họp giao ban'); await noi('8 giờ'); ok(await G(() => events.filter(x => x.title === 'Họp giao ban' && x.time === '08:00').length) >= 5, 'lịch lặp: hỏi giờ rồi xếp sẵn các tuần sau');
    await noi('Cuối tháng nộp báo cáo'); ok((await T('Nộp báo cáo'))?.dueDate === '2026-12-31', 'cuối tháng'); await noi('Đẩy việc nộp báo cáo sang tuần sau'); ok(/2026-12-31/.test((await T('Nộp báo cáo')).dueDate), 'vốn đã ở tuần sau: không tự đẩy');
    await noi('mai nộp thuế'); await noi('Đẩy việc nộp thuế sang tuần sau'); ok((await T('Nộp thuế')).dueDate === '2027-01-01' && /01\/01/.test(await dap()), 'thứ Sáu tuần này sang thứ Sáu tuần sau');
    await G(() => { delegations = [{ id: 'd1', title: 'Làm báo cáo quý', assignee: 'Lan', dueDate: '2026-12-25', status: 'waiting', priority: 'medium', channel: 'Zalo', note: '', assignedDate: '2026-12-20' }, { id: 'd2', title: 'Kiểm tra hồ sơ', assignee: 'Lan', dueDate: '2026-12-25', status: 'waiting', priority: 'medium', channel: 'Zalo', note: '', assignedDate: '2026-12-20' }, { id: 'd3', title: 'Làm báo cáo quý', assignee: 'Hùng', dueDate: '2026-12-25', status: 'waiting', priority: 'medium', channel: 'Zalo', note: '', assignedDate: '2026-12-20' }]; saveAllData(); });
    const xong = () => G(() => delegations.filter(x => x.status === 'done').map(x => x.id).join()); ok(await noi('Lan đã nộp báo cáo') === true && await xong() === 'd1', 'đúng người, đúng việc'); ok(await noi('Lan đã gửi hồ sơ') === false && await xong() === 'd1', 'gửi hồ sơ không phải là đã kiểm tra: để AI hỏi');
    await noi('hoàn tác'); ok(await xong() === '', 'hoàn tác được');

    await p.reload(); await p.waitForFunction(() => window.ThuKyDayCal); ok((await E('Đi Hải Phòng'))?.to === '2026-12-30' && await G(() => /Đi Hải Phòng/.test(ThuKyDayCal.line('2026-12-29'))), 'mở lại app vẫn còn');
    ok(!errs.length, 'không lỗi trang ' + errs.join(' | ')); await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 900)); process.exit(1); });
