// v9.0: ghi âm họp ngay trong app bằng micro giả, bị ngắt, app bị đóng giữa chừng, rồi ra biên bản. NODE_PATH=... node tests/v90.manual.js
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..'), H = 'http://localhost:8169'; let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
/** Tiếng vào micro giả: nốt 440 Hz ngắt quãng, 48 kHz 16 bit, lặp lại mãi */
const mic = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'v90-')), 'mic.wav'); { const n = 48000 * 4, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(48000, 24); b.writeUInt32LE(96000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round((i % 48000 < 34000 ? 5000 : 60) * Math.sin(2 * Math.PI * 440 * i / 48000)), 44 + i * 2); fs.writeFileSync(mic, b); }
const DOC = { title: 'duyệt ngân sách "quý 1"', decisions: [{ text: 'Chốt ngân sách 500 triệu', t: '00:02', q: 'mình chốt ngân sách 500 triệu nhé cả nhà' }], points: [], open: [], speakers: [], items: [] };
(async () => {
    await new Promise(r => srv.listen(8169, r)); const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', env: { ...process.env, LC_ALL: 'C.UTF-8' }, args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + mic] }), errs = [];
  /** Một người dùng với kho dữ liệu riêng: hai phần của bài chạy song song */
  const mo = async () => {
    const box = { sent: 0, type: '', asked: '', p: null };
    const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 390, height: 844 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', acceptDownloads: true, permissions: ['microphone'] }); ctx.setDefaultTimeout(8000); ctx.setDefaultNavigationTimeout(30000);
    await ctx.addInitScript(() => { localStorage.setItem('thuky_scout', '{"pause":true}'); localStorage.setItem('thuky_gemini_api_key', 'khoa-thu'); });
    await ctx.route(u => !u.href.startsWith(H), async rt => {
        const q = rt.request(), url = q.url(), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'x-goog-upload-url' }, js = (o, x = {}) => rt.fulfill({ status: 200, headers: { ...h, ...x }, contentType: 'application/json', body: JSON.stringify(o) });
        if (!/generativelanguage/.test(url)) return rt.abort(); if (q.method() === 'OPTIONS') return rt.fulfill({ status: 204, headers: h }); if (q.method() === 'DELETE') return js({});
        const file = { name: 'files/abc', uri: 'https://generativelanguage.googleapis.com/v1beta/files/abc', state: 'ACTIVE' };
        if (/\/upload\/v1beta\/files$/.test(url)) { box.type = q.headers()['x-goog-upload-header-content-type']; box.sent = +q.headers()['x-goog-upload-header-content-length']; return js({}, { 'x-goog-upload-url': 'https://generativelanguage.googleapis.com/upload/v1beta/files?upload_id=1' }); }
        if (/upload_id/.test(url)) return js({ file }); const d = q.postDataJSON();
        if (d.contents[0].parts.some(x => x.fileData)) return js({ candidates: [{ content: { parts: [{ text: 'x', audioTranscription: { text: 'x', speakerLabel: 'spk:0', words: 'mình chốt ngân sách 500 triệu nhé cả nhà'.split(' ').map((w, i) => ({ word: w, startOffset: 1 + i * .3 + 's', endOffset: 1.2 + i * .3 + 's' })) } }] } }] });
        box.asked = JSON.stringify(d); return js({ candidates: [{ content: { parts: [{ text: JSON.stringify(DOC) }] } }] });
    });
    const load = async () => { const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept().catch(() => {})); await p.goto(H + '/index.html'); await p.waitForFunction(() => window.ThuKyRec && document.getElementById('app-version')); return p; };
    box.p = await load(); const G = (f, a) => box.p.evaluate(f, a), till = async (f, ms = 15000) => { for (const t0 = Date.now(); Date.now() - t0 < ms;) { if (await G(f).catch(() => false)) return true; await nap(100); } return false; }, sheet = () => box.p.innerText('#pl-sheet'), nap = ms => box.p.waitForTimeout(ms), tap = t => box.p.click(`#pl-sheet button:has-text("${t}")`), shot = n => box.p.screenshot({ path: `${process.env.SHOT || os.tmpdir()}/v90${n}.png` });
    const kho = () => G(() => new Promise(r => { const q = indexedDB.open('thuky_ghiam'); q.onsuccess = () => { const t = q.result.transaction(['ghi', 'khuc']), a = t.objectStore('ghi').getAll(), k = t.objectStore('khuc').getAll(); t.oncomplete = () => { q.result.close(); r({ ghi: a.result, khuc: k.result.length, byte: k.result.reduce((n, x) => n + x.byteLength, 0) }); }; }; }));
    await G(() => { const t = new Date(Date.now() - 5 * 6e4), hm = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`; applyWorkspaceSnapshot({ settings: { userTitle: 'Sếp', autoSpeak: false }, events: [{ id: 'e1', title: 'Họp ngân sách', date: todayISO, time: hm, duration: 60, location: 'Phòng 3' }], contacts: [], tasks: [], delegations: [], notes: [] }); saveAllData(); });
    return Object.assign(box, { load, G, till, sheet, nap, tap, shot, kho });
  };
  const ghi = async () => {
    const box = await mo(), { load, G, till, sheet, nap, tap, shot, kho } = box; let p = box.p;
    const muon = await G(() => !!ThuKyMinutes.current()); if (!muon) console.log('(chạy sát nửa đêm: cuộc họp giả nằm sang ngày khác)');

    // Từ nút trên màn hình tới lúc đang ghi
    await G(() => ThuKyMeet.open()); ok(/Ghi ngay trong app/.test(await sheet()) && /file có sẵn/.test(await sheet()), 'bảng ghi âm có cả hai cách'); await tap('Ghi ngay trong app');
    ok(/Họp ngân sách/.test(await sheet()) && /Phòng 3/.test(await sheet()) && /báo người dự/.test(await sheet()), 'chọn sẵn cuộc họp đang diễn ra'); await shot('a'); await tap('Bắt đầu ghi');
    ok(await till(() => /^0[0-9]:0[2-9]/.test(document.querySelector('#pl-sheet [data-ghi=gio]')?.textContent || '')) && /Đang ghi/.test(await sheet()), 'đồng hồ chạy, báo đang ghi'); ok(!await p.$('.bell-c') && await G(() => { window.checkMeetingReminders?.(); return !document.querySelector('.bell-c'); }), 'đang ghi cuộc họp này thì thôi nhắc nó'); ok(await G(() => { const m = document.querySelector('.ghi-m i').style.transform; return parseFloat(m.slice(7)) > .1; }), 'thanh tiếng nhúc nhích theo micro');
    await tap('Đánh dấu'); ok(await till(() => /Đã đánh dấu/.test(document.querySelector('#pl-sheet .in').innerText)), 'đánh dấu hiện trong bảng'); await shot('b');

    // Trong lúc ghi: không tranh micro, không gây tiếng động
    ok(await G(async () => { ThuKyVoice.start(); let r = ''; ThuKyVoice.listen({ done: x => { r = x.reason; } }); return !ThuKyVoice.active && r === 'rec' && await ThuKyBell.chime() === false; }), 'không mở trò chuyện, không nghe lệnh, không reo chuông khi đang ghi');
    await tap('Ghi nhanh'); await p.fill('#pl-sheet input', 'Thử ghi nhanh'); await p.keyboard.press('Enter'); ok(/● 0\d:\d\d Đang ghi/.test(await sheet()) && await G(() => notes.some(n => n.jot && /Thử ghi nhanh/.test(n.content) && n.meeting.eventId === 'e1')), 'ghi nhanh cùng lúc, vẫn thấy đồng hồ ghi âm'); await G(() => ThuKyPlanner.closeSheet());
    ok(await G(() => { const r = document.getElementById('ghi-bar').getBoundingClientRect(); return r.height >= 44 && r.width === 390 && document.documentElement.scrollWidth <= 390 && [...document.querySelectorAll('#ghi-bar button')].every(x => x.getBoundingClientRect().right <= 390); }), 'thanh ghi âm vừa khổ điện thoại'); await shot('c');
    ok(await G(() => { const r = ThuKyRec.handleLocal('', 'đánh dấu đoạn này nhé'); return /đã đánh dấu/.test(r.reply) && ThuKyRec._.cur.m.marks.length === 2 && ThuKyRec.handleLocal('', 'đánh dấu việc này đã xong') === null; }), 'gõ "đánh dấu đoạn này" cũng được');

    // Đường tiếng bị ngắt (cuộc gọi, khóa máy) rồi mở lại; micro bị rút
    await G(() => { const c = ThuKyRec._.cur.ctx, r = c.resume.bind(c); c.resume = () => Date.now() < window.__toi ? Promise.reject(new Error('interrupted')) : r(); window.__toi = Date.now() + 6500; return c.suspend(); });
    ok(await till(() => /bị ngắt/.test(document.getElementById('ghi-bar').textContent)), 'bị ngắt: thanh ghi âm báo ngay'); ok(await till(() => ThuKyRec._.cur.m.gaps.length === 1 && ThuKyRec.state === 'ghi', 25000), 'tự ghi tiếp, nhớ quãng bị mất');
    const g = await G(() => ThuKyRec._.cur.m.gaps[0]); ok(g && g.ms > 5000 && g.ms < 25000 && !g.by && g.t > 1, 'quãng mất đúng cỡ: ' + JSON.stringify(g));
    await G(() => { window.__cu = ThuKyRec._.cur.stream; window.__cu.getTracks().forEach(t => t.stop()); }); ok(await till(() => ThuKyRec._.cur.stream !== window.__cu && Date.now() - ThuKyRec._.cur.heard < 1500, 25000), 'micro bị rút: tự mở micro mới, có tiếng lại');
    await nap(1500); await G(() => { const t = Date.now(); while (Date.now() - t < 4000); }); await nap(2500); ok(await G(() => ThuKyRec._.cur.m.gaps.length === 1), 'trang khựng 4 giây: không báo nhầm là mất tiếng');

    // Màn hình tối
    await G(() => ThuKyRec.panel()); await tap('Màn hình tối'); ok(/\d\d:\d\d/.test(await p.innerText('#ghi-toi')) && /Chạm hai lần/.test(await p.innerText('#ghi-toi')), 'màn hình tối vẫn có đồng hồ'); await p.click('#ghi-toi'); await nap(800); ok(await p.isVisible('#ghi-toi'), 'chạm nhầm một lần không sao'); await p.dblclick('#ghi-toi'); ok(!await p.isVisible('#ghi-toi'), 'chạm hai lần thì sáng lại');

    // App bị đóng khi đang ghi
    await nap(1000); const sec = await G(() => ThuKyRec._.cur.base + ThuKyRec._.cur.got); await p.close(); p = box.p = await load(); ok(await till(() => /⏸/.test(document.getElementById('ghi-bar')?.textContent || '')), 'mở lại app: thấy bản ghi dở');
    const con = await G(() => ThuKyRec._.cur.m.sec); ok(con > 5 && sec - con < 6.5, `chỉ mất vài giây cuối: ${sec.toFixed(1)} còn ${con.toFixed(1)}`); await shot('d');
    await nap(3500); await p.click('#ghi-bar button:has-text("Ghi tiếp")'); ok(await till(() => ThuKyRec.state === 'ghi' && ThuKyRec._.cur.got > 3), 'ghi tiếp vào đúng bản cũ'); ok(await G(() => ThuKyRec._.cur.m.gaps.filter(g => !g.by).length === 2), 'nhớ quãng app bị đóng');
    await tap('Tạm dừng'); ok(await till(() => ThuKyRec.state === 'nghi' && /tạm dừng/.test(document.querySelector('#pl-sheet').innerText)) && await G(() => !ThuKyRec._.cur.stream), 'tạm dừng thì tắt micro'); await tap('Ghi tiếp'); await till(() => ThuKyRec._.cur.got > 2);

    // Dừng, lưu file, làm biên bản
    await p.click('#ghi-bar button:has-text("Dừng")', { force: true }).catch(() => {}); if (await G(() => ThuKyRec.live)) { await G(() => ThuKyPlanner.closeSheet()); await p.click('#ghi-bar button:has-text("Dừng")'); }
    ok(await till(() => /Xong buổi ghi âm/.test(document.getElementById('pl-sheet')?.innerText || '')) && await p.inputValue('#mt-title') === 'Họp ngân sách' && /bị ngắt 2 lần/.test(await sheet()), 'dừng: đã điền sẵn cuộc họp, nói rõ quãng mất'); await shot('e');
    const [dl] = await Promise.all([p.waitForEvent('download'), tap('Lưu file ghi âm')]), mp3 = fs.readFileSync(await dl.path()), before = await kho(); ok(/Họp ngân sách.*\.mp3$/.test(dl.suggestedFilename()) && mp3.length === before.byte, 'lưu được file mp3 đủ các khúc: ' + JSON.stringify([dl.suggestedFilename(), mp3.length, before.byte]));
    const nghe = await G(async s => { const c = new OfflineAudioContext(1, 16000, 16000), a = await c.decodeAudioData(Uint8Array.from(atob(s), x => x.charCodeAt(0)).buffer), d = a.getChannelData(0), R = a.sampleRate; let hz = 0, n = 0; for (let i = 1; i < R * 2; i++) if (d[i - 1] < 0 && d[i] >= 0 && Math.abs(d[i]) > .01) n++; let top = 0; for (const v of d) top = Math.max(top, Math.abs(v)); return { dur: a.duration, n, top }; }, mp3.toString('base64'));
    ok(Math.abs(nghe.dur - mp3.length / 6000) < .3 && nghe.dur > 15 && nghe.n > 300 && nghe.n < 900 && nghe.top > .2 && nghe.top <= 1.02, 'file nghe được, đúng độ dài và nốt đã phát: ' + JSON.stringify(nghe));
    await tap('Làm biên bản'); ok(await till(async () => (await ThuKyMeet.all())[0]?.status === 'review', 20000), 'ra biên bản chờ duyệt'); ok(box.type === 'audio/mp3' && box.sent === mp3.length, 'gửi đúng file mp3: ' + box.type + ' ' + box.sent); ok(/đánh dấu quan trọng ở các mốc 00:0\d, 0\d:\d\d/.test(box.asked) && /thiếu một quãng/.test(box.asked) && /Thử ghi nhanh/.test(box.asked), 'AI biết chỗ đánh dấu, quãng thiếu và ghi nhanh');
    ok(await till(() => /Sếp đánh dấu/.test(document.getElementById('pl-sheet')?.innerText || '')) && /bị ngắt 2 lần/.test(await sheet()) && /chốt ngân sách/i.test(await sheet()), 'bảng duyệt có chỗ đánh dấu và cảnh báo thiếu tiếng'); await shot('f');
    ok(await G(async () => { const r = (await ThuKyMeet.all())[0]; return Math.abs(r.dur - r.size / 6000) < .01 && r.meeting.eventId === 'e1' && r.title === 'Họp ngân sách' && !r.meeting.from; }) && !/title: tên cuộc họp/.test(box.asked), 'đúng độ dài, đúng cuộc họp, giữ tên trong lịch'); const after = await kho(); ok(!after.ghi.length && !after.khuc && !await p.$('#ghi-bar'), 'xong thì dọn kho tạm');
    ok(await G(() => { const a = document.querySelector('#pl-sheet audio'); return !!a && [...document.querySelectorAll('#pl-sheet button')].some(b => /^▶/.test(b.textContent) && !b.disabled); }), 'nghe lại được trong bảng duyệt'); await G(() => ThuKyPlanner.closeSheet());

  };
  const kho_ = async () => {
    const box = await mo(), { load, G, till, tap, nap, kho } = box; let p = box.p;
    // Máy hết chỗ ở kho chính: giữ các khúc cho tới khi xong
    await G(() => { ThuKyRec.open(null, 'thử kho đầy'); }); ok(await p.inputValue('#ghi-ten') === 'Họp thử kho đầy', 'nói kèm tên thì điền sẵn'); await tap('Bắt đầu ghi'); await till(() => ThuKyRec._.cur?.got > 2.5); await G(() => { const f = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v, k) { if (this.name === 'audio') throw new DOMException('đầy', 'QuotaExceededError'); return f.call(this, v, k); }; }); await G(() => ThuKyRec.finish()); await tap('Làm biên bản');
    ok(await till(async () => (await ThuKyMeet.all())[0]?.status === 'review', 20000) && (await kho()).khuc > 0 && !await p.$('#ghi-bar'), 'kho chính đầy: vẫn ra biên bản, tiếng còn ở kho tạm'); await p.reload(); await till(() => window.ThuKyRec); for (let i = 0; i < 40 && (await kho()).khuc; i++) await nap(200); ok(!(await kho()).khuc && !await p.$('#ghi-bar'), 'lần mở sau tự dọn');

    // Chưa ghi được gì, bị từ chối micro, mở hai cửa sổ, xóa dữ liệu
    await G(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('x', 'NotAllowedError')); ThuKyRec.begin(null, 'A'); }); ok(await till(() => /chưa được dùng micro/.test(document.getElementById('toast-container').innerText)) && await G(() => ThuKyRec.state === '') && !await p.$('#ghi-bar'), 'bị từ chối micro: báo rõ, không treo thanh ghi'); await p.reload(); await till(() => window.ThuKyRec);
    await G(() => ThuKyRec.begin(null, 'B')); await till(() => ThuKyRec._.cur?.got > 6); const p1 = p; p = box.p = await load(); ok(!await p.$('#ghi-bar'), 'cửa sổ thứ hai không nhận nhầm bản đang ghi là bản dở'); await G(() => ThuKyRec.begin(null, 'C')); ok(await till(() => /ở cửa sổ khác/.test(document.getElementById('toast-container').innerText)), 'chỉ một cửa sổ được ghi'); await p.close(); p = box.p = p1; await p.bringToFront();
    ok(await G(async () => { const s = await ThuKyVault.wipe(); return s.rec.khuc.length > 0 && ThuKyRec.state === ''; }) && !(await kho()).khuc, 'xóa dữ liệu: dừng ghi, xóa cả bản ghi dở');
  };
  /** Ghi âm một cuộc họp ngoài lịch, không đặt tên */
  const ten = async () => {
    const box = await mo(), { G, till, tap, sheet } = box, p = box.p, gio = () => G(() => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; });
    const a = await gio(); await G(() => ThuKyRec.begin(null)); await till(() => ThuKyRec._.cur?.got > 3); const a2 = await gio(); await G(() => ThuKyRec.finish()); const z = await gio(); ok(/^Cuộc họp \d\d:\d\d$/.test(await p.inputValue('#mt-title')), 'chưa đặt tên thì tạm gọi theo giờ'); await tap('Làm biên bản');
    ok(await till(async () => (await ThuKyMeet.all())[0]?.status === 'review', 20000) && /title: tên cuộc họp/.test(box.asked) && /ghi âm cuộc họp/.test(box.asked), 'nhờ AI đặt tên và sửa chữ nghe nhầm'); ok(await till(() => document.querySelector('#pl-sheet input[aria-label="Tên cuộc họp"]')?.value === 'Duyệt ngân sách quý 1'), 'bảng duyệt điền tên theo nội dung'); await box.shot('g');
    await tap('Lưu biên bản'); const n = await G(() => { const n = notes.find(x => x.recId); return { id: n?.id, title: n?.title, m: n?.meeting }; }); ok(n.title === 'Duyệt ngân sách quý 1' && n.m.title === n.title && [a, a2].includes(n.m.from) && [a2, z].includes(n.m.to), 'nhớ giờ bắt đầu, kết thúc: ' + JSON.stringify(n.m));
    await G(id => ThuKyMinutes.formal(id), n.id); const o = await G(() => [...document.querySelectorAll('#pl-sheet input[type=time]')].map(i => i.value)); ok(o[0] === n.m.from && o[1] === n.m.to, 'bản Word điền sẵn giờ ' + o); await box.shot('h');
  };
    await Promise.all([ghi(), kho_(), ten()]);
    ok(!errs.length, 'không có lỗi trang: ' + errs.join(' | ')); await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 600)); process.exit(1); });
