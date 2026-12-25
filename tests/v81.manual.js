// v8.1: xóa và dời lịch lặp, nút Đăng nhập khi mạng chặn, dọn lịch nhắc đôi. NODE_PATH=... node tests/v81.manual.js
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), H = 'http://localhost:8161'; let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
(async () => {
    await new Promise(r => srv.listen(8161, r)); const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = [], ra = [];
    const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' }); ctx.setDefaultTimeout(5000); ctx.setDefaultNavigationTimeout(30000);
    await ctx.addInitScript(() => localStorage.setItem('thuky_scout', '{"pause":true}')); await ctx.route(u => !u.href.startsWith(H), r => { ra.push(r.request().url()); return r.abort(); });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(H + '/index.html'); await p.waitForTimeout(500);
    const G = (f, a) => p.evaluate(f, a), sheet = () => p.innerText('#pl-sheet'), B = t => p.locator('#pl-sheet button', { hasText: t }).first(), chat = () => p.innerText('#chat-messages');
    const say = async t => { await G(x => handleChatSubmit(null, { text: x }), t); await p.waitForTimeout(150); }, pick = async t => { await p.locator('#chat-messages button', { hasText: t }).last().click(); await p.waitForTimeout(150); };
    const list = t => G(x => events.filter(e => e.title === x).sort((a, c) => a.date.localeCompare(c.date)).map(e => ({ id: e.id, date: e.date, time: e.time, rule: !!e.repeat })), t);

    ok(!ra.some(u => /firebase/.test(u)), 'trang thường không tải Firebase nữa'); await p.click('#auth-action-btn'); ok(/Kết nối Google vĩnh viễn|Đồng bộ/.test(await sheet()), 'nút Đăng nhập vẫn chạy khi mạng chặn máy chủ ngoài'); await G(() => ThuKyPlanner.closeSheet());

    // Lịch hằng tháng: buổi sau giữ quy tắc lặp
    const make = (id, title, rule, d) => G(([id, title, rule, d]) => { events.push({ id, title, date: getOffsetDateISO(d), time: '08:00', duration: 60, location: '', repeat: rule }); ThuKyPlanner.extendSeries(); sortEvents(); saveAllData(); renderSchedule(); }, [id, title, rule, d]);
    await make('w', 'Giao ban phòng', 'weekly', 1); let l = await list('Giao ban phòng'); ok(l.length === 5 && l.at(-1).rule, 'lịch hằng tuần có sẵn 5 buổi');
    await G(id => deleteEvent(id), l.at(-1).id); ok(/Chỉ xóa buổi này[\s\S]*Xóa cả các buổi sau/.test(await sheet()), 'xóa lịch lặp thì hỏi buổi này hay cả chuỗi'); await p.waitForTimeout(100); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '/v81-xoa.png' });
    const last = l.at(-1).date; await B('Chỉ xóa').click(); l = await list('Giao ban phòng'); ok(!l.some(e => e.date === last) && l.filter(e => e.rule).length === 1 && l.at(-1).date > last, 'xóa buổi cuối: chuỗi không đứt, buổi kế giữ quy tắc');
    await p.locator('#toast-container').getByText('Hoàn tác').last().click(); l = await list('Giao ban phòng'); ok(l.length === 5 && l.at(-1).date === last && l.at(-1).rule, 'hoàn tác trả lại đúng như cũ');
    await G(id => deleteEvent(id), l[1].id); await B('Xóa cả').click(); l = await list('Giao ban phòng'); ok(l.length === 1 && !l[0].rule && await G(() => ThuKyPlanner.extendSeries()) === 0, 'xóa cả các buổi sau: còn buổi đầu, không sinh lại');
    await G(() => { events.push({ id: 'le', title: 'Gặp khách', date: getOffsetDateISO(1), time: '10:00', duration: 60, location: '' }); saveAllData(); renderSchedule(); deleteEvent('le'); }); ok(!(await list('Gặp khách')).length && !await p.locator('#pl-sheet').count(), 'lịch thường xóa ngay như trước');

    // Bằng lời
    await make('g', 'Họp chi nhánh', 'weekly', 2); await say('xóa lịch họp chi nhánh'); ok(/buổi này hay cả các buổi sau/.test(await chat()) && (await list('Họp chi nhánh')).length === 5, 'nói "xóa lịch …" với lịch lặp: hỏi rõ'); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '/v81-noi.png' });
    await say('chỉ buổi này thôi'); ok((await list('Họp chi nhánh')).length === 4, 'trả lời "chỉ buổi này thôi"'); await say('xóa lịch họp chi nhánh'); await say('cả các buổi sau'); ok(!(await list('Họp chi nhánh')).length, 'trả lời "cả các buổi sau"');
    await say('hoàn tác'); ok((await list('Họp chi nhánh')).length === 4, 'hoàn tác lấy lại cả chuỗi'); await say('xóa lịch họp chi nhánh'); await pick('Xóa cả các buổi sau'); ok(!(await list('Họp chi nhánh')).length, 'bấm nút cũng được');

    // Dời một buổi đang giữ quy tắc
    await make('m', 'Họp khối', 'monthly', 20); l = await list('Họp khối'); const d0 = l.at(-1); ok(d0.rule, 'buổi duy nhất giữ quy tắc');
    await say('dời họp khối sang ngày mai'); l = await list('Họp khối'); const mai = await G(() => getOffsetDateISO(1)); ok(l.length === 2 && l[0].date === mai && !l[0].rule && l[1].rule && l[1].date.slice(8) === d0.date.slice(8), 'dời một buổi: tháng sau vẫn đúng ngày cũ ' + l.map(e => e.date).join(' '));
    // Máy kia đã sinh sẵn buổi kế nhưng thiếu quy tắc
    const n = await G(() => { events.length = 0; events.push({ id: 'x', title: 'Trực', date: getOffsetDateISO(1), time: '08:00', duration: 60, location: '', repeat: 'weekly', seriesId: 'x' }, { id: 'x_r', title: 'Trực', date: getOffsetDateISO(8), time: '08:00', duration: 60, location: '', seriesId: 'x' }); ThuKyPlanner.extendSeries(); const l = events.filter(e => e.title === 'Trực'); return [l.length, new Set(l.map(e => e.date)).size, l.filter(e => e.repeat).length]; }); ok(n.join() === '5,5,1', 'hai máy cùng sinh buổi kế: chuỗi vẫn chạy tiếp, không đôi ' + n);

    // Thẻ Hôm nay: hai lịch Thư Ký
    await G(() => { settings.gcalPush = true; ThuKySync.meta.calendarId = 'a'; ThuKySync.meta.twins = { id: 'a', l: [['b', 'tk1'], ['b', 'tk2']] }; ThuKyPlanner.renderCard(); document.getElementById('pl-today').open = true; }); ok(/hai lịch Thư Ký[\s\S]*2 mục trùng/.test(await p.innerText('#pl-today')), 'thẻ Hôm nay báo lịch nhắc đôi'); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '/v81-doi.png' });
    await p.locator('#pl-today .pl-row', { hasText: 'hai lịch Thư Ký' }).getByRole('button', { name: 'Để sau' }).click(); await p.waitForTimeout(250); ok(!/hai lịch Thư Ký/.test(await p.innerText('#pl-today')), 'bấm Để sau thì ẩn');
    // Chữ dài liền một mạch (link họp) trên iPhone; AI trả sai khuôn
    const tran = []; await G(() => { const u = 'https://zoom.us/j/' + 'a1b2'.repeat(40); addTaskItem({ title: u, category: 'Cá nhân' }); addEventItem({ title: 'Họp ' + u, location: u, date: getOffsetDateISO(1), time: '09:00' }); addNoteItem({ title: u, content: u, tags: 'nhãn'.repeat(20) }); addDelegationItem({ title: u, assignee: 'Lan', dueDate: getOffsetDateISO(1), note: u }); appendChatMessage('ai', u, ['✅ ' + u], true, null, { local: true }); });
    for (const t of ['tasks', 'schedule', 'notes', 'delegation', 'weekly', 'ai']) { await G(x => switchWorkspaceTab(x), t); await p.waitForTimeout(120); if (await G(() => document.documentElement.scrollWidth > innerWidth + 1)) tran.push(t); if (process.env.SHOT && t === 'schedule') await p.screenshot({ path: process.env.SHOT + '/v81-dai.png' }); }
    ok(!tran.length, 'đường link dài không làm trang tràn ngang ' + tran);
    const la = await G(() => { const r = ThuKyCommands.apply([{ type: 'create_task', title: { a: 1 } }, 'x', { type: 'create_task', title: 'Việc thật', dueDate: [], promisedTo: {} }], 'x', { chat: true }); return [r.badges.join(' '), tasks[0].title]; }); ok(!/object/.test(la.join()) && la[1] === 'Việc thật', 'AI trả sai khuôn: không ghi "[object Object]" ' + la[0]);
    ok(!errs.length, 'không lỗi trang ' + errs.join(' | ')); await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 900)); process.exit(1); });
