// v8.4: kho tri thức trên máy. NODE_PATH=... node tests/v84.manual.js
const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), zlib = require('zlib');
const ROOT = path.join(__dirname, '..'), H = 'http://localhost:8164'; let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
/** Gói .docx tối thiểu: hai file, nén deflate như Word */
function docx(xml) {
    const crc = b => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xEDB88320 : 0); } return ~c >>> 0; }, parts = [], dir = []; let at = 0;
    for (const [n, t] of [['[Content_Types].xml', '<Types/>'], ['word/document.xml', xml]]) {
        const name = Buffer.from(n), raw = Buffer.from(t), z = zlib.deflateRawSync(raw), h = Buffer.alloc(30), d = Buffer.alloc(46);
        h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc(raw), 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(name.length, 26);
        d.writeUInt32LE(0x02014b50, 0); d.writeUInt16LE(8, 10); d.writeUInt32LE(crc(raw), 16); d.writeUInt32LE(z.length, 20); d.writeUInt32LE(raw.length, 24); d.writeUInt16LE(name.length, 28); d.writeUInt32LE(at, 42);
        parts.push(h, name, z); dir.push(d, name); at += 30 + name.length + z.length;
    }
    const cd = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(2, 8); e.writeUInt16LE(2, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(at, 16); return Buffer.concat([...parts, cd, e]);
}
const W = b => `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${b}</w:body></w:document>`, P = (t, s) => `<w:p>${s ? `<w:pPr><w:pStyle w:val="${s}"/></w:pPr>` : ''}<w:r><w:t>${t}</w:t></w:r></w:p>`;
(async () => {
    await new Promise(r => srv.listen(8164, r)); const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = [], ai = [], tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kho-'));
    const F = n => path.join(tmp, n), pdf = async (n, html) => { const c = await b.newPage(); await c.setContent(html); await c.pdf({ path: F(n), format: 'A4' }); await c.close(); };
    fs.writeFileSync(F('Quy định phí 2026.docx'), docx(W(P('BIỂU PHÍ DỊCH VỤ', 'Heading1') + P('Hà Nội, ngày 15 tháng 3 năm 2026') + P('Điều 1. Phí chuyển tiền') + P('2. Phí chuyển tiền ngoài hệ thống là 5.000 đồng mỗi giao dịch, thu của người chuyển.') + P('Điều 2. Phí phát hành thẻ') + '<w:tbl><w:tr><w:tc>' + P('Thẻ vàng') + '</w:tc><w:tc>' + P('Miễn phí năm đầu') + '</w:tc></w:tr></w:tbl>')));
    fs.writeFileSync(F('cu.doc'), Buffer.from('d0cf11e0a1b11ae1', 'hex')); fs.writeFileSync(F('phong cu.txt'), 'Quy ®Þnh vÒ cho vay ®èi víi kh¸ch hµng doanh nghiÖp vµ c¸ nh©n t¹i ng©n hµng');
    const pg = (n, x) => `<div style="page-break-after:always;font:14px DejaVu Sans,sans-serif"><p>NGÂN HÀNG THỬ</p>${x}<p>Trang ${n}</p></div>`;
    await pdf('Quy chế bảo lãnh.pdf', pg(1, '<h3>Điều 5. Thời hạn bảo lãnh</h3><p>Thời hạn bảo lãnh dự thầu tối đa là 180 ngày kể từ ngày phát hành thư bảo lãnh, trừ khi hồ sơ mời thầu có quy định khác và được cấp có thẩm quyền phê duyệt bằng văn bản.</p>') + pg(2, '<h3>Điều 6. Tài sản bảo đảm</h3><p>Ký quỹ tối thiểu 10% giá trị bảo lãnh.</p>') + pg(3, '<h3>Điều 7. Trả thay</h3><p>Ngân hàng trả thay trong 5 ngày làm việc.</p>'));
    await pdf('anh chup.pdf', '<svg width="300" height="300"><rect width="200" height="200" fill="red"/></svg>');
    const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' }); ctx.setDefaultTimeout(8000); ctx.setDefaultNavigationTimeout(30000);
    await ctx.addInitScript(() => localStorage.setItem('thuky_scout', '{"pause":true}'));
    await ctx.route(u => !u.href.startsWith(H), r => { const d = r.request().postData() || ''; if (/generateContent/.test(r.request().url())) { ai.push(d); return r.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify({ reply: 'AI trả lời', actions: [] }) }] } }] } }); } return r.abort(); });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); const load = async () => { await p.goto(H + '/index.html'); await p.waitForTimeout(500); }; await load();
    const G = (f, a) => p.evaluate(f, a), sheet = () => p.innerText('#pl-sheet'), B = t => p.locator('#pl-sheet button', { hasText: t }).first(), toast = () => p.innerText('#toast-container'), clear = () => G(() => document.getElementById('toast-container').replaceChildren()), close = () => G(() => ThuKyPlanner.closeSheet());
    const say = async t => { const n = ai.length; await G(x => handleChatSubmit(null, { text: x }), t); await p.waitForTimeout(200); return { t: await G(() => chatHistory.at(-1).text), ai: ai.length - n }; }, last = n => p.locator('#chat-messages button', { hasText: n }).last(), shot = n => process.env.SHOT && p.screenshot({ path: `${process.env.SHOT}/v84-${n}.png` });
    await G(() => { localStorage.setItem(LS_KEY_API, 'AIza' + 'x'.repeat(35)); settings.autoSpeak = false; saveAllData(); });

    // Kho trống
    let r = await say('tra trong kho phí chuyển tiền'); ok(/kho chưa có tài liệu/.test(r.t) && !r.ai, 'kho trống: nói thật, không gọi AI');
    r = await say('Phí chuyển tiền ngoài hệ thống là bao nhiêu?'); ok(r.ai === 1, 'kho trống: câu hỏi thường vẫn đi AI');

    // Nạp file
    await p.locator('button', { hasText: '📚 Kho' }).first().click(); await shot('trong'); await p.setInputFiles('#kn-file', ['Quy định phí 2026.docx', 'Quy chế bảo lãnh.pdf', 'anh chup.pdf', 'cu.doc', 'phong cu.txt'].map(n => ({ name: n, mimeType: '', buffer: fs.readFileSync(F(n)) }))); await p.waitForSelector('text=Đã nạp vào kho');
    let s = await sheet(); ok(/Quy định phí 2026/.test(s) && /Quy chế bảo lãnh/.test(s), 'nạp Word và PDF có chữ'); ok(/là ảnh chụp/.test(s) && /đời cũ/.test(s) && /phông chữ kiểu cũ/.test(s), 'PDF ảnh, .doc cũ, phông cũ: báo rõ lý do'); await shot('nap');
    const D = await G(() => ThuKyKnow.docs.map(d => ({ t: d.title, d: d.date, c: d.chunks }))), doc = D.find(d => /phí/.test(d.t)), bl = D.find(d => /bảo lãnh/.test(d.t));
    ok(D.length === 2 && doc.d === '2026-03-15' && doc.c.some(c => /Thẻ vàng \| Miễn phí năm đầu/.test(c.t)), 'Word: đọc cả bảng và ngày văn bản'); ok(bl.c.length === 3 && bl.c[1].p === 2 && !bl.c.some(c => /NGÂN HÀNG THỬ|Trang \d/.test(c.t)) && /tối đa là 180 ngày kể từ ngày phát hành thư bảo lãnh, trừ khi/.test(bl.c[0].t), 'PDF: nhớ số trang, bỏ đầu trang, nối dòng');
    await B('Xem kho').click(); await shot('kho'); await p.fill('#kn-q', 'ký quỹ bảo lãnh'); ok(/Ký quỹ tối thiểu 10%/.test(await sheet()) && /trang 2/.test(await sheet()), 'ô tra trong kho'); await close();

    // Hỏi
    r = await say('Phí chuyển tiền ngoài hệ thống là bao nhiêu?'); ok(!r.ai && /trong kho có ghi/.test(r.t) && /5\.000 đồng/.test(r.t) && /Quy định phí 2026 · văn bản ngày 15\/03\/2026/.test(r.t), 'khớp rõ: nguyên văn, có nguồn, không gọi AI');
    ok(/^2\. Phí/m.test((await p.locator('#chat-messages .md-body').last().innerText()).replace(/\u2060/g, '')), 'giữ nguyên số khoản'); await shot('khop');
    ok(await G(() => !/\u2060/.test(Object.values(chatMsgStore).at(-1))), 'chữ để chép không lẫn ký tự lạ');
    r = await say('Điều 6 nói gì?'); ok(!r.ai && /Ký quỹ tối thiểu/.test(r.t) && /trang 2/.test(r.t), 'hỏi theo số điều'); await last('Xem trong tài liệu').click(); ok(/Ký quỹ/.test(await p.innerText('#kn-at')), 'mở đúng đoạn trong tài liệu'); await shot('doan'); await close();
    r = await say('Phí chuyển tiền ngoài hệ thống cho doanh nghiệp xuất khẩu là bao nhiêu?'); ok(!r.ai && /chưa chắc đúng ý/.test(r.t), 'khớp lưng chừng: nói chưa chắc'); await shot('gan'); let n = ai.length; await last('Hỏi AI').click(); await p.waitForTimeout(300); ok(ai.length === n + 1, 'bấm Hỏi AI thì mới gửi');
    ok(!/5\.000 đồng|Ký quỹ|Miễn phí năm đầu|180 ngày/.test(ai.join('')), 'nội dung kho không lọt vào câu gửi AI');
    r = await say('Phí chuyển tiền quốc tế qua ngân hàng là bao nhiêu?'); ok(r.ai === 1, 'dính một phần: AI trả lời'); await shot('goiy'); await last('Kho có đoạn liên quan').click(); await p.waitForTimeout(100); ok(/Phí chuyển tiền ngoài hệ thống/.test(await G(() => chatHistory.at(-1).text)), 'kèm nút mở đoạn liên quan trong kho');
    r = await say('Thủ đô của Pháp là gì?'); ok(r.ai === 1 && await p.locator('#chat-messages button', { hasText: 'Kho có đoạn' }).count() === 1, 'ngoài kho: đi AI'); r = await say('Soạn email báo phí chuyển tiền ngoài hệ thống cho khách'); ok(r.ai === 1, 'nhờ soạn: đi AI');
    r = await say('tìm trong kho về lương hưu quân đội'); ok(!r.ai && /chưa có đoạn nào/.test(r.t), '"tìm trong kho": chỉ tìm trong kho');
    r = await say('Mai anh có lịch gì?'); ok(!r.ai && !/trong kho/.test(r.t), 'hỏi lịch không lẫn sang kho');
    await say('Khách vay 5 tỷ thì thời hạn bảo lãnh dự thầu tối đa bao lâu?'); s = await p.innerText('#chat-messages'); ok(/180 ngày/.test(s.slice(-900)) || /chưa gửi câu này/.test(s.slice(-900)), 'câu có dữ liệu khách hàng: tra kho hoặc hỏi trước, không tự gửi');

    // Mất mạng
    await ctx.setOffline(true); r = await say('Thời hạn bảo lãnh dự thầu tối đa bao lâu?'); ok(/180 ngày/.test(r.t), 'mất mạng vẫn trả lời'); await ctx.setOffline(false);

    // Nhớ giúp, lưu vào kho
    r = await say('nhớ giúp anh phòng họp lớn ở tầng 12 tòa B'); ok(!r.ai && /nhớ rồi/.test(r.t) && await G(() => memories.some(m => /tầng 12/.test(m.text))), 'nhớ giúp: ghi ngay trên máy'); r = await say('Phòng họp lớn ở tầng mấy?'); ok(!r.ai && /từng dặn em/.test(r.t) && /tầng 12/.test(r.t), 'hỏi lại thì lấy ra');
    r = await say('nhớ giúp anh nộp tiền điện'); ok(await G(() => tasks.some(t => /nộp tiền điện/i.test(t.title))) || r.ai, 'nhớ giúp + việc: không cất vào trí nhớ'); ok(await G(() => !memories.some(m => /nộp tiền/.test(m.text))), 'việc không lẫn vào trí nhớ');
    r = await say('nhớ giúp anh khách hàng Nguyễn Văn A hạn mức 5 tỷ đồng'); await p.waitForTimeout(150); ok(!r.ai && await G(() => ThuKyKnow.docs.some(d => d.kind === 'nho')) && await G(() => !memories.some(m => /5 tỷ/.test(m.text))), 'điều nhạy cảm: cất vào kho trên máy, không vào trí nhớ gửi AI');
    r = await say('lưu vào kho: Mã SWIFT chi nhánh thử là ABCDVNVX'); await p.waitForTimeout(150); r = await say('Mã SWIFT chi nhánh thử là gì?'); ok(!r.ai && /ABCDVNVX/.test(r.t), 'lưu vào kho bằng lời rồi hỏi lại');
    await say('Thủ đô của Pháp là gì?'); await G(() => { chatHistory.at(-1).text = 'Thủ đô của Pháp là Paris, bên sông Seine.'; }); await say('lưu câu trả lời này vào kho'); await p.waitForTimeout(150); r = await say('Thủ đô của Pháp là gì?'); ok(!r.ai && /Paris/.test(r.t) && /chưa kiểm chứng/.test(r.t), 'cất câu trả lời AI: hỏi lại có ghi chưa kiểm chứng');

    // Dán, thay bản cũ, sửa ngày, xóa và hoàn tác
    await G(() => ThuKyKnow.paste()); await p.fill('#kn-title', 'Quy định phí 2026'); await p.fill('#kn-text', 'Điều 1. Phí chuyển tiền\nPhí chuyển tiền ngoài hệ thống là 0 đồng.'); await clear(); await B('Lưu vào kho').click(); await p.waitForSelector('#kn-list'); ok(/thay bản cũ/.test(await toast()), 'cùng tên: thay bản cũ, có báo'); await close();
    r = await say('Phí chuyển tiền ngoài hệ thống là bao nhiêu?'); ok(/là 0 đồng/.test(r.t) && !/5\.000/.test(r.t), 'trả lời theo bản mới');
    await G(() => ThuKyKnow.openDoc(ThuKyKnow.docs.find(d => /phí/.test(d.title)).id)); await p.fill('#kn-date', '2026-06-01'); await p.dispatchEvent('#kn-date', 'change'); await p.waitForTimeout(150); ok(await G(() => ThuKyKnow.docs.find(d => /phí/.test(d.title)).date) === '2026-06-01', 'sửa ngày văn bản');
    n = await G(() => ThuKyKnow.docs.length); await clear(); await B('Xóa khỏi kho').click(); await p.waitForTimeout(150); const n2 = await G(() => ThuKyKnow.docs.length); await p.locator('#toast-container').getByText('Hoàn tác').click(); await p.waitForTimeout(150); ok(n2 === n - 1 && await G(() => ThuKyKnow.docs.length) === n, 'xóa và hoàn tác'); await close();

    // Lưu Sổ tay thì để Mật, mở lại còn nguyên, sao lưu, xóa sạch
    await say('Điều 6 nói gì?'); await p.locator('#chat-messages button', { hasText: 'Lưu Sổ tay' }).last().click(); ok(await G(() => notes[0].isConfidential && !/\u2060/.test(notes[0].content)), 'đoạn của kho lưu Sổ tay thì để Mật'); ok(await G(() => ThuKyKnow.quotes('Dạ, trong kho có ghi:\nKý quỹ tối thiểu 10% giá trị bảo lãnh.') && !ThuKyKnow.quotes('Dạ em đã đặt lịch họp với chị Lan rồi ạ.')), 'đọc đoạn của kho bằng giọng trên máy');
    await load(); ok(await G(() => ThuKyKnow.docs.length) === n, 'mở lại app: kho còn nguyên'); await G(() => openSettingsModal()); ok(await p.innerText('#know-count') === String(n), 'Cài đặt hiện số tài liệu'); await G(() => closeModal('settings-modal'));
    const bk = await G(async () => JSON.stringify(await ThuKyVault.collect())); ok(/Ký quỹ tối thiểu/.test(bk) && !/"f":"/.test(bk), 'có trong bản sao lưu'); await clear(); await G(() => { resetAllData(); resetAllData(); }); await p.waitForTimeout(400); ok(await G(() => ThuKyKnow.docs.length) === 0, 'xóa dữ liệu: kho cũng sạch');
    await p.locator('#toast-container').getByText('Hoàn tác').last().click(); await p.waitForTimeout(500); ok(await G(() => ThuKyKnow.docs.length) === n, 'hoàn tác: kho trở lại'); await G(() => ThuKyKnow.wipe()); await G(x => ThuKyVault.restore(JSON.parse(x)), bk); ok(await G(() => ThuKyKnow.docs.length) === n, 'khôi phục từ file sao lưu');
    ok(!errs.length, 'không lỗi JS ' + errs.join(' | ')); fs.rmSync(tmp, { recursive: true }); await b.close(); srv.close(); console.log(fails ? `\n${fails} MỤC HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
