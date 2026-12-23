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
    await new Promise(r => srv.listen(8125, r));
    const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
    const sent = [], drive = { files: [], log: [] }; let reply = () => ({ reply: 'Dạ vâng ạ.' }), reject400 = false;
    async function open(seed) {
        const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' }); await ctx.addInitScript(() => localStorage.setItem('thuky_scout', '{"pause":true}'));
        await ctx.route(u => !u.href.startsWith('http://localhost:8125'), async rt => {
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
        await p.goto('http://localhost:8125/index.html'); await p.waitForTimeout(500); return p;
    }
    const say = async (p, t) => { await p.fill('#chat-input', t); await p.evaluate(() => handleChatSubmit()); await p.waitForTimeout(200); };
    const chat = p => p.innerText('#chat-messages'), ref = (body, re) => (JSON.stringify(body.systemInstruction).match(re) || [])[1];
    let p = await open(); const D = await p.evaluate(() => [0, 1, 2, -1].map(n => addDaysISO(todayISO, n))); await p.context().close();
    const base = { subtasks: [], priority: 'medium', status: 'todo', deadline: '', category: 'Cá nhân' }, del = (id, title, who, due) => ({ id, title, assignee: who, dueDate: due, assignedDate: D[3], status: 'waiting', note: '', remindCount: 0, channel: 'Zalo', priority: 'medium' });
    const seed = JSON.stringify({ tasks: [{ ...base, id: 't1', title: 'Nộp hồ sơ học', dueDate: D[3] }, { ...base, id: 't2', title: 'Tiền nhà', dueDate: D[0], repeat: 'monthly' }, { ...base, id: 't3', title: 'Đọc sách', dueDate: '' }],
        events: [{ id: 'e1', title: 'Họp dự án thư viện', date: D[0], time: '08:00', duration: 200, location: '' }, { id: 'e2', title: 'Họp nhóm', date: D[0], time: '13:00', duration: 150, location: '' }],
        delegations: [del('d1', 'Nộp số liệu', 'Hùng', D[3]), del('d2', 'Gửi ảnh', 'Hùng', D[0]), del('d3', 'In tài liệu', 'Lan', D[2])], notes: [{ id: 'n1', title: 'Thư viện: việc còn mở', content: 'Thiếu người', updatedAt: '' }], contacts: [{ id: 'c1', name: 'Hùng', phone: '0912345678', role: '' }], settings: {}, chatHistory: [] });
    p = await open(seed); const G = f => p.evaluate(f), sheet = () => p.innerText('#pl-sheet');
    const talk = async t => { await p.waitForFunction(() => window.__rec && window.__rec.onresult, null, { timeout: 5000 }); await p.waitForTimeout(30); await p.evaluate(x => __say(x), t); };

    console.log('— Thẻ Hôm nay —');
    const card = await p.innerText('#pl-today'); ok(/2 họp · 1 đến hạn · 1 quá hạn · 1 đôn đốc|2 họp · 1 đến hạn/.test(card) && /Nên dời bớt/.test(card), 'có số liệu và cảnh báo quá tải'); await p.screenshot({ path: '/tmp/v41_card.png' });
    await p.click('#pl-today >> text=Dời mai'); await p.waitForTimeout(250); ok(await G(() => tasks.find(t => t.id === 't1').dueDate === addDaysISO(todayISO, 1)), 'dời ngay từ thẻ'); await p.click('#chat-messages >> text=↩ Hoàn tác'); ok(await G(() => tasks.find(t => t.id === 't1').dueDate < todayISO), 'và hoàn tác được');
    console.log('— Kế hoạch, khép ngày —');
    await G(() => ThuKyPlanner.morning()); const cb = p.locator('#pl-sheet input[type=checkbox]'); await cb.nth(0).check(); await cb.nth(1).check(); await p.screenshot({ path: '/tmp/v41_plan.png' }); await p.click('#pl-sheet >> text=Chốt kế hoạch'); await p.waitForTimeout(150); ok(await G(() => settings.dayPlan.top.length === 2), 'chọn việc chính trong ngày'); await G(() => ThuKyPlanner.closeSheet());
    await G(() => ThuKyPlanner.evening()); ok(/Còn dở 2 việc/.test(await sheet()), 'khép ngày liệt kê việc dở'); await p.click('#pl-sheet >> text=Dời hết sang mai'); ok(await G(() => tasks.filter(t => t.status !== 'done' && t.dueDate && t.dueDate <= todayISO).length === 0), 'dời hết sang mai');
    console.log('— Lặp lại —');
    const nx = await G(() => { setTaskStatus('t2', 'done'); return tasks.filter(t => t.title === 'Tiền nhà').map(t => t.status + t.dueDate); }); ok(nx.length === 2 && nx.some(x => x.startsWith('todo') && x.slice(4) > D[1]), 'xong việc hằng tháng thì tự có kỳ sau: ' + nx.join(' ')); ok(await G(() => { setTaskStatus('t2', 'todo'); return tasks.filter(t => t.title === 'Tiền nhà').length; }) === 1, 'mở lại thì gỡ kỳ vừa sinh');
    reply = () => ({ reply: 'Dạ xong.', actions: [{ type: 'create_event', title: 'Giao ban tuần', date: D[1], time: '8 giờ', repeat: 'weekly' }] }); await say(p, 'đặt giao ban tuần 8 giờ mỗi tuần từ mai'); ok(await G(() => events.filter(e => e.title === 'Giao ban tuần').length) === 5, 'lịch hằng tuần có sẵn 5 buổi tới');
    reply = x => ({ reply: 'Dạ.', actions: [{ type: 'update', ref: ref(x, /(E\d+) [\d-]+ 08:00 \(dài 60 phút\) Giao ban tuần/), repeat: 'none' }] }); await say(p, 'dừng lặp nhé'); ok(await G(() => events.filter(e => e.title === 'Giao ban tuần').length) === 1 && /đã dừng lặp, bỏ 4 buổi sau/.test(await chat(p)), 'nói dừng lặp thì bỏ các buổi sau');
    console.log('— Đôn đốc —'); const n = sent.length;
    await say(p, 'Hùng còn nợ anh những gì'); ok(sent.length === n && /Hùng còn 2 việc/.test(await chat(p)), 'hỏi ai còn nợ gì: trả lời ngay trên máy'); reply = () => ({ reply: 'x' }); await say(p, 'Lan nói nó làm gì'); ok(sent.length === n + 1, '"nó" không bị hiểu nhầm thành "nợ"');
    await G(() => { window.open = u => { window.__open = u; }; ThuKyPlanner.chase('Hùng'); }); await p.fill('#pl-you', 'anh Hùng'); await p.fill('#pl-me', 'em'); const msg = await p.inputValue('#pl-sheet textarea'); ok(/Chào anh Hùng, em hỏi thăm mấy việc sau:\n1\. Nộp số liệu/.test(msg), 'tin Zalo gộp việc, đúng xưng hô'); await p.screenshot({ path: '/tmp/v41_chase.png' });
    ok(await G(() => delegations.find(d => d.id === 'd1').remindCount) === 0, 'chưa gửi thì chưa tính là đã nhắc'); await p.click('#pl-sheet >> text=Sao chép và mở Zalo'); await p.waitForTimeout(150); ok(/zalo\.me\/0912345678/.test(await G(() => __open)), 'mở đúng người trên Zalo'); await p.click('#pl-sheet >> text=Đã gửi rồi'); ok(await G(() => delegations.find(d => d.id === 'd1').remindCount === 1 && contacts[0].callAs === 'anh Hùng'), 'bấm Đã gửi mới tính, và nhớ cách xưng hô');
    console.log('— Xả việc —');
    reply = b => { const t = JSON.stringify(b.contents); return { items: /à không/.test(t) ? [{ type: 'task', title: 'Mua sữa', date: D[2] }, { type: 'event', title: 'Khám răng', date: D[1] }] : [{ type: 'task', title: 'Mua sữa', date: D[1] }, { type: 'event', title: 'Khám răng', date: D[1] }] }; };
    await p.click('text=🎙 Xả việc >> nth=0'); await talk('mai mua sữa rồi đi khám răng'); await p.waitForFunction(() => /Mua sữa/.test(document.querySelector('.pl-list').innerText), null, { timeout: 5000 }); ok(true, 'nói tới đâu hiện tới đó'); await talk('à không mua sữa ngày kia'); await p.waitForTimeout(2300); ok(await p.inputValue('.pl-list input[type=date] >> nth=0') === D[2], 'sửa bằng lời');
    const k = sent.length; await talk('Công ty Vidu Xyz dư nợ 50 tỷ'); await p.waitForTimeout(2300); ok(sent.length === k && /🔒/.test(await sheet()), 'câu nhạy cảm thành việc Mật, không gửi AI'); await p.screenshot({ path: '/tmp/v41_ramble.png' });
    await talk('xong rồi em'); await p.waitForTimeout(2200); await p.click('#pl-sheet >> text=Lưu 3 mục'); await p.waitForTimeout(300); ok(await p.isVisible('#pl-sheet') && await G(() => !tasks.some(t => t.title === 'Mua sữa')), 'lịch thiếu giờ thì chưa lưu, nhắc điền'); await p.fill('.pl-list input[type=time]', '15:00'); await p.click('#pl-sheet >> text=Lưu 3 mục'); await p.waitForTimeout(400); ok(await G(() => tasks.some(t => t.title === 'Mua sữa') && events.some(e => e.title === 'Khám răng' && e.time === '15:00') && tasks.some(t => t.isConfidential)), 'lưu đủ 3 mục');
    console.log('— Biên bản —');
    await p.click('text=📝 Đọc biên bản >> nth=0'); await talk('thống nhất thêm hai người'); await p.waitForTimeout(4500); await talk('Hùng gửi danh sách'); await p.waitForTimeout(4500); ok(/Thống nhất thêm hai người\nHùng gửi danh sách/.test(await p.inputValue('#pl-sheet textarea')), 'lời đọc được nối, giữ nguyên văn');
    await G(() => ThuKyPlanner.closeSheet()); await G(() => ThuKyPlanner.minutes()); ok(/thêm hai người/.test(await p.inputValue('#pl-sheet textarea')), 'lỡ đóng vẫn còn bản nháp');
    reply = () => ({ minutes: 'Kết luận: thêm hai người', items: [{ type: 'delegation', title: 'Gửi danh sách', assignee: 'Hùng', date: D[2] }] }); await p.click('#pl-sheet >> text=Viết biên bản'); await p.waitForSelector('text=Lưu biên bản và việc', { timeout: 6000 }); await p.screenshot({ path: '/tmp/v41_min.png' }); await p.click('text=Lưu biên bản và việc'); await p.waitForTimeout(200); ok(await G(() => /Hùng gửi danh sách/.test(notes[0].originalContent) && /Kết luận/.test(notes[0].content) && delegations[0].title === 'Gửi danh sách'), 'lưu biên bản, bản gốc và giao việc cho Hùng');
    ok(/^☀️ Giao ban: /.test(await p.evaluate(d => ThuKyPlanner.digest(d), D[1])) && !/Hùng|sữa/.test(await p.evaluate(d => ThuKyPlanner.digest(d), D[1])), 'nhắc 7h45 chỉ có số lượng: ' + await p.evaluate(d => ThuKyPlanner.digest(d), D[1]));
    ok(!p.errs.length, 'không có lỗi JavaScript ' + p.errs.join('|'));
    await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 700)); process.exit(1); });
