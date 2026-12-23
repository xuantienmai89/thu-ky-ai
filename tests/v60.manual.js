// v6.0: ghi âm thành biên bản, đăng nhập lại Google khi trò chuyện, công tắc hỏi trước khi gửi AI. NODE_PATH=... node tests/v60.manual.js
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), H = 'http://localhost:8141'; let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
/** WAV 8 kHz, 8 bit, dài n giây */
const wav = n => { const d = n * 8000, b = Buffer.alloc(44 + d, 128); b.write('RIFF', 0); b.writeUInt32LE(36 + d, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(d, 40); return b; };
const LINES = [[5, 0, 'Chào chị Lan, hôm nay mình bàn ngân sách.'], [20, 1, 'Dạ em Lan đây anh.'], [790, 0, 'Mình chốt phương án hai, ngân sách 500 triệu nhé.'], [800, 1, 'Dạ em sẽ gửi báo giá trước thứ sáu.'], [812, 0, 'Anh hứa duyệt ngay trong ngày cho Lan.'], [900, 1, 'Còn chỗ ngồi thì chưa ai quyết.']];
const DOC = { decisions: [{ text: 'Chọn phương án hai, ngân sách 500 triệu', t: '13:10', q: 'mình chốt phương án hai ngân sách' }], points: [{ text: 'Ngân sách 900 triệu', t: '13:10', q: 'mình chốt phương án hai ngân sách' }], open: [{ text: 'Chỗ ngồi', t: '15:00', q: 'chỗ ngồi thì chưa ai quyết' }], speakers: [{ label: 'B', name: 'Lan' }],
    items: [{ kind: 'task', text: 'Gửi báo giá', who: 'B', date: '2026-12-25', t: '13:20', q: 'em sẽ gửi báo giá trước thứ sáu' }, { kind: 'task', text: 'Duyệt báo giá', who: 'A', to: 'B', date: '2026-12-25', t: '13:32', q: 'anh hứa duyệt ngay trong ngày' }] };
(async () => {
    await new Promise(r => srv.listen(8141, r)); const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = [];
    let log = [], got = 0, bad = {}, hideUrl = false;
    const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 390, height: 844 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
    await ctx.addInitScript(() => { localStorage.setItem('thuky_scout', '{"pause":true}'); localStorage.setItem('thuky_gemini_api_key', 'khoa-thu'); });
    await ctx.route(u => !u.href.startsWith(H), rt => {
        const q = rt.request(), url = q.url(), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': hideUrl ? '' : 'x-goog-upload-url' }, js = (o, x = {}) => rt.fulfill({ status: 200, headers: { ...h, ...x }, contentType: 'application/json', body: JSON.stringify(o) });
        if (!/generativelanguage/.test(url)) return rt.abort(); if (q.method() === 'OPTIONS') return rt.fulfill({ status: 204, headers: h });
        const file = { name: 'files/abc', uri: 'https://generativelanguage.googleapis.com/v1beta/files/abc', state: 'ACTIVE' };
        if (q.method() === 'DELETE') { log.push('xóa'); return js({}); }
        if (/uploadType=multipart/.test(url)) { log.push('gửi-1-lần'); return js({ file }); }
        if (/\/upload\/v1beta\/files$/.test(url)) { log.push('mở'); return js({}, { 'x-goog-upload-url': 'https://generativelanguage.googleapis.com/upload/v1beta/files?upload_id=1' }); }
        if (/upload_id/.test(url)) { got += (q.postDataBuffer() || '').length; const c = q.headers()['x-goog-upload-command']; log.push(`khúc@${q.headers()['x-goog-upload-offset']}`); return /finalize/.test(c) ? js({ file }) : js({}); }
        const m = url.match(/models\/([^:]+):/)[1], d = q.postDataJSON(), stt = m === 'gemini-transcribe-1', aud = d.contents[0].parts.find(x => x.fileData);
        const a = parseFloat(aud?.audioMetadata?.startOffset || 0), z = parseFloat(aud?.audioMetadata?.endOffset || 1e9), key = stt ? 'nghe' : aud ? 'nghe-dự-phòng' : 'viết'; log.push(aud ? `${key}@${a}` : key); if (stt) log.cfg = d.generationConfig.audioTranscriptionConfig; if (!aud) log.ask = d;
        const fault = bad[`${key}@${a}`] || bad[key]; if (fault) { if (fault.n && !--fault.n) { delete bad[`${key}@${a}`]; delete bad[key]; } return rt.fulfill({ status: fault.code, headers: h, contentType: 'application/json', body: JSON.stringify({ error: { message: 'thử' } }) }); }
        const inside = LINES.filter(l => l[0] >= a && l[0] < z);
        // Mỗi đoạn Google đánh số người nói lại từ đầu, mốc giờ tính từ đầu đoạn
        if (stt) { const seen = []; return js({ candidates: [{ content: { parts: inside.map(([t, s, x]) => { if (!seen.includes(s)) seen.push(s); return { text: x, audioTranscription: { text: x, speakerLabel: 'spk:' + seen.indexOf(s), words: x.split(' ').map((w, i) => ({ word: w, startOffset: (t - a + i * .4).toFixed(2) + 's', endOffset: (t - a + i * .4 + .3).toFixed(2) + 's' })) } }; }) } }] }); }
        const out = aud ? { turns: inside.map(([t, s, x]) => ({ t: `${Math.floor((t - a) / 60)}:${String((t - a) % 60).padStart(2, '0')}`, s: 'AB'[s], x })) } : DOC; return js({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] });
    });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept()); await p.clock.install({ time: new Date('2026-12-23T17:00:00+07:00') }); await p.goto(H + '/index.html');
    const G = (f, a) => p.evaluate(f, a), run = async (cond, max = 80) => { for (let i = 0; i < max; i++) { if (await G(cond)) return true; await p.clock.runFor(1000); await p.waitForTimeout(25); } return false; }, sheet = () => p.innerText('#pl-sheet');
    await G(() => { applyWorkspaceSnapshot({ settings: { userTitle: 'Sếp' }, events: [{ id: 'e1', title: 'Họp ngân sách', date: '2026-12-23', time: '15:00', duration: 60, location: '' }], contacts: [{ id: 'c1', name: 'Lan' }], tasks: [], delegations: [], notes: [] }); saveAllData(); }); await p.clock.runFor(1000);
    const pick = async (n, name = 'Ban ghi 1.wav') => { await G(() => ThuKyMeet.open()); const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'v60-')), f = path.join(dir, name), luc = new Date('2026-12-23T16:30:00+07:00'); fs.writeFileSync(f, wav(n)); fs.utimesSync(f, luc, luc); /* giờ lưu file theo ngày của bài thử, không theo ngày thật */ await p.setInputFiles('#mt-file', f); await p.waitForSelector('#mt-title'); };

    // Chọn file, đoán đúng cuộc họp, gửi theo khúc, đứt giữa chừng rồi làm tiếp
    await pick(1000); ok(await p.inputValue('#mt-title') === 'Họp ngân sách' && await p.inputValue('#mt-date') === '2026-12-23', 'tự đoán đúng cuộc họp chiều nay'); await p.screenshot({ path: '/tmp/v60a.png' });
    bad = { 'nghe@780': { code: 503, n: 99 } }; await p.click('text=Làm biên bản'); ok(await run(async () => (await ThuKyMeet.all())[0]?.done === 1 && /trục trặc/.test((await ThuKyMeet.all())[0].note)), 'đoạn hai trục trặc: giữ phần đã nghe, báo đang thử lại');
    ok(got === wav(1000).length && log.filter(x => /khúc/.test(x)).join() === 'khúc@0,khúc@4194304', 'gửi đủ từng byte theo khúc: ' + got);
    ok(log.cfg.diarization && log.cfg.wordTimestamp && log.cfg.languageCodes[0] === 'vi-VN' && log.cfg.customVocabulary.includes('Lan'), 'xin tách người nói, mốc từng chữ, kèm tên người quen');
    log = []; bad = {}; await p.reload(); ok(await run(async () => (await ThuKyMeet.all())[0]?.status === 'review'), 'tắt app mở lại: tự làm tiếp tới xong'); ok(!log.includes('mở') && !log.includes('nghe@0') && log.includes('nghe@780') && log.includes('xóa'), 'không gửi lại, không nghe lại; xong thì xóa file trên Google: ' + log);
    ok(/2026-12-25/.test(JSON.stringify(log.ask)) && /\[13:10\] A: Mình chốt/.test(JSON.stringify(log.ask)) && /\[15:00\] B: Còn chỗ/.test(JSON.stringify(log.ask)) && JSON.stringify(log.ask).split('Dạ em sẽ gửi').length === 2, 'nối đúng người qua hai đoạn, không lặp câu ở phần gối');
    ok(/Duyệt biên bản/.test(await p.innerText('#chat-messages')), 'xong thì báo trong trò chuyện, có nút duyệt'); await p.click('#chat-messages >> text=Duyệt biên bản'); await p.waitForSelector('#pl-sheet audio');
    let t = await sheet(); ok(/1 ý cần nghe lại/.test(t) && /số 900 chưa khớp/.test(t), 'con số AI viết sai bị đánh dấu'); await p.screenshot({ path: '/tmp/v60b.png' });
    await p.click('[aria-label="Nghe lại từ 13:10"]'); await p.waitForTimeout(400); const at = await G(() => document.querySelector('#pl-sheet audio').currentTime); ok(at >= 787 && at < 795, 'nghe lại đúng đoạn 13:10: ' + at);
    const who = () => p.$$eval('[aria-label="Ai làm? (Sếp hoặc tên)"]', l => l.map(x => x.value).join()); ok(await who() === 'Lan,Người A', 'nhận ra Lan, chưa rõ người A'); await p.click('text=Là Sếp'); ok(await who() === 'Lan,Sếp', 'chạm "Là Sếp" thì việc về đúng chủ');
    await G(() => ThuKyPlanner.closeSheet()); await p.waitForTimeout(100); await G(async () => ThuKyMeet.openRec((await ThuKyMeet.all())[0].id)); await p.waitForSelector('#pl-sheet audio'); ok(await who() === 'Lan,Sếp', 'đóng giữa chừng: phần đã sửa còn nguyên');
    await p.click('text=Lưu biên bản và 2 việc'); await p.waitForTimeout(200); await p.clock.runFor(1000);
    const s = await G(() => ({ n: notes[0], t: tasks[0], d: delegations[0] })); ok(s.n.meeting.eventId === 'e1' && /Kết luận\n- Chọn phương án hai/.test(s.n.content) && s.t.title === 'Duyệt báo giá' && s.t.promisedTo === 'Lan' && s.d.assignee === 'Lan' && s.d.dueDate === '2026-12-25' && s.d.sourceId === s.n.id && s.t.sourceId === s.n.id, 'lưu biên bản, việc giao, lời hứa, gắn với cuộc họp');
    await G(() => switchWorkspaceTab('notes')); ok(await p.locator('#notes-container >> text=Nghe lại').count() === 1, 'Sổ tay có nút nghe lại'); await G(() => ThuKyMeet.openRec(notes[0].recId)); await p.waitForSelector('#pl-sheet audio'); ok(!/Lưu biên bản/.test(await sheet()), 'mở lại bản đã lưu: không lưu trùng'); await p.click('text=Bản chép nguyên văn'); await p.waitForTimeout(100); ok(/Sếp: Chào chị Lan/.test(await sheet()), 'xem được bản chép kèm tên');

    // Dự phòng: trình duyệt giấu địa chỉ nhận, model chép lời không còn, ngoài lịch
    log = []; hideUrl = true; bad = { nghe: { code: 404 } }; await pick(1000, 'Tu do.wav'); await p.selectOption('#mt-ev', ''); await p.click('text=Làm biên bản'); ok(await run(async () => (await ThuKyMeet.all())[0]?.status === 'review'), 'model chép lời hỏng: vẫn ra biên bản'); ok(log.includes('gửi-1-lần') && log.includes('nghe-dự-phòng@0') && log.includes('nghe-dự-phòng@780'), 'đi đường dự phòng: ' + log); hideUrl = false;
    log = []; bad = { nghe: { code: 401 } }; await pick(30, 'Khoa.wav'); await p.click('text=Làm biên bản'); ok(await run(() => /Thử lại/.test(document.querySelector('#pl-sheet')?.innerText || '') || (document.querySelector('#pl-sheet [data-rec]')?.textContent || '').includes('⚠')), 'key sai: dừng và nói rõ'); ok(log.filter(x => /^nghe/.test(x)).length === 1, 'key sai: không gọi dồn'); bad = {};
    await G(() => ThuKyMeet.open()); await p.setInputFiles('#mt-file', { name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') }); ok(/m4a, mp3/.test(await p.innerText('#toast-container')), 'file lạ: từ chối, nói loại nhận được');
    await G(() => { ThuKyPlanner.closeSheet(); switchWorkspaceTab('ai'); }); await p.fill('#chat-input', 'làm biên bản từ file ghi âm'); await G(() => handleChatSubmit()); await p.clock.runFor(1500); ok(await p.locator('#mt-file').count() === 1, 'nói "làm biên bản từ file ghi âm" là mở'); await G(() => ThuKyPlanner.closeSheet());

    // Công tắc hỏi trước khi gửi AI
    const say = async x => { log = []; await p.fill('#chat-input', x); const d = G(() => handleChatSubmit()); for (let i = 0; i < 8; i++) { await p.clock.runFor(500); await p.waitForTimeout(20); } await d; };
    const S = 'Khách hàng Minh Long dư nợ 120 tỷ, soạn giúp anh vài ý'; await say(S); ok(!log.length && /chưa gửi câu này/.test(await p.innerText('#chat-messages')), 'mặc định vẫn hỏi trước');
    p.click('text=Gửi luôn, từ nay khỏi hỏi').catch(() => {}); for (let i = 0; i < 8; i++) { await p.clock.runFor(500); await p.waitForTimeout(20); } ok(log.includes('viết') && await G(() => settings.askBeforeAI) === false, 'chạm một lần: gửi và nhớ'); await say(S + ' nữa'); ok(log.includes('viết'), 'lần sau gửi thẳng');
    ok(await G(() => allowSendToAI('gì đó', { confidential: true })) === false, 'mục Mật vẫn không gửi');

    // Nhắc lịch: đang trò chuyện mà chưa lên được Google
    await G(() => { window.xin = 0; window.google = { accounts: { oauth2: { initTokenClient: () => ({ requestAccessToken: () => { window.xin++; } }), hasGrantedAllScopes: () => true } } }; localStorage.setItem('thuky_gcal_client_id', 'x'); });
    const cid = await G(() => { settings.gcalClientId = 'thu.apps.googleusercontent.com'; settings.gcalPush = true; const m = ThuKySync.meta; if (m) m.consented = true; ThuKyVoice.start(); addEventItem({ title: 'Gặp Hà', date: '2026-12-24', time: '09:00' }); return ThuKySync.pendingCount(); });
    ok(cid > 0 && await run(() => !!document.querySelector('#conv-login'), 10), 'trong lúc trò chuyện: báo rõ là chưa có nhắc'); if (await p.locator('#conv-login').count()) await p.screenshot({ path: '/tmp/v60c.png' });
    await p.click('#conv-orb'); await p.waitForTimeout(50); await p.clock.runFor(100); const x0 = await G(() => window.xin); await p.click('#conv-end'); ok(x0 === 0 && await G(() => window.xin) === 1, 'chạm nói thì không chen ngang, chạm kết thúc thì mở đăng nhập');
    ok(!errs.length, 'không lỗi trang ' + errs.join(' | ')); await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 900)); process.exit(1); });
