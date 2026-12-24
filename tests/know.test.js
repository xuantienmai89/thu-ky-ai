const test = require('node:test'), assert = require('node:assert'), K = require('../js/know.js');
const make = o => Object.entries(o).flatMap(([t, x]) => K.chunk(x).map((c, i) => ({ ...c, i: t + i, f: K.flat(t + ' ' + (c.h || '') + ' ' + c.t) })));
const kho = make({
    'Quy định phí 2026': 'BIỂU PHÍ DỊCH VỤ\nĐiều 1. Phí chuyển tiền\nPhí chuyển tiền ngoài hệ thống là 5.000 đồng mỗi giao dịch, thu của người chuyển.\nĐiều 2. Phí phát hành thẻ\nThẻ vàng | Miễn phí năm đầu',
    'Quy chế bảo lãnh': 'Điều 5. Thời hạn bảo lãnh\nThời hạn bảo lãnh dự thầu tối đa là 180 ngày kể từ ngày phát hành.\nĐiều 6. Tài sản bảo đảm\nKý quỹ tối thiểu 10% giá trị bảo lãnh.'
});
const top = q => { const r = K.search(kho, q)[0]; return [K.level(r), r?.t.split('\n').at(-1).slice(0, 12)]; };
test('khớp rõ, lưng chừng, không khớp', () => {
    assert.deepEqual(top('Phí chuyển tiền ngoài hệ thống là bao nhiêu?'), ['sure', 'Phí chuyển t']);
    assert.deepEqual(top('ký quỹ mấy phần trăm'), ['sure', 'Ký quỹ tối t']);
    assert.deepEqual(top('ky quy bao nhieu phan tram'), ['sure', 'Ký quỹ tối t'], 'gõ không dấu');
    assert.equal(top('Thời hạn bảo lãnh dự thầu tối đa cho nhà thầu nước ngoài là bao lâu')[0], 'near');
    for (const q of ['Thủ đô của Pháp là gì', 'Em có khỏe không', 'lãi suất là gì', 'Em tên là gì', '', '???']) assert.equal(top(q)[0], '', q);
});
test('khác dấu không tính là khớp', () => assert.equal(top('kỳ quý tới thiếu gì trí')[0], ''));
test('tìm theo số điều', () => {
    assert.match(K.article(kho, 'Điều 6 nói gì?')[0].t, /Ký quỹ/); assert.equal(K.article(kho, 'điều 60 nói gì'), null); assert.equal(K.article(kho, 'điều kiện vay'), null);
    const hai = make({ 'Quy chế A': 'Điều 1. Phạm vi\nÁp dụng cho chi nhánh.', 'Quy chế B': 'Điều 1. Phạm vi\nÁp dụng cho hội sở.' }); assert.match(K.article(hai, 'Điều 1 quy chế B')[0].i, /B/);
});
test('cắt đoạn: không mất chữ, không quá dài', () => {
    const x = Array.from({ length: 60 }, (_, i) => `Câu số ${i} nói về một nội dung khá dài để thử việc cắt đoạn trong tài liệu.`).join(' '), c = K.chunk(x);
    assert.ok(c.length > 3 && c.every(y => y.t.length <= 1100)); assert.equal(c.map(y => y.t).join(' ').replace(/\s+/g, ' '), x);
    const w = 'a'.repeat(5000); assert.equal(K.chunk(w).map(y => y.t).join(''), w); assert.deepEqual(K.chunk(' \n '), []);
    const n = 'Phí là 5.000 đồng, tỷ lệ 7.5% một năm. '.repeat(40).trim(); assert.equal(K.chunk(n).map(y => y.t).join(' '), n, 'dấu chấm trong số không bị cắt mất');
    assert.deepEqual(K.chunk(['Điều 1. A\nchữ', 'Điều 2. B\nchữ']).map(y => y.p), [1, 2]);
});
test('câu nào được tra kho', () => {
    for (const t of ['Điều kiện vay mua nhà là gì', 'Thời hạn bảo lãnh tối đa bao lâu']) assert.ok(K.asksLibrary(t), t);
    for (const t of ['Tuần này anh có họp gì với Lan không?', 'Soạn email mời đối tác', 'Giá vàng hôm nay', 'Em dịch giúp đoạn này', 'Ngày mai có gì']) assert.ok(!K.asksLibrary(t), t);
});
test('lệnh nói tới kho', () => {
    const c = t => { const x = K.command(t); return x && [x.do, x.text].filter(y => y !== undefined); };
    assert.deepEqual(c('tra trong kho điều kiện vay'), ['find', 'điều kiện vay']); assert.deepEqual(c('trong kho có gì về bảo lãnh'), ['find', 'bảo lãnh']); assert.deepEqual(c('em tìm giúp anh trong kho tài liệu về thời hạn bảo lãnh'), ['find', 'thời hạn bảo lãnh']);
    assert.deepEqual(c('lưu vào kho: Phí 5.000 đồng'), ['save', 'Phí 5.000 đồng']); assert.deepEqual(c('lưu câu này vào kho'), ['last']); assert.deepEqual(c('mở kho tri thức'), ['open']);
    for (const t of ['tìm trong kho hàng có gì', 'kho quỹ mấy giờ đóng', 'mai đi kiểm kho', 'họp ở kho lúc 9h']) assert.equal(c(t), null, t);
});
test('"nhớ giúp anh": chỉ nhận điều cần nhớ', () => {
    assert.equal(K.fact('nhớ giúp anh là Hùng thích cà phê đen'), 'Hùng thích cà phê đen'); assert.equal(K.fact('ghi nhớ mã phòng họp là 4521'), 'Mã phòng họp là 4521'); assert.equal(K.fact('nhớ giúp anh anh dị ứng hải sản', 'Sếp'), 'Sếp dị ứng hải sản'); assert.equal(K.fact('nhớ giúp anh chị Mai thích hoa ly'), 'Chị Mai thích hoa ly');
    for (const t of ['nhớ giúp anh nộp tiền', 'nhớ giúp anh mai họp', 'nhớ nộp tiền', 'em nhớ giúp anh sinh nhật Lan 15/1', 'nhớ giúp anh gọi chị Mai', 'ghi nhớ chuyện này', 'em có nhớ giúp anh không?', 'nhớ giúp anh 3h chiều gọi Lan']) assert.equal(K.fact(t, 'Sếp'), '', t);
});
test('chữ sai phông, ngày văn bản', () => {
    assert.ok(K.garbled('Quy ®Þnh vÒ cho vay ®èi víi kh¸ch hµng doanh nghiÖp vµ c¸ nh©n t¹i ng©n hµng')); assert.ok(K.garbled('\uE001\uE002\uE003 '.repeat(20)));
    assert.ok(!K.garbled('Quy định về cho vay đối với khách hàng doanh nghiệp và cá nhân tại ngân hàng')); assert.ok(!K.garbled('This is a plain English document about guarantees and loans.'));
    assert.equal(K.dateOf('Hà Nội, ngày 15 tháng 3 năm 2026'), '2026-03-15'); assert.equal(K.dateOf('ngày 45 tháng 3 năm 2026'), '');
});
test('PDF: nối dòng, bỏ đầu trang và số trang', () => {
    const it = (str, x, y, w = 50) => ({ str, transform: [12, 0, 0, 12, x, y], width: w }), page = (n, a) => K.pdfLines([it('NGÂN HÀNG THỬ', 50, 800), ...a, it(`Trang ${n}`, 50, 20)]);
    const p = K.pdfPages([page(1, [it('Thời hạn tối đa', 50, 700), it('là', 110, 700), it('180 ngày kể từ', 50, 685), it('ngày phát hành.', 50, 670), it('- Trừ khi có thỏa thuận', 50, 655)]), page(2, [it('Trang hai', 50, 700)]), page(3, [it('Trang ba', 50, 700)])]);
    assert.deepEqual(p, ['Thời hạn tối đa là 180 ngày kể từ ngày phát hành.\n- Trừ khi có thỏa thuận', 'Trang hai', 'Trang ba']);
});
test('nói khác chữ mà cùng ý', () => {
    const it = make({ 'Quy định cho vay': 'Điều 3. Hồ sơ vay vốn\nDanh mục hồ sơ gồm giấy đề nghị vay vốn và hợp đồng lao động.\nĐiều 6. Trả nợ trước hạn\nKhách hàng trả nợ trước hạn chịu phí bằng 2% số tiền.\nĐiều 7. Nợ quá hạn\nKhoản nợ quá hạn chịu 150% lãi suất trong hạn.\nĐiều 8. Thẩm quyền phê duyệt\nGiám đốc chi nhánh phê duyệt đến 2 tỷ đồng.', 'Quy chế bảo lãnh': 'Điều 6. Tài sản bảo đảm\nKý quỹ tối thiểu 10% giá trị bảo lãnh.' });
    for (const [q, m] of [['Bảo lãnh thì phải để lại bao nhiêu tiền', /10%/], ['Muốn vay thì cần mang giấy tờ gì', /Danh mục/], ['Trả sớm có bị phạt không', /2%/], ['Khoản vay 1 tỷ thì ai ký', /Giám đốc/], ['tra som co bi phat khong', /2%/]]) { const r = K.find(it, q)[0]; assert.ok(K.level(r) && m.test(r.t), q); }
    for (const q of ['Thủ đô nước Pháp là gì', 'Người lớn cần ngủ bao lâu', 'Ai phát minh ra bóng đèn']) assert.equal(K.level(K.find(it, q)[0]), '', q);
    assert.match(K.byPhrases(it, ['mức phạt khi thanh toán sớm', 'trả nợ trước hạn'])[0].t, /2%/); assert.deepEqual(K.byPhrases(it, ['thủ đô nước Pháp']), []); for (const x of [null, 'a', {}, [null, 3]]) assert.deepEqual(K.byPhrases(it, x), []);
});
