// Sổ họp: chia mục trên máy, biên bản Word, tin gửi sau họp, câu hỏi về cuộc họp. Chạy: node --test tests/minutes.test.js
const test = require('node:test'), assert = require('node:assert'), { execFileSync } = require('node:child_process'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const M = require('../js/minutes.js'), ctx = { today: '2026-12-23', now: '09:10', people: ['Nguyễn Thị Lan', 'Minh', 'Hùng'] }, u = t => M.understand(t, ctx);
const NOTES = `[09:05] Doanh số tháng 12 đạt 92% kế hoạch
Chốt lãi suất 8% cho khách ưu tiên
- [09:12] Lan làm báo cáo dư nợ thứ sáu nộp
giao Minh liên hệ khách Hải Phát trước 28/12
Còn treo: hạn mức của Minh Long
Chưa chốt được ngày khai trương
Việc: Hùng: đặt phòng họp quý 1
anh sẽ gửi kế hoạch cho ban giám đốc thứ hai
Họp tiếp thứ hai 9 giờ
Ai sẽ đi Hải Phòng?
Chốt: giao Lan soạn tờ trình thứ năm
Minh nói cần thêm hai người`;
test('chia mục trên máy: chốt, việc, còn treo, ý chính', () => {
    const p = M.structure(NOTES, ctx); assert.deepEqual(p.decisions, ['Lãi suất 8% cho khách ưu tiên', 'Giao Lan soạn tờ trình thứ năm']); assert.deepEqual(p.points, ['Doanh số tháng 12 đạt 92% kế hoạch', 'Minh nói cần thêm hai người']);
    assert.deepEqual(p.open, ['Hạn mức của Minh Long', 'Chưa chốt được ngày khai trương', 'Ai sẽ đi Hải Phòng?']);
    assert.deepEqual(p.items.map(x => [x.type, x.assignee || '', x.title, x.date, x.time]), [['delegation', 'Nguyễn Thị Lan', 'Làm báo cáo dư nợ', '2026-12-25', ''], ['delegation', 'Minh', 'Liên hệ khách Hải Phát', '2026-12-28', ''], ['delegation', 'Hùng', 'Đặt phòng họp quý 1', '', ''],
        ['task', '', 'Gửi kế hoạch cho ban giám đốc', '2026-12-28', ''], ['event', '', 'Họp tiếp', '2026-12-28', '09:00'], ['delegation', 'Nguyễn Thị Lan', 'Soạn tờ trình', '2026-12-24', '']]);
});
test('lời phát biểu không bị ghi thành việc', () => { for (const t of ['Lan nói cần thêm người', 'Minh đề nghị tăng hạn mức', 'Hùng báo cáo doanh số đạt 92%', 'Lan hỏi khi nào khai trương']) assert.deepEqual(M.structure(t, ctx).items, [], t); });
test('ghi ra chữ rồi đọc lại vẫn đúng mục, tương thích phần kết luận của Thư ký văn phòng', () => {
    const p = M.structure(NOTES, ctx), text = M.toText(p), s = M.split(text); assert.deepEqual(s.decisions, p.decisions); assert.deepEqual(s.points, p.points); assert.deepEqual(s.open, p.open); assert.equal(s.work.length, 6);
    assert.deepEqual(require('../js/office.js').conclusion(text), p.decisions); assert.deepEqual(M.split('**Kết luận**\n- A\n- B\n\n**Nội dung chính**\n- C\nNgười nói: Lan, Minh'), { decisions: ['A', 'B'], points: ['C'], work: [], open: [], people: ['Lan', 'Minh'] });
    assert.deepEqual(M.split('Ý một\nÝ hai').points, ['Ý một', 'Ý hai']);
});
const note = { id: 'n1', title: 'Họp giao ban', meeting: { title: 'Họp giao ban', date: '2026-12-23', eventId: 'e1' }, content: M.toText({ decisions: ['Lãi suất 8% <ưu tiên> & "mới"'], points: ['Doanh số đạt 92%'], open: ['Ngày khai trương'] }) };
const more = { delegations: [{ sourceId: 'n1', title: 'Làm báo cáo', assignee: 'Lan', dueDate: '2026-12-25', status: 'waiting' }, { sourceId: 'n0', title: 'Rà soát hồ sơ', assignee: 'Hùng', dueDate: '2026-12-20', status: 'done' }], tasks: [{ sourceId: 'n1', title: 'Gửi kế hoạch', dueDate: '2026-12-28', status: 'todo' }], contacts: [{ name: 'Lan', role: 'Kế toán' }], event: { time: '08:00', duration: 90, location: 'Phòng 3' }, prev: { id: 'n0' }, keep: { unit: 'Chi nhánh A', chair: 'Mai A, Giám đốc', clerk: 'Trần B' } };
test('điền sẵn biểu mẫu từ lịch, sổ việc, danh bạ; điều Sếp đã sửa được giữ', () => {
    const f = M.formOf(note, more); assert.equal(f.from, '08:00'); assert.equal(f.to, '09:30'); assert.equal(f.place, 'Phòng 3'); assert.deepEqual(f.present, ['Lan, Kế toán']); assert.equal(f.jobs.length, 2); assert.deepEqual(f.back.map(x => [x.who, x.done]), [['Hùng', true]]);
    assert.equal(M.formOf({ ...note, form: { place: 'Phòng 5', chair: 'Người khác' } }, more).place, 'Phòng 5'); assert.equal(M.formOf({ ...note, form: { chair: 'Người khác' } }, more).chair, 'Người khác');
    const ghi = { id: 'z', title: 'Họp', content: 'A', meeting: { title: 'Họp', date: '2026-12-25', from: '18:48', to: '18:49' } }, t0 = M.plain(M.formOf(ghi)); assert.match(t0, /bắt đầu: 18 giờ 48, ngày 25/); assert.match(t0, /kết thúc vào 18 giờ 49/);   // ghi âm ngoài lịch
    const g = M.formOf({ id: 'x', title: 'Họp', content: 'Việc giao\n- Lan: Nộp báo cáo, hạn 25/12' }); assert.deepEqual(g.jobs.map(j => [j.who, j.text, j.dueText]), [['Lan', 'Nộp báo cáo', '25/12']]);
});
test('bản chữ có đủ phần của một biên bản, chỗ chưa biết để dòng chấm', () => {
    const t = M.plain(M.formOf(note, more)); for (const x of ['BIÊN BẢN', '08 giờ 00, ngày 23 tháng 12 năm 2026', 'Phòng 3', 'Chủ trì: Mai A', 'Thành phần tham dự', 'RÀ SOÁT VIỆC CUỘC HỌP TRƯỚC', 'đã xong', 'KẾT LUẬN', 'PHÂN CÔNG THỰC HIỆN', 'Làm báo cáo (Lan, hạn 25/12/2026)', 'CÒN ĐỂ NGỎ', '09 giờ 30']) assert.ok(t.includes(x), x);
    assert.match(M.plain(M.formOf({ id: 'y', title: 'Họp', content: 'A' })), /Địa điểm: …+/); assert.doesNotMatch(M.plain(M.formOf({ id: 'y', title: 'Họp', content: 'A' })), /undefined|null|NaN/);
});
/** Đọc file zip không nén do app tạo */
function unzip(b) { const v = new DataView(b.buffer, b.byteOffset, b.byteLength), out = {}; let i = 0; while (v.getUint32(i, true) === 0x04034b50) { const crc = v.getUint32(i + 14, true), size = v.getUint32(i + 18, true), n = v.getUint16(i + 26, true), name = Buffer.from(b.subarray(i + 30, i + 30 + n)).toString(), data = b.subarray(i + 30 + n, i + 30 + n + size); assert.equal(M.crc32(data), crc, name); out[name] = Buffer.from(data).toString('utf8'); i += 30 + n + size; } return out; }
test('file Word: đủ phần, chữ đặc biệt được mã hóa, khổ A4, chữ Times New Roman', () => {
    assert.equal(M.crc32(Buffer.from('123456789')), 0xCBF43926); const f = unzip(M.docx(M.formOf(note, more))), d = f['word/document.xml']; assert.deepEqual(Object.keys(f), ['[Content_Types].xml', '_rels/.rels', 'word/_rels/document.xml.rels', 'word/document.xml', 'word/styles.xml']);
    assert.ok(d.includes('Lãi suất 8% &lt;ưu tiên&gt; &amp; &quot;mới&quot;')); assert.ok(d.includes('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM')); assert.ok(d.includes('w:w="11906" w:h="16838"')); assert.ok(f['word/styles.xml'].includes('Times New Roman')); assert.doesNotMatch(d, /undefined|null|NaN/);
    for (const t of ['w:p', 'w:tbl', 'w:tr', 'w:tc', 'w:r']) assert.equal(d.split(`<${t}>`).length + d.split(`<${t} `).length, d.split(`</${t}>`).length + 1, t); assert.ok(!unzip(M.docx(M.formOf({ ...note, title: 'a\u0001b', meeting: null }, {})))['word/document.xml'].includes('\u0001'));
    let has = true; try { execFileSync('python3', ['-c', 'import zipfile'], { stdio: 'ignore' }); } catch (e) { has = false; }
    if (has) { const p = path.join(os.tmpdir(), `bb-${process.pid}.docx`); fs.writeFileSync(p, M.docx(M.formOf(note, more))); assert.match(execFileSync('python3', ['-c', 'import sys,zipfile,xml.dom.minidom as x;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;[x.parseString(z.read(n)) for n in z.namelist()];print("ok")', p]).toString(), /ok/); fs.unlinkSync(p); }
});
test('tin sau họp: cả nhóm và riêng từng người', () => {
    const f = M.formOf(note, more), all = M.recap(f), one = M.recap(f, { who: 'Lan', you: 'em Lan', me: 'anh' }); assert.ok(all.includes('- Lan: Làm báo cáo, hạn 25/12')); assert.ok(all.includes('- Mai A: Gửi kế hoạch')); assert.ok(all.includes('Ngày khai trương')); assert.ok(one.startsWith('Chào em Lan')); assert.ok(one.includes('1. Làm báo cáo, hạn 25/12')); assert.ok(!one.includes('Gửi kế hoạch'));
});
test('lời mời và chương trình họp', () => {
    const t = M.inviteMeet({ title: 'Họp với Lan và Minh về hạn mức', date: '2026-12-25', time: '09:00', duration: 90, location: '' }, { you: 'Lan', me: 'anh' }); assert.ok(t.includes('Nội dung: hạn mức')); assert.ok(t.includes('09 giờ 00, thứ Sáu, ngày 25/12/2026, khoảng 90 phút')); assert.ok(t.includes('Địa điểm: ……')); assert.ok(M.inviteMeet({ title: 'Họp giao ban', date: '2026-12-28', time: '08:30' }).startsWith('Kính mời anh/chị dự cuộc họp giao ban:'));
    const a = M.agendaText({ title: 'Họp giao ban', date: '2026-12-28', time: '08:30' }, { left: [{ title: 'Nộp báo cáo', assignee: 'Lan', dueDate: '2026-12-20' }], open: ['Ngày khai trương'], prev: '2026-12-21', today: '2026-12-23' }); assert.ok(a.includes('1. Rà soát việc từ cuộc họp ngày 21/12')); assert.ok(a.includes('Lan: Nộp báo cáo, hạn 20/12 (trễ)')); assert.ok(a.includes('4. Kết luận và phân công'));
});
const REC = [{ id: 'r1', title: 'Họp tín dụng', date: '2026-12-22', names: { 0: 'Lan', 1: 'Minh' }, turns: [{ t: 10, s: 0, x: 'Hạn mức quý này còn 15 phần trăm' }, { t: 30, s: 1, x: 'Tôi thấy lãi suất hơi cao' }, { t: 50, s: 0, x: 'Lãi suất thì để tuần sau' }] }, { id: 'r2', title: 'Giao ban', date: '2026-12-15', names: {}, turns: [{ t: 5, s: 0, x: 'nợ xấu tăng' }] }];
test('tìm lượt nói trong bản ghi âm', () => {
    assert.deepEqual(M.searchTurns(REC, { who: 'Lan', topic: 'hạn mức' }).map(h => h.turn.t), [10]); assert.deepEqual(M.searchTurns(REC, { topic: 'lãi suất' }).map(h => [h.who, h.turn.t]), [['Minh', 30], ['Lan', 50]]); assert.deepEqual(M.searchTurns(REC, { topic: 'nợ xấu' }).map(h => h.rec.id), ['r2']); assert.deepEqual(M.searchTurns(REC, { topic: 'tỷ giá' }), []); assert.equal(M.searchTurns(REC, { who: 'Nguyễn Thị Lan' }).length, 2);
});
test('hiểu câu nói về cuộc họp', () => {
    const d = t => u(t)?.do; for (const [t, k] of [['ghi vào biên bản: chốt lãi suất 8%', 'jot'], ['note họp: khách hỏi phí', 'jot'], ['ghi nhanh cuộc họp', 'desk'], ['bắt đầu ghi biên bản', 'desk'], ['xuất biên bản họp hôm qua ra word', 'word'], ['làm biên bản đúng mẫu họp sáng nay', 'word'], ['gửi kết quả họp cho Minh', 'send'], ['mở biên bản gần nhất', 'open'], ['tuần này họp chốt những gì', 'digest'], ['tổng hợp các cuộc họp tuần trước', 'digest'], ['họp hôm qua ai được giao gì', 'jobs'], ['cuộc họp hôm qua Lan nói gì về hạn mức', 'said'], ['cuộc họp nào bàn về nợ xấu', 'said'], ['tóm tắt cuộc họp vừa rồi', 'sum'], ['lần trước họp với Minh nói gì', 'sum'], ['cuộc họp gần nhất nói về cái gì', 'sum'], ['soạn chương trình họp giao ban', 'agenda'], ['soạn thư mời họp thứ sáu 9 giờ', 'invite'], ['mời Lan và Minh họp 9 giờ sáng mai', 'invite'], ['mời cả phòng họp 9 giờ mai', 'invite']]) assert.equal(d(t), k, t);
    assert.deepEqual([u('cuộc họp hôm qua Lan nói gì về hạn mức').who, u('cuộc họp hôm qua Lan nói gì về hạn mức').topic, u('cuộc họp hôm qua Lan nói gì về hạn mức').when.from], ['Lan', 'hạn mức', '2026-12-22']); assert.equal(u('họp hôm qua giao Lan việc gì').who, 'Nguyễn Thị Lan'); assert.equal(u('gửi biên bản họp lần trước').who, '', '"lần" không phải Lan');
    const w = u('biên bản họp tuần trước').when; assert.deepEqual([w.from, w.to], ['2026-12-14', '2026-12-20']);
});
test('không giành câu của phần khác', () => { for (const t of ['ghi biên bản họp hôm qua', 'đọc biên bản', 'biên bản họp từ file ghi âm', 'đặt lịch họp với Lan mai 9 giờ', 'họp hôm qua chốt gì', 'tuần này có lịch họp gì', 'tuần này anh họp bao nhiêu tiếng', 'nhắc anh gửi biên bản họp thứ sáu', 'tìm biên bản về hạn mức', 'em nói gì về thời tiết', 'giao Lan viết biên bản họp', 'chuẩn bị họp với Lan', 'cách viết biên bản họp cho đúng', 'soạn email xin lỗi khách vì họp muộn', 'viết bài phát biểu khai mạc hội nghị khách hàng', 'tin tức nói gì về lãi suất hôm nay', 'tóm tắt nội dung tài liệu này', 'mời khách uống cà phê']) assert.equal(u(t), null, t); });
test('câu nói thường ngày của phần xếp lịch và nhắc việc', () => {
    const T = require('../js/sched.js'), L = require('../js/local.js'), N = require('../js/nudge.js'), c = { ...ctx, people: ['Lan', 'Minh'] };
    assert.deepEqual(L.understand('báo anh trước cuộc họp với Minh 30 phút', c).patch, { remind: [30] }); assert.equal(L.understand('ngày mai nhớ hỏi Lan báo cáo dư nợ', c).act.title, 'Hỏi Lan báo cáo dư nợ'); assert.equal(L.understand('hôm nay nhớ nhà quá', c), null);
    const w = L.understand('mỗi thứ hai nhắc anh gửi báo cáo tuần', c).act; assert.deepEqual([w.title, w.repeat], ['Gửi báo cáo tuần', 'weekly']); assert.deepEqual(L.understand('cuộc họp với Minh lùi thêm 1 tiếng', c).shift, { minutes: 60 }); assert.equal(L.understand('hết giờ làm nhắc anh ghé siêu thị', c).act.deadline, '17:30');
    assert.equal(T.understand('dồn hết họp ngày mai sang thứ hai', c).day, '2026-12-28'); assert.equal(T.understand('xếp việc hôm nay cho hợp lý', c).do, 'plan'); assert.equal(T.understand('anh đi muộn 20 phút lùi hết lịch lại', c).by, 20); assert.equal(T.understand('sáng thứ sáu anh bận, đừng xếp gì', c).rule.date, '2026-12-25');
    assert.equal(N.understand('để lát nhắc lại đi', c).do, 'snooze'); assert.equal(N.understand('còn việc gì chưa xong hôm nay', c).do, 'due');
});
