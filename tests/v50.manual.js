process.env.TZ = 'Asia/Ho_Chi_Minh';   // cùng múi giờ với trình duyệt giả
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'); let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { let f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
// Mic và loa giả: window.__say('...') = người dùng nói; __mode đổi cách mic hư
const FAKE = () => {
    const w = window; w.__spoken = []; w.__starts = 0; w.__mode = 'ok'; w.__gap = 0;
    class SR { start() { w.__starts++; w.__rec = this; if (w.__mode === 'dead') return; if (w.__mode === 'denied') return setTimeout(() => this.onerror?.({ error: 'not-allowed' }), 10); setTimeout(() => this.onstart?.(), 5); }
        stop() { if (w.__mode === 'nostop') return; setTimeout(() => this.onend?.(), 10); } abort() { this.gone = true; } }
    w.SpeechRecognition = w.webkitSpeechRecognition = SR;
    w.__say = t => { const r = [{ transcript: t }]; r.isFinal = true; w.__rec.onresult?.({ results: [r], resultIndex: 0 }); };
    const synth = { speak(u) { if (u.volume === 0) return; w.__spoken.push(u.text); u.onstart?.(); w.__u = setTimeout(() => u.onend?.(), w.__speakMs || 30); }, cancel() { clearTimeout(w.__u); }, getVoices: () => [{ lang: 'vi-VN', name: 'Linh' }] };
    Object.defineProperty(w, 'speechSynthesis', { value: synth }); w.SpeechSynthesisUtterance = function (t) { this.text = t; };
};
(async () => {
    await new Promise(r => srv.listen(8128, r));
    const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
    const sent = [], drive = { files: [], log: [] }; let reply = () => ({ reply: 'Dạ vâng ạ.' }), reject400 = false;
    async function open(seed) {
        const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' }); await ctx.addInitScript(() => localStorage.setItem('thuky_scout', '{"pause":true}'));
        await ctx.route(u => !u.href.startsWith('http://localhost:8128'), async rt => {
            const q = rt.request(), u = decodeURIComponent(q.url());
            if (u.includes('generativelanguage')) { const body = q.postDataJSON(); sent.push(body); if (reject400 && body.generationConfig?.thinkingConfig) return rt.fulfill({ status: 400, json: { error: { message: 'thinking unsupported' } } }); return rt.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify(reply(body)) }] }, finishReason: 'STOP' }] } }); }
            if (u.includes('/drive/v3')) {
                drive.log.push(q.method() + ' ' + u); const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
                if (q.method() === 'OPTIONS') return rt.fulfill({ status: 200, headers: cors });
                if (u.includes('/upload/')) { const raw = q.postData(), enc = raw.split('\r\n\r\n')[2].split('\r\n--')[0], meta = JSON.parse(raw.split('\r\n\r\n')[1].split('\r\n--')[0]); let f = drive.files.find(x => x.name === meta.name); if (!f) drive.files.push(f = { id: 'f' + drive.files.length, name: meta.name }); f.body = enc; return rt.fulfill({ headers: cors, json: { id: f.id, size: String(Buffer.byteLength(enc)) } }); }
                if (u.includes('alt=media')) return rt.fulfill({ headers: cors, body: drive.files[0].body });
                if (u.includes('vnd.google-apps.folder')) return rt.fulfill({ headers: cors, json: { files: [{ id: 'dir' }] } });
                return rt.fulfill({ headers: cors, json: { files: drive.files.map(({ id, name }) => ({ id, name })) } });
            }
            return rt.abort();
        });
        await ctx.addInitScript(FAKE);
        await ctx.addInitScript(s => { if (!sessionStorage.getItem('x')) { sessionStorage.setItem('x', 1); localStorage.setItem('thuky_gemini_api_key', 'SECRETKEY'); if (s) localStorage.setItem('thuky_workspace_v2', s); } }, seed);
        const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
        await p.goto('http://localhost:8128/index.html'); await p.waitForTimeout(500); return p;
    }
    const say = async (p, t) => { await p.fill('#chat-input', t); await p.evaluate(() => handleChatSubmit()); await p.waitForTimeout(200); };
    const chat = p => p.innerText('#chat-messages');
    const D = [0, 1, 2, 3, -1, -2, -8].reduce((o, n) => { const d = new Date(); d.setDate(d.getDate() + n); o[n] = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; return o; }, {});
    const task = (id, title, dueDate, x = {}) => ({ id, title, dueDate, status: 'todo', priority: 'medium', category: 'Cá nhân', deadline: '', rescheduleCount: 0, subtasks: [], createdAt: '', completedAt: '', ...x });
    const del = (id, title, assignee, dueDate, x = {}) => ({ id, title, assignee, dueDate, assignedDate: D[-8], status: 'waiting', priority: 'medium', channel: 'Zalo', note: '', remindCount: 0, ...x });
    const MIN = '**Kết luận:**\n- Chọn phương án hai\n- Lan gửi báo giá\n\n**Nội dung chính**\n- Bàn ngân sách';
    const seed = JSON.stringify({ tasks: [task('t1', 'Gửi bản thuyết trình', D[-1], { promisedTo: 'Lan' }), task('t2', 'Mua hoa', D[0]), task('t3', 'Đặt phòng', D[1], { sourceId: 'n1', status: 'done' })],
        events: [{ id: 'e1', title: 'Họp với Lan về báo giá', date: D[0], time: '23:58', duration: 60, location: 'Phòng 2' }],
        delegations: [del('d1', 'Gửi báo giá', 'Lan', D[-2], { sourceId: 'n1' }), del('d2', 'Nộp số liệu', 'Hùng', D[3])],
        notes: [{ id: 'n1', title: 'Họp với Lan về báo giá', content: MIN, tags: 'Biên bản', updatedAt: '', meeting: { title: 'Họp với Lan về báo giá', date: D[-1], eventId: 'old' } }, { id: 'n2', title: 'Họp kín', content: '**Kết luận**\n- Chuyện không được đọc ra', tags: 'Biên bản', isConfidential: true, updatedAt: '', meeting: { title: 'Họp kín', date: D[-2] } }],
        contacts: [{ id: 'c1', name: 'Lan', phone: '', role: '' }, { id: 'c2', name: 'Hùng', phone: '', role: '' }], settings: {}, chatHistory: [] });
    let p = await open(seed), n; const G = (f, a) => p.evaluate(f, a), last = () => G(() => chatHistory.at(-1).text), sheet = () => p.innerText('#pl-sheet');

    console.log('— Giao ban 1 phút —');
    await p.click('#btn-briefing'); let bt = await p.innerText('#briefing-content'); await p.waitForTimeout(150); await p.screenshot({ path: '/tmp/v50_brief.png' });
    ok(sent.length === 0 && /1 cuộc họp, gần nhất là 23:58/.test(bt) && /Đáng lo nhất: Sếp hứa với Lan Gửi bản thuyết trình, đã trễ 1 ngày/.test(bt), 'có ngay, không gọi AI, lời hứa trễ là điều đáng lo nhất'); 
    ok(bt.split(/\s+/).length < 120, 'ngắn: ' + bt.split(/\s+/).length + ' chữ'); await p.click('#briefing-content button:has-text("Chốt")'); ok(await G(() => settings.dayPlan.top.length) === 2 && !await p.isVisible('#briefing-modal'), 'chạm Chốt là có việc chính trong ngày');
    await G(() => { delete settings.dayPlan; }); await say(p, 'giao ban đi em'); ok(sent.length === 0 && /Đáng lo nhất/.test(await last()), 'nói "giao ban" cũng được, vẫn không gọi AI'); await say(p, 'đồng ý'); ok(await G(() => settings.dayPlan?.top.length) === 2 && /chốt/.test(await last()), 'trả lời "đồng ý" bằng lời là chốt');
    await G(() => { tasks.push({ ...tasks[1], id: 't9', title: 'Dọn kho', dueDate: '', rescheduleCount: 4 }); }); await say(p, 'giao ban'); ok(/Dọn kho đã dời 4 lần/.test(await last()), 'việc dời nhiều lần thì hỏi có nên bỏ'); await say(p, 'bỏ đi em'); ok(await G(() => !tasks.some(t => t.id === 't9')), 'nói "bỏ" là bỏ'); await p.click('#chat-messages >> text=↩ Hoàn tác'); ok(await G(() => tasks.some(t => t.id === 't9')), 'và hoàn tác được'); await G(() => { tasks = tasks.filter(t => t.id !== 't9'); });
    await say(p, 'giao ban'); n = sent.length; await say(p, 'giá vàng thế nào'); ok(sent.length === n + 1, 'nói sang chuyện khác thì không bị hiểu nhầm là câu trả lời');

    const m1 = await G(() => { tasks.push({ ...tasks[1], id: 's1', title: 'S', rescheduleCount: 5 }); const f = (q, l) => l.map(x => ThuKyOffice.askFor(q).options.findIndex(o => o.re.test(x))).join(''); const r = [f({ kind: 'stale', id: 's1' }, ['bo di em', 'doi di', 'doi sang tuan sau', 'tuan sau', 'giu nguyen nhe', 'tuan sau co lich gi', 'doi hop sang thu nam']), f({ kind: 'stuck', id: 'd1' }, ['nhan lai di', 'nhac them lan nua', 'de anh goi', 'anh goi thang', 'nhac anh mua hoa toi nay', 'goi cho me luc nam gio']), f({ kind: 'plan', ids: [] }, ['chot di em', 'de anh chon lai', 'chon nha hang cho toi nay'])]; tasks = tasks.filter(t => t.id !== 's1'); return r.join(' '); });
    ok(m1 === '01112-1-1 0011-1-1 01-1', 'câu trả lời ngắn được hiểu, câu lệnh khác không bị nhầm: ' + m1);

    console.log('— Lời Sếp đã hứa —');
    reply = () => ({ reply: 'Dạ em ghi rồi ạ.', actions: [{ type: 'create_task', title: 'Gửi hợp đồng mẫu', promisedTo: '@Minh', dueDate: D[2] }] }); await say(p, 'anh hứa gửi Minh hợp đồng mẫu ngày kia');
    ok(await G(() => tasks[0].promisedTo === 'Minh' && contacts.some(c => c.name === 'Minh')) && /Đã ghi lời hứa với Minh/.test(await chat(p)), 'nói lời hứa là được ghi, tự có hồ sơ người đó'); ok(/promisedTo/.test(JSON.stringify(sent.at(-1).generationConfig.responseSchema)) && /đã hứa với Lan/.test(JSON.stringify(sent.at(-1).systemInstruction)), 'AI được dặn cách ghi lời hứa');
    n = sent.length; reply = () => ({ reply: 'AI trả lời' }); await say(p, 'anh đang hứa gì với ai'); const l1 = await last(); await say(p, 'anh còn nợ Lan gì'); const l2 = await last(); ok(sent.length === n && /hứa 2 việc/.test(l1) && /Minh: Gửi hợp đồng mẫu/.test(l1) && /với Lan/.test(l2) && !/Minh/.test(l2), 'hỏi "anh hứa gì", "anh còn nợ Lan gì" trả lời ngay trên máy');
    await say(p, 'Lan còn nợ gì'); ok(/Lan còn 1 việc/.test(await last()) && sent.length === n, 'hỏi ngược "Lan còn nợ gì" vẫn đúng chiều'); await say(p, 'nợ xấu là gì'); ok(sent.length === n + 1, '"nợ xấu là gì" không bị hiểu nhầm');
    reply = b => ({ reply: 'ok', actions: [{ type: 'update', ref: (JSON.stringify(b.systemInstruction).match(/(T\d+) \[[^\]]*\] Gửi hợp đồng mẫu/) || [])[1], dueDate: D[3] }] }); await say(p, 'dời lời hứa với Minh thêm một ngày'); ok(await G(d => tasks.find(t => t.promisedTo === 'Minh').dueDate === d, D[3]), 'dời lời hứa bằng lời');
    await G(() => switchWorkspaceTab('tasks')); await p.selectOption('#task-filter-status', 'promised'); const list = await p.innerText('#tasks-container'); ok(/Hứa với Lan/.test(list) && /Hứa với Minh/.test(list) && !/Mua hoa/.test(list), 'lọc "Tôi đã hứa" trong danh sách việc'); await p.screenshot({ path: '/tmp/v50_promise.png' }); await p.selectOption('#task-filter-status', 'all');
    await G(() => openTaskEditor('t2')); await p.fill('#te-promised', 'Hùng'); await G(() => saveTaskEditor()); ok(await G(() => tasks.find(t => t.id === 't2').promisedTo) === 'Hùng', 'sửa bằng tay trong ô "Đã hứa với ai"'); await G(() => openTaskEditor('t2')); await p.fill('#te-promised', ''); await G(() => saveTaskEditor()); ok(await G(() => !('promisedTo' in tasks.find(t => t.id === 't2'))), 'bỏ trống thì gỡ'); await G(() => switchWorkspaceTab('ai'));

    console.log('— Kết luận họp gắn việc —');
    n = sent.length; await say(p, 'họp hôm qua chốt gì, xong tới đâu rồi'); let m = await last(); ok(sent.length === n && /Chọn phương án hai/.test(m) && /Sinh ra 2 việc, xong 1, trễ 1/.test(m) && /Lan: Gửi báo giá/.test(m) && !/Bàn ngân sách/.test(m), 'hỏi lại cuộc họp: trả lời ngay trên máy, đúng phần đã chốt');
    await say(p, 'họp kín chốt gì'); ok(await p.isVisible('#pl-sheet') && !/không được đọc ra/.test(await G(() => JSON.stringify(chatHistory))), 'biên bản Mật chỉ mở trên màn hình, không vào khung chat'); await G(() => ThuKyPlanner.closeSheet());
    await G(() => ThuKyOffice.minutesSheet('n1')); await p.screenshot({ path: '/tmp/v50_minutes.png' }); await p.click('#pl-sheet >> text=Xong >> nth=-1'); await p.waitForTimeout(150); ok(/Xong 2\/2 việc/.test(await sheet()) && await G(() => delegations.find(d => d.id === 'd1').status) === 'done', 'đánh dấu xong ngay trong biên bản, số đếm đổi theo'); await G(() => ThuKyPlanner.closeSheet());
    reply = () => ({ minutes: '**Kết luận**\n- Làm thử hai tuần', items: [{ type: 'task', title: 'Viết kế hoạch thử', promisedTo: 'Lan', date: D[1] }, { type: 'delegation', title: 'Chuẩn bị dữ liệu', assignee: 'Hùng', date: D[2] }] });
    await G(() => ThuKyPlanner.minutes({ id: 'e5', title: 'Họp thử nghiệm', date: todayISO, time: '09:00', duration: 60 })); await p.fill('#pl-sheet textarea', 'chốt làm thử hai tuần'); await p.click('#pl-sheet >> text=Viết biên bản'); await p.click('#pl-sheet >> text=Lưu biên bản và việc', { timeout: 9000 }); await p.waitForTimeout(200);
    const link = await G(() => { const n = notes.find(x => x.title === 'Họp thử nghiệm'); return { m: n.meeting, t: tasks.filter(t => t.sourceId === n.id).map(t => t.promisedTo), d: delegations.filter(d => d.sourceId === n.id).length }; }); ok(link.m.eventId === 'e5' && link.m.date === D[0] && link.t[0] === 'Lan' && link.d === 1, 'lưu biên bản: việc và lời hứa tự nối về cuộc họp');
    await say(p, 'họp thử nghiệm chốt gì'); ok(/Làm thử hai tuần/.test(await last()) && /Sinh ra 2 việc, xong 0/.test(await last()), 'hỏi lại cuộc vừa họp là có'); await G(() => switchWorkspaceTab('notes')); ok(/✓ 0\/2 việc/.test(await p.innerText('#notes-container')), 'sổ tay hiện số việc đã xong của từng cuộc họp'); await G(() => switchWorkspaceTab('ai'));
    n = sent.length; reply = () => ({ reply: 'AI trả lời' }); await say(p, 'họp Fed tuần này kết luận gì'); ok(sent.length === n + 1, 'chuyện họp bên ngoài vẫn để AI trả lời');

    console.log('— Chuẩn bị họp —');
    await G(() => { document.getElementById('pl-today').open = true; }); await p.click('#pl-today >> text=Chuẩn bị'); const pr = await sheet(); await p.screenshot({ path: '/tmp/v50_prep.png' }); ok(/Lần trước/.test(pr) && /Chọn phương án hai/.test(pr) && /Sếp đã hứa với họ/.test(pr) && /Gửi bản thuyết trình/.test(pr) && /CẦN CHỐT|Cần chốt/i.test(pr), 'phiếu có lần trước chốt gì, Sếp đã hứa gì, cần chốt gì'); await G(() => ThuKyPlanner.closeSheet());
    await G(() => ThuKyPlanner.evening()); ok(/Lời Sếp đã hứa/.test(await sheet()) && /hứa thêm gì với ai không/.test(await sheet()), 'khép ngày hỏi thêm lời vừa hứa'); await G(() => ThuKyPlanner.closeSheet());

    console.log('— Bằng giọng nói —');
    await G(() => { delete settings.dayPlan; __spoken.length = 0; }); const st = s => p.waitForFunction(x => ThuKyVoice.state === x, s, { timeout: 9000 }).then(() => true, () => false);
    await p.click('#btn-conv'); await st('listening'); await p.waitForTimeout(60); n = sent.length; await G(() => __say('giao ban')); await p.waitForFunction(() => __spoken.some(x => /Đáng lo nhất/.test(x)), null, { timeout: 9000 }).catch(() => {}); ok(sent.length === n && await G(() => /Đáng lo nhất/.test(__spoken.join(' '))), 'đọc giao ban thành tiếng'); await st('listening'); await p.waitForTimeout(60); await G(() => __say('đồng ý')); await p.waitForTimeout(2800); ok(await G(() => settings.dayPlan?.top.length > 0), 'nói "đồng ý" là chốt, rảnh tay');
    await st('listening'); await p.waitForTimeout(60); await G(() => __say('chuẩn bị họp')); await p.waitForTimeout(2900); ok(/Họp với Lan về báo giá/.test(await last()) && /Lần trước ngày/.test(await last()), 'nói "chuẩn bị họp" thì đọc phiếu'); await G(() => ThuKyVoice.end());

    console.log('— An toàn dữ liệu —');
    n = sent.length; await say(p, 'anh hứa gửi công ty Vidu Xyz hồ sơ vay vốn'); ok(sent.length === n, 'lời hứa có dữ liệu khách hàng vẫn bị giữ lại');
    const back = await G(async () => { const d = await ThuKyVault.collect(), a = JSON.stringify([d.workspace.tasks.filter(t => t.promisedTo).length, d.workspace.notes.filter(x => x.meeting).length]); applyWorkspaceSnapshot(JSON.parse(JSON.stringify(d.workspace))); return a === JSON.stringify([tasks.filter(t => t.promisedTo).length, notes.filter(x => x.meeting).length]) && a; }); ok(back && !/^\[0/.test(back), 'sao lưu rồi khôi phục giữ đủ lời hứa và biên bản ' + back);
    const old = await open(JSON.stringify({ tasks: [{ id: 'x', title: 'Việc cũ', status: 'todo', priority: 'medium', dueDate: '', category: 'Cá nhân' }], events: [], delegations: [], notes: [{ id: 'y', title: 'Ghi chú cũ', content: 'abc' }], contacts: [], settings: {}, chatHistory: [] })); await old.click('#btn-briefing'); ok(/Không có việc nào gấp/.test(await old.innerText('#briefing-content')) && await old.evaluate(() => tasks.length === 1 && notes.length === 1), 'dữ liệu bản cũ mở bình thường');
    ok(!p.errs.length && !old.errs.length, 'không có lỗi JavaScript ' + p.errs.concat(old.errs).join('|'));
    await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})();
