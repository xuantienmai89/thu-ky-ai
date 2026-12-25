// v8.3: rà soát chuyên sâu, chống mất chữ và sai ngày giờ. NODE_PATH=... node tests/v83.manual.js
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), H = 'http://localhost:8163'; let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
(async () => {
    await new Promise(r => srv.listen(8163, r)); const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = [];
    const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 1280, height: 860 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' }); ctx.setDefaultTimeout(5000); ctx.setDefaultNavigationTimeout(30000);
    await ctx.addInitScript(() => { localStorage.setItem('thuky_scout', '{"pause":true}'); localStorage.setItem('thuky_gemini_api_key', 'khoa-thu'); }); await ctx.route(u => !u.href.startsWith(H), r => r.abort());
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(H + '/index.html'); await p.waitForTimeout(500);
    const G = (f, a) => p.evaluate(f, a), toast = () => p.innerText('#toast-container'), clear = () => G(() => document.getElementById('toast-container').replaceChildren()), B = t => p.locator('#pl-sheet button', { hasText: t }).first(), shot = n => process.env.SHOT && p.screenshot({ path: `${process.env.SHOT}/v83-${n}.png` });
    // AI giả: mỗi lần gọi trả __ai (đối tượng hoặc hàm)
    await G(() => { window.__goi = []; callGeminiAPI = async q => { __goi.push(q); const x = typeof __ai === 'function' ? await __ai(q) : __ai; return { candidates: [{ content: { parts: [{ text: typeof x === 'string' ? x : JSON.stringify(x) }] } }] }; }; });

    // --- Mục bị xóa trong lúc đang sửa ---
    await G(() => { switchWorkspaceTab('notes'); notes.unshift({ id: 'g1', title: 'Cũ', content: 'a' }); renderNotes(); openNoteEditorById('g1'); notes = notes.filter(n => n.id !== 'g1'); }); await p.fill('#note-content-input', 'Lời mới gõ rất dài'); await G(() => saveNote());
    ok(await G(() => notes.some(n => n.content === 'Lời mới gõ rất dài')) && /ghi chú mới/.test(await toast()), 'ghi chú bị xóa lúc đang sửa: lưu thành ghi chú mới'); await clear();
    await G(() => { addTaskItem({ title: 'Việc cũ' }); openTaskEditor(tasks[0].id); tasks.shift(); document.getElementById('te-title').value = 'Việc đang sửa'; saveTaskEditor(); });
    ok(await G(() => tasks[0]?.title === 'Việc đang sửa' && !!tasks[0].id && tasks.filter(t => t.title === 'Việc đang sửa').length === 1), 'việc bị xóa lúc đang sửa: lưu thành việc mới');

    // --- Hồ sơ người ---
    const contact = (id, v) => G(([i, x]) => { toggleContactForm(true, contacts.find(c => c.id === i) || null); for (const [k, y] of Object.entries(x)) document.getElementById(`contact-${k}-input`).value = y; handleSaveContact({ preventDefault() { } }); }, [id, v]);
    await G(() => { contacts = []; delegations = []; tasks = []; addDelegationItem({ title: 'Làm báo cáo', assignee: 'Lan' }); addTaskItem({ title: 'Gửi số liệu', promisedTo: 'lan' }); }); await clear();
    await contact(await G(() => contacts[0].id), { name: 'Lan KHDN' });
    ok(await G(() => delegations[0].assignee === 'Lan KHDN' && tasks[0].promisedTo === 'Lan KHDN' && contacts.length === 1), 'đổi tên hồ sơ: việc đã giao và lời hứa đổi theo'); ok(/2 việc/.test(await toast()), 'báo số việc đổi theo'); await clear();
    await contact('', { name: 'lan khdn', phone: '0912' }); ok(await G(() => contacts.length === 1 && contacts[0].phone === '0912' && contacts[0].name === 'Lan KHDN'), 'thêm người đã có: ghi vào hồ sơ cũ, không đẻ hồ sơ trùng');
    await contact('', { name: 'Hùng' }); await clear(); await contact(await G(() => contacts.find(c => c.name === 'Hùng').id), { name: 'Lan KHDN' }); ok(await G(() => contacts.some(c => c.name === 'Hùng')) && /tên khác/.test(await toast()), 'đổi trùng tên người khác: nhắc, không gộp nhầm'); await G(() => toggleContactForm(false)); await clear();

    // --- Tin nhắc tiến độ: mở việc khác khi đang soạn ---
    await G(() => { delegations = []; addDelegationItem({ title: 'Việc A', assignee: 'An' }); addDelegationItem({ title: 'Việc B', assignee: 'Bình' }); window.__cho = []; __ai = q => new Promise(r => __cho.push(() => r(/Việc A/.test(q.contents[0].parts[0].text) ? 'Tin cho An' : 'Tin cho Bình'))); });
    await G(() => { const id = t => delegations.find(d => d.title === t).id; openFollowupModal(id('Việc A')); closeModal('followup-modal'); openFollowupModal(id('Việc B')); }); await p.waitForTimeout(50); await G(() => __cho[1]()); await p.waitForTimeout(50); await G(() => __cho[0]()); await p.waitForTimeout(50);
    ok(await p.inputValue('#followup-draft-text') === 'Tin cho Bình', 'tin soạn cho người trước không đè lên người sau'); ok(/Soạn lại AI/.test(await p.innerText('#btn-gen-followup')) && await p.isEnabled('#btn-gen-followup'), 'nút soạn lại trở về bình thường');
    await G(() => { __cho = []; generateFollowupDraft(); }); await p.fill('#followup-draft-text', 'Sếp tự gõ'); await G(() => __cho[0]()); await p.waitForTimeout(50); ok(await p.inputValue('#followup-draft-text') === 'Sếp tự gõ', 'Sếp đã tự gõ thì AI không đè lên'); await G(() => closeModal('followup-modal'));

    // --- Con trỏ ---
    await G(() => { __ai = { reply: 'Dạ.', actions: [] }; switchWorkspaceTab('tasks'); document.getElementById('task-title-input').focus(); return handleChatSubmit(null, { text: 'kể chuyện vui đi em', quiet: true, replay: true }); }); await p.waitForTimeout(80);
    ok(await G(() => document.activeElement.id) === 'task-title-input', 'làm ngầm không giật con trỏ khỏi ô đang gõ');

    // --- Quét ảnh, Nạp nhanh ---
    const D = await G(() => [getOffsetDateISO(0), getOffsetDateISO(3)]);
    await G(([, d]) => { events = []; tasks = []; delegations = []; __ai = { events: [{ title: 'Họp A', date: d, time: '3 giờ chiều' }, { title: 'Họp B' }, null], tasks: [{ title: 'Nộp hồ sơ', deadline: d }, 'rác'], delegations: null, notes: [{ content: 'chỉ có nội dung' }] }; openQuickCaptureModal(); document.getElementById('qc-input').value = 'nội dung thử'; return runSmartCapture(); }, D);
    ok(/Thứ/.test(await G(() => __goi.at(-1).contents[0].parts[0].text)), 'gửi AI cả thứ trong tuần, không chỉ ngày hôm nay'); await shot('nap-nhanh');
    await clear(); await G(() => commitExtractedItems('qc')); ok(await G(() => !events.length && !tasks.length) && /Họp B/.test(await toast()), 'lịch thiếu ngày giờ: hỏi lại, không tự đặt 9 giờ hôm nay'); ok(await G(() => [...document.querySelectorAll('#qc-extracted-list input[type=time]')].map(x => getComputedStyle(x).borderColor === 'rgb(245, 158, 11)').join()) === 'false,true', 'ô thiếu có viền vàng');
    const dt = p.locator('#qc-extracted-list label', { hasText: 'Họp B' }); await dt.locator('input[type=date]').fill(D[1]); await dt.locator('input[type=time]').fill('08:30'); ok(await dt.locator('input[type=checkbox]').isChecked(), 'điền ngày giờ không làm mất dấu chọn'); await G(() => commitExtractedItems('qc'));
    const got = await G(() => ({ e: events.map(e => `${e.title}|${e.date}|${e.time}`).sort(), t: tasks.map(t => `${t.title}|${t.dueDate}|${t.deadline}`), n: notes.some(n => n.content === 'chỉ có nội dung') }));
    ok(got.e.join() === `Họp A|${D[1]}|15:00,Họp B|${D[1]}|08:30` && got.t.join() === `Nộp hồ sơ|${D[1]}|` && got.n, 'lưu đúng ngày giờ; hạn việc thành ngày hạn thật; mục hỏng bị bỏ ' + JSON.stringify(got));
    await G(() => { window.__cho = []; __ai = () => new Promise(r => __cho.push(() => r({ tasks: [{ title: 'Từ ảnh cũ' }] }))); visionImageData = { base64: 'x', mimeType: 'image/png' }; analyzeVisionImage(); visionImageData = { base64: 'y', mimeType: 'image/png' }; __cho[0](); }); await p.waitForTimeout(60); ok(!await G(() => extractedDraftStore.vision?.length), 'đã đổi ảnh khác: bỏ kết quả của ảnh cũ');

    // --- Tổng kết tuần ---
    await G(() => { weeklyReviews = []; __ai = '{"x":1}'; return runWeeklyReviewAI(); }); ok(await G(() => !weeklyReviews.length), 'AI trả rỗng: không lưu báo cáo rỗng'); await clear();
    await G(() => { tasks = []; __ai = { achievements: 'Xong 3 việc', bottlenecks: null, delegationStatus: ['a', 'b'], top3Priorities: '1. Gọi khách\n2. Duyệt hồ sơ' }; return runWeeklyReviewAI(); });
    ok(await G(() => weeklyReviews.length === 1 && !/undefined|null/.test(buildWeeklyMarkdown(weeklyReviews[0])) && weeklyReviews[0].top3Priorities.join() === 'Gọi khách,Duyệt hồ sơ'), 'AI trả sai kiểu: vẫn ra báo cáo đọc được'); await clear();
    await G(() => { createTop3PrioritiesTasks(); createTop3PrioritiesTasks(); }); ok(await G(() => tasks.length === 2) && /Đã tạo 2 việc/.test(await toast()), 'tạo việc ưu tiên: đúng số, bấm hai lần không trùng');
    await G(() => { tasks = []; currentWeeklyReport.end = getWeekRange('last_week').end; createTop3PrioritiesTasks(); }); ok(await G(() => { const w = getWeekRange('this_week'), d = tasks[0].dueDate; return d >= todayISO && d <= w.end; }), 'báo cáo tuần trước: hạn rơi vào tuần này');

    // --- Đổi key ---
    await G(() => { coolUntil.set('m', Date.now() + 9e5); localStorage.setItem('thuky_search_skip_v2', '{"m":9e15}'); openSettingsModal(); }); await G(() => saveSettingsModal()); ok(await G(() => coolUntil.size === 1), 'giữ nguyên key: vẫn nhớ AI đang nghỉ');
    await G(() => { openSettingsModal(); document.getElementById('set-api-key').value = 'khoa-moi'; return saveSettingsModal(); }); ok(await G(() => !coolUntil.size && !localStorage.getItem('thuky_search_skip_v2')), 'đổi key: AI được thử lại ngay');

    // --- Biên bản đọc bằng giọng ---
    await G(() => { notes = []; delete settings.minutesDraft; ThuKyPlanner.minutes(); }); await p.fill('#pl-sheet textarea', 'Chốt phương án một'); await G(() => { const x = [...document.querySelectorAll('#pl-sheet button')].find(y => /nguyên văn/.test(y.textContent)); x.click(); x.click(); }); await p.waitForTimeout(2100);
    ok(await G(() => notes.length) === 1, 'bấm Lưu nguyên văn hai lần: một biên bản'); ok(await G(() => !settings.minutesDraft), 'đã lưu thì không còn bản nháp để mở lại');
    await G(() => { __ai = { minutes: 'Bản đẹp', items: 'rác' }; ThuKyPlanner.minutes(); }); await p.fill('#pl-sheet textarea', 'Lời đọc quý'); await B('Viết biên bản').click(); await p.waitForTimeout(2100); ok(/Xem lại biên bản/.test(await p.innerText('#pl-sheet')), 'AI trả danh sách việc hỏng: vẫn xem được biên bản');
    await p.click('#pl-sheet .x'); ok(await G(() => settings.minutesDraft?.text) === 'Lời đọc quý', 'đóng khung xem lại: lời đọc vẫn còn trong bản nháp');
    await G(() => ThuKyPlanner.minutes()); await B('Viết biên bản').click(); await p.waitForTimeout(2100); await B('Lưu biên bản và việc').click(); ok(await G(() => notes.length === 2 && notes[0].content === 'Bản đẹp' && !settings.minutesDraft), 'lưu xong thì bỏ bản nháp'); await clear();

    // --- Xả việc ---
    await G(() => { tasks = []; ThuKyPlanner.ramble([{ type: 'task', title: 'Mua quà' }]); }); await p.click('#pl-sheet .x'); ok(/1 mục chưa lưu/.test(await toast()), 'đóng khung khi chưa lưu: báo'); await p.locator('#toast-container').getByText('Mở lại').click(); ok(await B('Lưu 1 mục').count() === 1, 'mở lại còn đủ'); await clear();
    await G(() => { const x = [...document.querySelectorAll('#pl-sheet button')].find(y => /Lưu 1 mục/.test(y.textContent)); x.click(); x.click(); }); await p.waitForTimeout(150); ok(await G(() => tasks.length) === 1 && !/chưa lưu/.test(await toast()), 'bấm Lưu hai lần: một việc');

    // --- Trò chuyện khi câu trước chưa xong ---
    await G(() => { ThuKyVoice.start(); }); await p.waitForTimeout(300); await G(() => { __cho = []; __ai = q => new Promise(r => __cho.push(() => r({ reply: 'Trả lời số ' + __cho.length, actions: [] }))); window.__truoc = handleChatSubmit(null, { text: 'kể chuyện cười thứ nhất đi', quiet: true, replay: true }); }); await p.waitForTimeout(100);
    if (await G(() => __cho.length === 1 && ThuKyVoice.active)) {
        const inp = p.locator('#conv-overlay input, #conv-overlay textarea').first(); await inp.fill('kể chuyện cười thứ hai đi'); await inp.press('Enter'); await p.waitForTimeout(300); await G(() => __cho[0]()); await p.waitForTimeout(700);
        ok(await G(() => __cho.length === 2 && /thứ hai/.test(JSON.stringify(__goi.at(-1)))), 'nói khi câu trước chưa xong: chờ rồi vẫn gửi'); await G(() => __cho[1]()); await p.waitForTimeout(400); ok(/Trả lời số 2/.test(await p.innerText('#conv-overlay')) && !/chưa nghe rõ/.test(await p.innerText('#conv-overlay')), 'trả lời đúng câu vừa nói');
    } else ok(false, 'chưa vào được cảnh thử trò chuyện');
    await G(() => { ThuKyVoice.end(); __ai = { reply: 'Dạ.', actions: [] }; });

    // --- Sao lưu, qua nửa đêm ---
    ok(await G(async () => { await ThuKyVault.dailySnap(true, 'trước khi gộp hai máy'); await ThuKyVault.dailySnap(true); return new Promise(r => { const q = indexedDB.open('thuky_vault'); q.onsuccess = () => { const g = q.result.transaction('snaps').objectStore('snaps').getAllKeys(); g.onsuccess = () => r(g.result.some(k => /gộp/.test(k)) && g.result.length >= 2); }; }); }), 'bản trước khi gộp hai máy không bị bản cùng ngày ghi đè');
    await G(() => openSettingsModal()); await G(() => ThuKyVault.openRestore()); await p.waitForTimeout(300); ok(/Trên máy \d+\/\d+ trước khi gộp hai máy \(/.test(await p.innerText('#vault-list')), 'danh sách khôi phục ghi rõ bản đó'); await G(() => closeModal('settings-modal'));
    ok(await G(() => { const x = { key: 'E|x|2099-01-01|00:05|15', kind: 'E', rec: { id: 'x', title: 'Họp khuya', date: '2099-01-01', time: '00:05' }, text: 'Còn 15 phút: Họp khuya' }, n = () => [...document.querySelectorAll('.bell-c')].filter(e => e.dataset.bell === x.key).length; ThuKyBell.check([x]); const first = n(), t = todayISO; todayISO = '2000-01-01'; updateClockAndGreeting(); ThuKyBell.check([x]); return todayISO === t && first === 1 && n() === 0; }), 'qua nửa đêm: không nhắc lại cuộc họp đã nhắc');
    ok(!errs.length, 'không lỗi trang ' + errs.join(' | ')); await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 900)); process.exit(1); });
