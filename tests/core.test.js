const test = require('node:test'), assert = require('node:assert');
const C = require('../js/core.js');
// Tên công ty, người trong bộ câu này đều là ví dụ bịa để kiểm thử.
const SECRET = ['Gọi anh Tuấn Công ty Vidu Xyz về khoản nợ quá hạn', 'Họp Vidu Xyz về hồ sơ tín dụng dự án A', 'Giải chấp tài sản đảm bảo cho công ty Vidu Xyz',
    'Thẩm định dự án khu đô thị B', 'Trình hội đồng tín dụng hồ sơ Công ty Vidu Xyz', 'Công ty Vidu Xyz chuyển nhóm 3, làm việc lại', 'Cho Vidu Xyz vay thêm năm trăm tỉ',
    'Khách Nguyễn Văn B vay 2 tỉ mua nhà', 'Cấp room tín dụng 500 tỏi cho Vidu Xyz', 'Đi định giá lô đất của bà Lan', 'Ký hợp đồng tín dụng với Công ty Vidu Xyz',
    'Căn cước anh Bình 001 085 012 345', 'Tài khoản 0801 2345 6789 của khách', 'Xử lý nợ xấu Công ty Thép', 'Báo cáo đề xuất Vidu Xyz gửi trước thứ sáu',
    'Đôn đốc Công ty Vidu Xyz trả lãi tháng 12', 'Bảo lãnh thanh toán cho nhà thầu', 'Phát hành L/C cho công ty C', 'Tơ trình công ty Vidu Xyz', 'to trinh han muc cong ty vidu',
    'Rút hồ sơ vay vốn Vidu Xyz', 'Giải ngân đợt 2', 'Dư nợ Vidu Xyz còn 120 tỷ', 'Tra CIC anh Bình', 'MST 0101234567 của Vidu Xyz', 'Vay 300 tr mua xe cho anh Nam',
    'TSBĐ của khách', 'kiểm tra tsbđ', 'chuyển hai mươi tỷ', 'duyệt 20 tỉ', 'Tài sản bảo đảm lô 5', 'Tờ trình Vidu Xyz'];
const PLAIN = ['Đóng học phí cho con 5 triệu', 'Mua điện thoại 20 triệu', 'Nộp tiền điện 1,2 triệu', 'Gọi 0912345678 giao hàng', 'Đi 3 trường tham quan', 'Đăng ký 2 trận bóng đá', 'Mua 3 trái dừa',
    'quà sinh nhật', 'đón con 5 giờ', 'giao ban phòng', 'vé máy bay 25-12-2026', 'sửa điều hòa', 'khám răng 9 giờ', '2 trang báo cáo', 'Họp phụ huynh 3 trường', 'mua 5 tấn gạo', 'Tập thể dục nhóm bạn', 'Nhóm 2 bạn đi ăn trưa', 'Trồng 10 cây xanh'];
for (const s of SECRET) test('che: ' + s, () => { assert.ok(C.isSensitive(s)); assert.ok(C.isSensitive(s.normalize('NFD'))); assert.ok(C.needsConfirm(s)); });
for (const s of PLAIN) test('không che: ' + s, () => assert.ok(!C.isSensitive(s)));
test('câu hỏi kiến thức chung không bị hỏi lại', () => {
    for (const s of ['hạn mức thẻ tín dụng là gì', 'Giải thích dư nợ giảm dần', 'lãi suất cho vay mua nhà hiện nay', 'quy định về bảo lãnh ngân hàng']) assert.ok(!C.needsConfirm(s), s);
    for (const s of ['Hạn mức của Công ty Vidu Xyz hiện nay', 'dư nợ 200 tỷ là gì']) assert.ok(C.needsConfirm(s), s);
});
test('che số rồi trả lại đúng số', () => {
    const m = C.createMasker(), src = 'CCCD 001 085 012 345, gọi 0912345678, ngày 2026-12-25, giá 1.200.000.000';
    const out = m.mask(src);
    assert.ok(!/085 012|0912345678/.test(out)); assert.match(out, /2026-12-25/); assert.match(out, /1\.200\.000\.000/);
    assert.equal(m.unmask(out), src); assert.equal(m.unmask('số SỐ_9'), 'số SỐ_9');
});
const T = { '3 giờ chiều': '15:00', '3h chiều': '15:00', '15h': '15:00', '15h30': '15:30', '15:30': '15:30', '15 giờ 30': '15:30', '15:30:00': '15:30', '9 giờ rưỡi': '09:30', '3 giờ rưỡi chiều': '15:30', '8 giờ tối': '20:00',
    '3 giờ kém 15 chiều': '14:45', '12 giờ trưa': '12:00', '1 giờ trưa': '13:00', '11 giờ trưa': '11:00', '12 giờ đêm': '00:00', '10 giờ đêm': '22:00', '7h sáng': '07:00', 'ba giờ chiều': '15:00', 'mười một giờ': '11:00', '3 PM': '15:00',
    '3h30 chiều': '15:30', '9': '09:00', '2026-12-23T15:00': '15:00', 'chiều': '', '25:00': '', '2 hồ sơ': '', '': '', '14h30 phút': '14:30' };
for (const [k, v] of Object.entries(T)) test('giờ: ' + k, () => assert.equal(C.parseTime(k), v));
const D = { 'trước 17h30': '17:30', '17:00': '17:00', '5 giờ chiều': '17:00', 'trong 48h': '', 'trong 2 giờ': '', 'sau 3h': '', '2 hồ sơ': '', 'sáng thứ sáu': '', '9h họp xong gửi': '09:00' };
for (const [k, v] of Object.entries(D)) test('giờ trong hạn: ' + k, () => assert.equal(C.timeInText(k), v));
test('ngày không có thật', () => { assert.ok(!C.validISODate('2026-02-31')); assert.ok(C.validISODate('2028-02-29')); });
