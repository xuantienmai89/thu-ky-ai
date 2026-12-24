const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'); let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { let f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
(async () => {
    await new Promise(r => srv.listen(8123, r));
    const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
    const sent = []; let reply = () => ({ reply: 'Dạ vâng ạ.' });
    async function open(seed) {
        const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' }); await ctx.addInitScript(() => localStorage.setItem('thuky_scout', '{"pause":true}'));
        await ctx.route(u => !u.href.startsWith('http://localhost:8123'), async rt => {
            const q = rt.request();
            if (q.url().includes('generativelanguage')) { const body = q.postDataJSON(); sent.push(JSON.stringify(body)); const o = reply(body); return rt.fulfill({ json: { candidates: [{ content: { parts: [{ text: typeof o === 'string' ? o : JSON.stringify(o) }] }, finishReason: 'STOP' }] } }); }
            return rt.abort();
        });
        await ctx.addInitScript(s => { if (!sessionStorage.getItem('x')) { sessionStorage.setItem('x', 1); localStorage.setItem('thuky_gemini_api_key', 'test'); if (s) localStorage.setItem('thuky_workspace_v2', s); } }, seed);
        const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
        await p.goto('http://localhost:8123/index.html'); await p.waitForTimeout(500); return p;
    }
    const say = async (p, t) => { await p.fill('#chat-input', t); await p.evaluate(() => handleChatSubmit()); await p.waitForTimeout(250); };
    const today = await (async () => { const p = await open(); const d = await p.evaluate(() => todayISO); await p.context().close(); return d; })();
    const seed = JSON.stringify({ tasks: [{ id: 't_aaaa1', title: 'Giải ngân đợt 2 Vidu Xyz', status: 'todo', priority: 'high', dueDate: today, subtasks: [] }, { id: 't_bbbb2', title: 'Mua quà sinh nhật', status: 'todo', priority: 'low', dueDate: '', subtasks: [] }],
        events: [{ id: 'e_cccc3', title: 'Họp hồ sơ tín dụng Vidu Xyz', date: today, time: '16:00', duration: 60, location: 'Trụ sở Vidu Xyz' }], delegations: [{ id: 'd_dddd4', title: 'Nộp tờ trình Vidu Xyz', assignee: 'Hùng', dueDate: today, status: 'waiting', remindCount: 0, note: '', assignedDate: today, channel: 'Zalo' }],
        notes: [{ id: 'n_1', title: 'Họp nhóm', content: 'Lan làm báo cáo, thứ sáu nộp', updatedAt: '' }, { id: 'n_2', title: 'Kín', content: 'nội dung kín', isConfidential: true, updatedAt: '' }], contacts: [], settings: {} });

    let p = await open(seed);
    // 1. câu thường: gửi được, nhưng ngữ cảnh đã che
    await say(p, 'Tóm tắt tình hình giúp tôi');
    ok(sent.length === 1 && !/Vidu Xyz|iải ngân đợt/i.test(sent[0]) && /Mục nhạy cảm #/.test(sent[0]), 'ngữ cảnh gửi AI không còn tên khách hàng');
    ok(/quà sinh nhật/.test(sent[0]), 'việc bình thường vẫn được gửi đủ');
    // 2. AI nhắc mã → máy trả đúng tên; lượt sau không gửi lại
    reply = b => ({ reply: 'Sếp có ' + JSON.stringify(b).match(/\[Mục nhạy cảm #\w+\]/)[0] + ' hôm nay.' });
    await say(p, 'Theo em thì nên xử lý cái nào trước?');   // "Việc gấp nhất là gì" từ v8.7 trả lời ngay trên máy
    ok(/Giải ngân đợt 2 Vidu Xyz hôm nay|Nộp tờ trình Vidu Xyz hôm nay|Họp hồ sơ tín dụng Vidu Xyz hôm nay/.test(await p.innerText('#chat-messages')), 'trên máy vẫn hiện đúng tên thật');
    reply = () => ({ reply: 'Dạ.' }); await say(p, 'Còn gì nữa không?');
    ok(!/Vidu Xyz/.test(sent.at(-1)), 'câu trả lời có tên thật không bị gửi lại ở lượt sau');
    // 3. câu nói nhạy cảm bị giữ lại
    let n = sent.length; await say(p, 'Công ty Vidu Xyz còn dư nợ 120 tỷ, nhắc tôi thứ sáu');
    ok(sent.length === n && /chưa gửi câu này/.test(await p.innerText('#chat-messages')), 'câu nói nhạy cảm bị giữ lại và hỏi trước');
    await p.screenshot({ path: '/tmp/ask.png' });
    await p.click('text=Lưu thành việc Mật'); await p.waitForTimeout(150);
    ok(sent.length === n && await p.evaluate(() => tasks[0].isConfidential && /120 tỷ/.test(tasks[0].title)), 'lưu thành việc Mật mà không qua AI');
    await say(p, 'Công ty Vidu Xyz còn dư nợ 120 tỷ'); await p.click('text=Vẫn gửi cho AI'); await p.waitForTimeout(250);
    ok(sent.length === n + 1, 'chọn Vẫn gửi thì mới gửi'); await say(p, 'cảm ơn em'); ok(!/120 tỷ/.test(sent.at(-1)), 'câu đó không bị gửi lại lần hai');
    await say(p, 'Gọi 0912 345 678 giao hoa'); ok(!/345 678/.test(sent.at(-1)) && /\[SỐ_1\]/.test(sent.at(-1)), 'số điện thoại được thay bằng mã');
    // 4. giờ
    reply = () => ({ reply: 'Dạ em đặt rồi.', actions: [{ type: 'create_event', title: 'Cà phê', date: '2026-12-30', time: '3 giờ chiều' }, { type: 'create_event', title: 'Mơ hồ', date: '2026-12-30', time: 'chiều' }] });
    await say(p, 'xếp giúp anh hai buổi cà phê'); ok(await p.evaluate(() => events.find(e => e.title === 'Cà phê')?.time === '15:00'), '"3 giờ chiều" thành 15:00');
    ok(await p.evaluate(() => !events.some(e => e.title === 'Mơ hồ')) && /chưa đặt lịch "Mơ hồ" vì chưa rõ giờ/.test(await p.innerText('#chat-messages')), 'không rõ giờ thì hỏi, không tự đặt');
    // 5. hoàn tác
    const u = await p.evaluate(() => { document.getElementById('toast-container').innerHTML = ''; deleteTask('t_bbbb2'); addTaskItem({ title: 'Việc mới thêm' }); [...document.querySelectorAll('.toast-action')].find(b => b.textContent === 'Hoàn tác').click(); return tasks.map(t => t.title); });
    ok(u.includes('Mua quà sinh nhật') && u.includes('Việc mới thêm'), 'hoàn tác xóa không làm mất việc thêm sau');
    // 6. biên bản
    n = sent.length; await p.evaluate(() => { switchWorkspaceTab('notes'); return processNoteWithAI('n_2'); }); ok(sent.length === n, 'ghi chú Mật không bao giờ gửi AI');
    reply = () => ({ formattedMinutes: 'BẢN AI', actionItems: [{ title: 'Lan nộp báo cáo', priority: 'high' }] });
    await p.evaluate(() => processNoteWithAI('n_1')); const nt = await p.evaluate(() => notes.find(x => x.id === 'n_1'));
    ok(nt.content === 'BẢN AI' && /Lan làm báo cáo/.test(nt.originalContent), 'biên bản AI giữ bản gốc'); await p.screenshot({ path: '/tmp/note.png' });
    await p.evaluate(() => restoreOriginalNote('n_1')); ok(await p.evaluate(() => /Lan làm báo cáo/.test(notes.find(x => x.id === 'n_1').content)), 'nút Bản gốc trả lại đúng');
    // 7. các chức năng AI khác
    for (const [name, f] of [['giao ban', () => generateMorningBriefing()], ['tổng kết tuần', () => runWeeklyReviewAI()], ['xếp lịch', () => aiOptimizeSchedule()]]) { n = sent.length; reply = () => ({ achievements: 'a', bottlenecks: 'b', delegationStatus: 'c', top3Priorities: [] }); await p.evaluate(f); await p.waitForTimeout(150); ok(sent.length > n && !/Vidu Xyz/.test(sent.at(-1)), name + ': chạy được và đã che tên'); }
    n = sent.length; const fu = await p.evaluate(() => { currentFollowupId = 'd_dddd4'; return generateFollowupDraft().then(() => document.getElementById('followup-draft-text').value); }); ok(sent.length === n && /Hùng/.test(fu), 'nhắc việc nhạy cảm: soạn trên máy');
    // 8. lưu ngay + bản sao + mở lại
    await p.evaluate(() => addTaskItem({ title: 'Lưu tức thì' })); ok(await p.evaluate(() => localStorage.getItem('thuky_workspace_v2').includes('Lưu tức thì')), 'dữ liệu được ghi ngay');
    ok(await p.evaluate(() => localStorage.getItem('thuky_backup_pre_v37')?.includes('Mua quà sinh nhật')), 'có bản sao trước v3.7'); await p.reload(); await p.waitForTimeout(400); ok(await p.evaluate(() => tasks.some(t => t.title === 'Lưu tức thì')), 'mở lại app còn đủ dữ liệu');
    await p.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('QuotaExceeded'); }; addTaskItem({ title: 'x' }); }); ok(await p.isVisible('#save-fail-banner'), 'bộ nhớ đầy thì báo đỏ'); await p.screenshot({ path: '/tmp/banner.png' });
    ok(!p.errs.length, 'không có lỗi JavaScript ' + p.errs.join('|')); await p.context().close();
    p = await open('{"tasks":[{"id":"t1","title":"dữ liệu cũ'); await p.evaluate(() => addTaskItem({ title: 'mới' }));
    ok(await p.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('thuky_quarantine_') && localStorage.getItem(k).includes('dữ liệu cũ'))), 'dữ liệu hỏng được cất riêng, không bị ghi đè');
    p = await open(); for (const t of ['ai', 'tasks', 'schedule', 'notes']) await p.evaluate(x => switchWorkspaceTab(x), t); await p.evaluate(() => openSettingsModal()); ok(!p.errs.length, 'máy mới tinh: mở các tab và Cài đặt không lỗi ' + p.errs.join('|'));
    await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})();
