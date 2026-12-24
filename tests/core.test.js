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
test('v6.8: lỗi khóa AI được nói rõ lý do', () => {
    const x = (m, detail = '', o = {}) => C.explainAIError(Object.assign(new Error(m), { detail, ...o }), { model: 'gemini-x' }), s = (...a) => x(...a).short;
    assert.equal(s('HTTP 400', 'API key not valid. Please pass a valid API key.'), 'Khóa sai'); assert.match(x('HTTP 401', 'Request had invalid authentication credentials.').help, /1 phút/);
    assert.equal(s('HTTP 403', 'Your API key was reported as leaked. Please use another API key.'), 'Khóa đã bị khóa'); assert.equal(s('HTTP 403', 'Requests from referer https://a.b are blocked.'), 'Khóa bị giới hạn trang');
    assert.equal(s('HTTP 403', 'Generative Language API has not been used in project 1 before or it is disabled.'), 'Dự án chưa bật Gemini'); assert.equal(s('HTTP 400', 'User location is not supported for the API use.'), 'Google chặn vùng này');
    const V = x('HTTP 403', 'Project 123456789012 must be verified before it can use the Gemini API Free tier. Verify the project at https://aistudio.google.com/verify?project=123456789012, or set up billing at https://aistudio.google.com/billing to use the paid tier instead.');
    assert.equal(V.short, 'Google cần xác minh'); assert.equal(V.link.href, 'https://aistudio.google.com/verify?project=123456789012'); assert.match(x('HTTP 403', 'must be verified at https://evil.example/verify').link.href, /^https:\/\/aistudio\.google\.com\/projects$/);
    assert.equal(s('HTTP 403', 'The Gemini API free tier is not available for this project. To use the Gemini API, please set up billing to upgrade to the paid tier.'), 'Không có gói miễn phí'); assert.match(x('HTTP 403', 'Lý do lạ').help, /Lý do lạ/);
    assert.match(x('HTTP 429', 'quota', { daily: true }).help, /hôm nay/); assert.equal(s('HTTP 404'), 'Sai tên model'); assert.equal(s('HTTP 503'), 'Gemini đang bận'); assert.equal(s('OFFLINE'), 'Mất mạng'); assert.equal(s('Failed to fetch'), 'Không gọi được'); assert.match(x('HTTP 400', 'Lạ').help, /Lạ/);
    const good = ['AIza' + 'a'.repeat(35), 'AQ.' + 'Ab8-_'.repeat(10)]; for (const k of good) assert.equal(C.keyLooksWrong(k, true), '', k);
    for (const k of ['123-abc.apps.googleusercontent.com', 'AIza•••••••••••••••••••••••••••••••••', 'AQ.Ab8RN...' + 'x'.repeat(30), 'AIzaNgan', 'https://aistudio.google.com/apikey']) assert.notEqual(C.keyLooksWrong(k, true), '', k);
});
test('v8.3: giờ đọc bằng chữ', () => {
    for (const [t, w] of [['mười ba giờ', '13:00'], ['hai mươi giờ', '20:00'], ['mười lăm giờ', '15:00'], ['hai giờ ba mươi', '02:30'], ['tám giờ ba mươi tối', '20:30'], ['hai giờ bốn lăm chiều', '14:45'], ['trước mười bảy giờ ba mươi', '17:30'], ['hai mươi mốt giờ', '21:00'], ['bốn giờ năm phút', '04:05'],
        ['chín giờ rưỡi', '09:30'], ['chín giờ kém mười lăm', '08:45'], ['mười hai giờ', '12:00'], ['thứ hai mười giờ', '10:00'], ['thứ ba hai giờ chiều', '14:00'], ['12 giờ đêm', '00:00'], ['12 giờ tối', ''], ['hai mươi tư giờ', ''], ['trong hai mươi tư giờ', ''], ['3 giờ 10 người', '03:00'], ['3 giờ hai người', '03:00'], ['3 giờ 15 chiều', '15:15'], ['8h30', '08:30']]) assert.equal(C.timeInText(t), w, t);
    assert.equal(C.parseTime('mười ba giờ'), '13:00'); assert.equal(C.parseTime('2026-12-25T14:05'), '14:05');
});
