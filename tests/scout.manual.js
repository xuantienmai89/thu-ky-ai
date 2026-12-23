// Orion tự soi, nhắn trước và làm ngầm: chạy thật trong trình duyệt với đồng hồ giả. NODE_PATH=... node tests/scout.manual.js
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), H = 'http://localhost:8135', D = '2026-12-23', T = '2026-12-24'; let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
const ev = (id, title, date, time, x = {}) => ({ id, title, date, time, duration: 60, location: '', ...x });
(async () => {
    await new Promise(r => srv.listen(8135, r)); const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = []; let calls = [], fail = false;
    const open = async (hm, data) => {
        const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 390, height: 844 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
        await ctx.route(u => !u.href.startsWith(H), rt => {
            const q = rt.request(), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }; if (!/:generateContent/.test(q.url())) return rt.abort(); if (q.method() === 'OPTIONS') return rt.fulfill({ status: 204, headers: h });
            calls.push(JSON.stringify(q.postDataJSON())); if (fail) return rt.fulfill({ status: 503, headers: h, body: '{}' });
            return rt.fulfill({ status: 200, headers: h, contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Kết quả tìm hiểu: ba ý chính.' }] } }] }) });
        });
        const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.clock.install({ time: new Date(`${D}T${hm}:00+07:00`) });
        await p.goto(H + '/index.html'); await p.evaluate(d => { localStorage.setItem('thuky_gemini_api_key', 'khoa-thu'); Object.assign(settings, d.settings || {}); applyWorkspaceSnapshot({ tasks: [], events: [], notes: [], delegations: [], contacts: [], weeklyReviews: [], chatHistory: [], ...d }); saveAllData(); }, data);
        await p.clock.runFor(4000); return p;
    };
    const chat = p => p.evaluate(() => document.getElementById('chat-messages').innerText), say = async (p, t) => { await p.evaluate(() => switchWorkspaceTab('ai')); await p.fill('#chat-input', t); await p.click('#chat-send-btn'); await p.clock.runFor(300); };
    const bad = ev('e1', 'Ăn sáng với thầy Dũng', T, '19:00'), secret = ev('e2', 'Gặp luật sư', T, '03:00', { isConfidential: true });

    let p = await open('08:00', { events: [bad, secret, ev('e3', 'Giao ban', D, '10:00')], tasks: [], delegations: [{ id: 'd1', title: 'Báo cáo quý', assignee: 'Hùng', assignedDate: '2026-12-15', dueDate: '2026-12-25', status: 'waiting', remindCount: 0 }] });
    let t = await chat(p); ok(/Chào buổi sáng[\s\S]*👀[^\n]*ăn sáng mà đặt lúc 19:00/.test(t), 'mở app buổi sáng: Orion tự chào và báo lịch nhầm'); ok(!/luật sư/.test(t), 'không nêu tên lịch Mật'); ok(!calls.length, 'không gọi AI');
    await p.clock.runFor(180000); ok((await chat(p)).split('Chào buổi sáng').length === 2, 'ba phút sau không nhắn lặp'); ok((await chat(p)).split('ăn sáng mà đặt').length === 2, 'lịch nhầm cũng chỉ báo một lần');
    ok(await p.evaluate(() => /👀/.test(document.getElementById('pl-today').textContent)), 'thẻ Hôm nay có dòng để mắt'); await p.screenshot({ path: '/tmp/scout-chat.png' });
    const top = await p.evaluate(() => { const m = [...document.querySelectorAll('#chat-messages > *')].at(-1).getBoundingClientRect(), y = Math.min(m.bottom - 30, 620), e = document.elementFromPoint(195, y); return !!e?.closest('#chat-messages') && !e.closest('#pl-today'); }); ok(top, 'tin nhắn trước không bị thẻ Hôm nay che');
    await p.evaluate(() => { ThuKyScout.sheet(); }); await p.screenshot({ path: '/tmp/scout-sheet.png' });
    await p.locator('#pl-sheet .pl-row', { hasText: 'thầy Dũng' }).getByRole('button', { name: 'Sửa' }).click(); await p.fill('#sc-t', '07:00'); await p.screenshot({ path: '/tmp/scout-edit.png' }); await p.locator('#pl-sheet').getByRole('button', { name: 'Lưu' }).click();
    ok(await p.evaluate(() => events.find(e => e.id === 'e1').time === '07:00' && !ThuKyScout.found().some(x => x.kind === 'wrong')), 'bấm Sửa, đổi giờ, hết cảnh báo');
    await p.evaluate(() => ThuKyScout.sheet()); await p.locator('#pl-sheet .pl-row', { hasText: 'Hùng' }).getByRole('button', { name: 'Bỏ qua' }).click(); ok(await p.evaluate(() => !ThuKyScout.found().some(x => x.kind === 'quiet')), 'Bỏ qua thì thôi'); await p.evaluate(() => ThuKyPlanner.closeSheet());
    await say(p, 'đừng báo lịch vào giờ lạ nữa'); ok(await p.evaluate(() => settings.scout.mute.includes('odd')) && /thôi báo lịch vào giờ lạ/.test(await chat(p)), 'nói "đừng báo … nữa" thì tắt đúng loại');
    await say(p, 'có gì cần để mắt không'); ok(/chưa thấy gì lạ|điều nên để mắt/.test(await chat(p)) && !calls.length, 'hỏi "có gì cần để mắt" trả lời tại chỗ');

    await say(p, 'tìm hiểu quy trình mở thẻ rồi báo anh nhé'); ok(/em nhận rồi/.test(await chat(p)), 'nhận việc làm ngầm'); await p.clock.runFor(2500); await p.waitForFunction(() => notes.length === 1, null, { timeout: 8000 }); ok(/Em làm xong "Quy trình|Em làm xong "Tìm hiểu quy trình mở thẻ"/.test(await chat(p)) && calls.length === 1, 'tự làm xong, cất Sổ tay, báo lại');
    calls = []; await say(p, 'tìm hiểu tài khoản 0123456789 CCCD 012345678901 rồi báo anh'); await p.clock.runFor(3000); ok(!calls.length && await p.evaluate(() => JSON.parse(localStorage.getItem('thuky_scout')).jobs.filter(j => !j.done).length === 0), 'có số nhạy cảm thì không tự gửi AI'); await p.context().close();

    p = await open('13:40', { events: [ev('m1', 'Họp với Lan', D, '14:05')], tasks: [{ id: 't1', title: 'Gửi bản kế hoạch', promisedTo: 'Lan', dueDate: T, status: 'todo' }], contacts: [{ id: 'c1', name: 'Lan' }] });
    t = await chat(p); ok(/Còn 2\d phút nữa là họp[\s\S]*Sếp đã hứa với họ: Gửi bản kế hoạch/.test(t), 'trước họp 30 phút: tự đưa phiếu chuẩn bị'); await p.context().close();
    p = await open('17:30', { events: [ev('m1', 'Họp với Lan', T, '09:00')], tasks: [{ id: 't1', title: 'Ký hồ sơ', status: 'done', completedAt: D + 'T03:00:00Z' }, { id: 't2', title: 'Gọi Tuấn', status: 'todo', dueDate: D }] });
    t = await chat(p); ok(/xong 1 việc: "Ký hồ sơ"[\s\S]*Còn dở 1 việc: "Gọi Tuấn"[\s\S]*Mai có 1 lịch, sớm nhất 09:00/.test(t), 'cuối ngày: tự báo cáo'); await p.screenshot({ path: '/tmp/scout-eve.png' });
    await p.evaluate(() => openSettingsModal()); ok(await p.isChecked('#set-scout'), 'Cài đặt có công tắc, đang bật'); await p.context().close();
    p = await open('08:00', { events: [bad], settings: { scout: { off: true, mute: [] } } }); ok(!/Chào buổi sáng|ăn sáng mà đặt/.test(await chat(p)), 'tắt trong Cài đặt thì im hẳn'); await p.context().close();
    ok(!errs.length, 'không lỗi trang ' + errs.join(' | ')); await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 900)); process.exit(1); });
