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
    await new Promise(r => srv.listen(8124, r));
    const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
    const sent = [], drive = { files: [], log: [] }; let reply = () => ({ reply: 'Dạ vâng ạ.' }), reject400 = false;
    async function open(seed) {
        const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' }); await ctx.addInitScript(() => localStorage.setItem('thuky_scout', '{"pause":true}'));
        await ctx.route(u => !u.href.startsWith('http://localhost:8124'), async rt => {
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
        await p.goto('http://localhost:8124/index.html'); await p.waitForTimeout(500); return p;
    }
    const say = async (p, t) => { await p.fill('#chat-input', t); await p.evaluate(() => handleChatSubmit()); await p.waitForTimeout(200); };
    const chat = p => p.innerText('#chat-messages'), ref = (body, re) => (JSON.stringify(body.systemInstruction).match(re) || [])[1];
    let p = await open(); const D = await p.evaluate(() => [0, 1, 2, 7].map(n => addDaysISO(todayISO, n)));
    const base = { subtasks: [], priority: 'medium', status: 'todo' };
    const many = Array.from({ length: 30 }, (_, i) => ({ ...base, id: 'x' + i, title: 'Việc lặt vặt ' + i, dueDate: D[2] }));
    const seed = JSON.stringify({
        tasks: [...many, { ...base, id: 't1', title: 'Gửi báo cáo quý', dueDate: '2026-01-05' }, { ...base, id: 't2', title: 'Mua hoa', dueDate: D[1] }],
        events: [{ id: 'e1', title: 'Họp với Hùng', date: D[1], time: '09:00', duration: 60, location: 'P1' }, { id: 'e2', title: 'Ăn trưa đối tác', date: D[2], time: '12:00', duration: 60, location: '' }],
        delegations: [{ id: 'd1', title: 'Nộp số liệu', assignee: 'Lan', dueDate: D[1], assignedDate: D[0], status: 'waiting', note: '', remindCount: 0, channel: 'Zalo' }],
        notes: [{ id: 'n1', title: 'Họp nhóm tháng trước', content: 'Lan nói cần thêm hai người cho dự án thư viện.', updatedAt: '' }], contacts: [], settings: {},
        chatHistory: [{ role: 'user', text: 'tin cũ', ts: 1 }, { role: 'ai', text: 'trả lời cũ', ts: 2 }]
    });
    await p.context().close(); p = await open(seed); const G = f => p.evaluate(f);

    console.log('— Ra lệnh —');
    reply = x => ({ reply: 'Dạ xong ạ.', actions: [{ type: 'update', ref: ref(x, /(E\d+) [\d-]+ [\d:]+ \(dài \d+ phút\) Họp với Hùng/), date: D[1], time: '3 giờ chiều' }, { type: 'complete', ref: ref(x, /(T\d+) \[[^\]]*\] Gửi báo cáo quý/) }, { type: 'create_delegation', title: 'Gửi hợp đồng', assignee: 'Minh', dueDate: D[2] }] });
    await say(p, 'Dời họp với Hùng sang 3 giờ chiều mai, xong việc gửi báo cáo quý rồi, giao Minh gửi hợp đồng');
    ok(await G(() => events.find(e => e.id === 'e1').time === '15:00' && tasks.find(t => t.id === 't1').status === 'done' && delegations.some(d => d.assignee === 'Minh')), 'một câu ba lệnh: dời, hoàn thành, giao việc');
    ok(/09:00 .* → 15:00/.test(await chat(p)), 'hiện rõ cũ → mới'); await p.screenshot({ path: '/tmp/v4_cmd.png' });
    ok(/quá hạn|Gửi báo cáo quý/i.test(JSON.stringify(sent[0].systemInstruction)), 'việc quá hạn lâu nằm cuối danh sách vẫn được AI thấy');
    await G(() => { addTaskItem({ title: 'Thêm sau' }); events.find(e => e.id === 'e1').location = 'P9'; });
    await p.click('#chat-messages >> text=↩ Hoàn tác'); await p.waitForTimeout(100);
    ok(await G(() => events.find(e => e.id === 'e1').time === '09:00' && events.find(e => e.id === 'e1').location === 'P9' && tasks.find(t => t.id === 't1').status === 'todo' && !delegations.some(d => d.assignee === 'Minh') && !contacts.some(c => c.name === 'Minh') && tasks.some(t => t.title === 'Thêm sau')), 'Hoàn tác cả câu, giữ những gì đổi sau đó');
    reply = x => ({ reply: 'Dạ xóa rồi.', actions: [{ type: 'delete', ref: ref(x, /(T\d+) \[[^\]]*\] Mua hoa/) }] });
    await say(p, 'xóa việc mua hoa'); ok(await G(() => tasks.some(t => t.id === 't2')) && !/Dạ xóa rồi/.test(await chat(p)), 'xóa thì hỏi trước, không nói đã làm');
    let n = sent.length; await say(p, 'đồng ý'); ok(await G(() => !tasks.some(t => t.id === 't2')) && sent.length === n, 'nói "đồng ý" thì xóa, không gọi AI');
    await say(p, 'hoàn tác'); ok(await G(() => tasks.some(t => t.id === 't2')), 'nói "hoàn tác" thì trả lại');
    await say(p, 'xóa việc mua hoa'); await say(p, 'thôi'); ok(await G(() => tasks.some(t => t.id === 't2')), 'nói "thôi" thì giữ nguyên');
    await G(() => addEventItem({ title: 'Họp với Hùng', date: addDaysISO(todayISO, 7), time: '10:00', location: '' }));
    await G(() => addTaskItem({ title: 'ngắt mạch' })); reply = () => ({ reply: 'Dạ.' }); await say(p, 'chuyện khác nhé em');
    reply = x => ({ reply: 'Dạ dời rồi.', actions: [{ type: 'update', ref: ref(x, /(E\d+) [\d-]+ [\d:]+ \(dài \d+ phút\) Họp với Hùng/), time: '16:00' }] });
    await say(p, 'dời họp với Hùng sang 4 giờ chiều'); ok(await G(() => events.every(e => e.time !== '16:00')) && /2 mục (?:giống nhau|khớp)/.test(await chat(p)), 'hai cuộc họp cùng tên: hỏi lại, không đoán'); await p.screenshot({ path: '/tmp/v4_choice.png' });
    await say(p, 'cái thứ hai'); ok(await G(() => events.filter(e => e.time === '16:00').length === 1 && events.find(e => e.id === 'e1').time === '09:00'), 'trả lời "cái thứ hai" thì đổi đúng mục');
    reply = () => ({ reply: 'Dạ dời rồi.', actions: [{ type: 'update', ref: 'E99', time: '08:00' }] }); await say(p, 'dời cuộc gặp anh Tám'); ok(/chưa rõ Sếp muốn nói mục nào/.test(await chat(p)), 'AI chỉ mã không có thật: không làm gì, nói thật');
    reply = x => ({ reply: 'x', actions: [{ type: 'update', ref: ref(x, /(E\d+) [\d-]+ [\d:]+ \(dài \d+ phút\) Ăn trưa/), time: 'xế xế' }] }); await say(p, 'dời ăn trưa đối tác sang xế xế'); ok(await G(() => events.find(e => e.id === 'e2').time === '12:00') && /chưa rõ giờ mới/.test(await chat(p)), 'giờ không hiểu được: giữ nguyên và hỏi');
    reply = () => ({ reply: 'Lan cần thêm hai người.' }); await say(p, 'Lan nói gì về dự án thư viện'); ok(/cần thêm hai người/.test(JSON.stringify(sent.at(-1).systemInstruction)), 'tìm lại được nội dung ghi chú cũ');
    n = sent.length; await say(p, 'mai tôi có gì'); ok(sent.length === n && /09:00 Họp với Hùng/.test(await chat(p)), '"mai tôi có gì" trả lời ngay trên máy');

    n = sent.length; await say(p, 'Orion ơi hôm nay tôi có gì'); ok(sent.length === n, 'gọi "Orion ơi" được hiểu'); await say(p, 'em tên là gì'); ok(/tên là Orion/.test(JSON.stringify(sent.at(-1).systemInstruction)), 'thư ký tên là Orion');
    console.log('— Trò chuyện —'); sent.length = 0;
    const st = s => p.waitForFunction(x => ThuKyVoice.state === x, s, { timeout: 9000 }).then(() => true, () => false);
    reply = () => ({ reply: 'Dạ hôm nay Sếp mệt à? Họp lúc 15:00, **nghỉ** chút đi ạ 😊' });
    await p.click('#btn-conv'); ok(await st('listening') && /em nghe đây/.test(await G(() => __spoken.splice(0).join(' '))), 'chạm một lần: Orion chào thành tiếng rồi nghe'); await p.waitForTimeout(50);
    await G(() => __say('hôm nay anh')); await p.waitForTimeout(1500); ok(sent.length === 0, 'ngập ngừng 1,5 giây chưa bị gửi'); await G(() => __say('hôm nay anh hơi mệt em ạ'));
    await p.screenshot({ path: '/tmp/v4_conv.png' }); await p.waitForFunction(() => __spoken.length > 0, null, { timeout: 9000 });
    const sp = await G(() => __spoken.join(' ')); ok(/15 giờ/.test(sp) && !/\*|😊/.test(sp), 'trả lời thành tiếng, đọc giờ tự nhiên: ' + sp);
    ok(/hơi mệt/.test(JSON.stringify(sent[0].contents)) && /TRÒ CHUYỆN BẰNG GIỌNG NÓI/.test(JSON.stringify(sent[0].systemInstruction)) && sent[0].generationConfig.thinkingConfig?.thinkingLevel === 'low', 'AI được dặn nói chuyện tự nhiên và trả lời nhanh');
    ok(await st('listening') && await G(() => __starts) === 2, 'nói xong tự nghe tiếp');
    await p.waitForTimeout(50); reject400 = true; reply = () => ({ reply: 'Vâng ạ.' }); await G(() => { __speakMs = 3000; __say('kể tiếp đi em'); }); ok(await st('speaking'), 'model không nhận chế độ nhanh thì tự lùi về cách thường'); reject400 = false;
    ok(/hơi mệt/.test(JSON.stringify(sent.at(-1).contents)), 'nhớ câu nói trước đó');
    await p.click('#conv-orb'); ok(await st('listening'), 'chạm để ngắt lời là nghe ngay'); await G(() => { __speakMs = 30; }); await p.waitForTimeout(50);
    n = sent.length; await G(() => __say('Công ty Vidu Xyz dư nợ 120 tỷ')); await p.waitForTimeout(3200); ok(sent.length === n && await p.isVisible('#conv-overlay >> text=Lưu thành việc Mật'), 'câu nhạy cảm khi trò chuyện vẫn bị giữ lại'); ok(await st('asking'), 'chờ Sếp chọn');
    await p.click('#conv-overlay >> text=Lưu thành việc Mật'); ok(await st('listening') && await G(() => tasks[0].isConfidential), 'chọn xong nói tiếp được');
    await p.waitForTimeout(50); reply = x => ({ reply: 'ok', actions: [{ type: 'delete', ref: ref(x, /(T\d+) \[[^\]]*\] Mua hoa/) }] }); await G(() => __say('xóa việc mua hoa')); await p.waitForTimeout(2600); ok(await st('listening'), 'hỏi xác nhận xong tự nghe câu trả lời'); await p.waitForTimeout(50); await G(() => __say('đồng ý')); await p.waitForTimeout(2600); ok(await G(() => !tasks.some(t => t.id === 't2')), 'xác nhận xóa bằng lời');
    await st('listening'); await p.waitForTimeout(50); await G(() => __say('thôi nhé em')); await p.waitForTimeout(2600); ok(!await G(() => ThuKyVoice.active), 'nói "thôi nhé em" thì kết thúc');
    await G(() => { __mode = 'dead'; }); await p.click('#btn-conv'); await p.waitForTimeout(8800); ok(await G(() => ThuKyVoice.state) === 'paused' && /chưa phản hồi/.test(await p.innerText('#conv-state')), 'mic iPhone bị điếc: nói lại một lần rồi báo rõ'); await G(() => { __mode = 'ok'; }); await p.click('#conv-orb'); ok(await st('listening'), 'chạm lại là chạy');
    await p.waitForTimeout(50); await G(() => { __mode = 'nostop'; __say('alo em'); }); ok(await st('speaking') || await st('listening'), 'mic quên báo dừng vẫn đi tiếp'); await G(() => { __mode = 'ok'; ThuKyVoice.end(); });
    await G(() => { __mode = 'denied'; }); await p.click('#btn-mic'); await p.waitForTimeout(100); ok(/Chưa dùng được micrô/.test(await p.innerText('#toast-container')), 'không có quyền mic thì chỉ cách bật'); await G(() => { __mode = 'ok'; });

    console.log('— Lưu trữ —');
    ok(await G(async () => (await ThuKyVault.collect()).chat.some(m => m.text === 'tin cũ')), 'lịch sử cũ được đưa vào kho');
    await G(() => { for (let i = 0; i < 60; i++) appendChatMessage(i % 2 ? 'ai' : 'user', 'tin số ' + i); }); await p.waitForTimeout(300);
    ok(await G(async () => chatHistory.length === 40 && (await ThuKyVault.collect()).chat.length > 80), 'màn hình 40 tin nhưng kho giữ đủ tất cả');
    await p.reload(); await p.waitForTimeout(700); await G(() => { document.getElementById('toast-container').innerHTML = ''; }); await p.click('#chat-older'); await p.waitForTimeout(200); ok(/tin số 5\b/.test(await chat(p)), 'xem được tin cũ hơn');
    await G(() => { Object.defineProperty(ThuKySync, 'driveToken', { value: 'tok', configurable: true }); addMemory('Anh thích cà phê đen', 'pref', 'user'); openSettingsModal(); document.getElementById('set-vault-pass').value = 'matkhau-dai'; document.getElementById('set-vault-pass2').value = 'matkhau-dai'; });
    await G(() => ThuKyVault.enable()); ok(drive.files.length === 1 && (JSON.parse(drive.files[0].body).format === 'thuky-encrypted' && !/Hùng|tin số|cà phê/.test(drive.files[0].body)), 'file trên Drive đã mã hóa: ' + drive.files[0]?.name); await p.evaluate(() => document.getElementById('set-vault-status').scrollIntoView({ block: 'center' })); await p.waitForTimeout(200); await p.screenshot({ path: '/tmp/v4_drive.png' });
    await G(() => ThuKyVault.backupNow({ quiet: true })); ok(drive.files.length === 1, 'cùng ngày thì cập nhật, không đẻ thêm file');
    const bad = await p.evaluate(t => ThuKyVault.decrypt(t, 'sai-mat-khau').then(() => 'mở được', e => e.message), drive.files[0].body); ok(/Sai mật khẩu/.test(bad), 'sai mật khẩu thì không mở được');
    const q = await open(); const r = await q.evaluate(async t => { const d = await ThuKyVault.decrypt(t, 'matkhau-dai'); await ThuKyVault.restore(d); return { ev: events.length, mem: memories.length, chat: (await ThuKyVault.collect()).chat.length, key: JSON.stringify(d).includes('SECRETKEY') }; }, drive.files[0].body);
    ok(r.ev >= 2 && r.mem === 1 && r.chat > 80, 'máy khác mở lại đủ việc, lịch, trí nhớ, lịch sử ' + JSON.stringify(r)); ok(!r.key, 'bản sao lưu không chứa API key');
    ok(!p.errs.length && !q.errs.length, 'không có lỗi JavaScript ' + p.errs.concat(q.errs).join('|'));
    await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 700)); process.exit(1); });
