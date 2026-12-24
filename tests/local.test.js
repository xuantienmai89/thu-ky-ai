// Hiểu lệnh ngay trên máy (js/local.js). Chạy: node --test tests/local.test.js
const test = require('node:test'), assert = require('node:assert');
const L = require('../js/local.js');
const ctx = { today: '2026-12-23', now: '10:00', people: ['Lan', 'Hùng', 'Minh', 'Mai', 'Quỳnh Anh', 'Vidu Xyz'] };   // thứ Tư
const u = t => L.understand(t, ctx), W = t => { const r = L.when(t, ctx); return `${r.date.slice(5)} ${r.time} ${r.part}${r.dur ? ' ' + r.dur : ''}${r.bad ? ' ?' : ''} |${r.rest}`; };

test('ngày giờ tiếng Việt, số bằng chữ hay bằng số', () => {
    for (const [t, want] of [
        ['ba giờ chiều mai', '12-24 15:00 |'], ['3h30 chiều mai', '12-24 15:30 |'], ['chín rưỡi sáng mai', '12-24 09:30 |'], ['9 giờ 15 sáng thứ sáu', '12-25 09:15 |'], ['mười giờ kém mười lăm sáng mai', '12-24 09:45 |'],
        ['tối nay tám giờ', '12-23 20:00 tối |'], ['lúc 15:00 ngày 25/12', '12-25 15:00 |'], ['ngày hai mươi lăm tháng mười hai', '12-25  |'], ['ngày 5', '01-05  |'], ['ngày 20/11', '11-20  |'],
        ['chín giờ ba mươi sáng thứ hai tuần sau', '12-28 09:30 |'], ['thứ hai', '12-28  |'], ['thứ sáu tuần này', '12-25  |'], ['thứ tư', '12-23  |'], ['thứ tư tới', '12-30  |'], ['chủ nhật', '12-27  |'],
        ['ba ngày nữa', '12-26  |'], ['hai tiếng nữa', '12-23 12:00  |'], ['30 phút nữa', '12-23 10:30  |'], ['từ 2 giờ đến 4 giờ chiều mai', '12-24 14:00  120 |'], ['từ 9 giờ đến 10 giờ rưỡi sáng mai', '12-24 09:00  90 |'],
        ['chiều mai', '12-24  chiều |'], ['ngày kia', '12-25  |'], ['bốn giờ', ' 16:00 |'], ['mười sáu giờ', ' 16:00 |'], ['hai mươi giờ tối nay', '12-23 20:00 |'], ['12 giờ trưa mai', '12-24 12:00 |'], ['trong hai tiếng', '  120 |'.replace('  1', '  1')]
    ]) { const g = W(t).replace(/ (sáng|chiều|tối|trưa)(?= (?:\d+ )?\|)/, m => want.includes(m.trim()) ? m : ' '), n = x => x.replace(/\s+/g, ' ').trim(); assert.equal(n(g), n(want), t); }
});
test('ngày giờ mơ hồ thì không đoán', () => { for (const t of ['cuối tuần', 'tuần sau', 'mỗi thứ hai', 'mùng 5', 'cuối tháng', '25 giờ', 'ngày 31 tháng 2', 'thứ hai và thứ ba', 'thứ sáu sau', '3 giờ rồi 5 giờ', 'thứ hai tuần này']) assert.ok(L.when(t, ctx).bad, t); });
test('"mai" là tên người thì không thành ngày mai; "thứ ba" trong "lần thứ ba" không thành thứ Ba', () => {
    assert.equal(u('đặt lịch họp với Mai 3 giờ chiều thứ sáu').act.title, 'Họp với Mai'); assert.equal(u('đặt lịch họp với mai 3 giờ chiều mai').act.date, '2026-12-24');
    assert.equal(u('thêm việc đọc lại bản thảo lần thứ ba').act.dueDate, '');
});

test('đặt lịch, thêm việc, giao, hứa, ghi chú', () => {
    const ok = (t, o) => { const r = u(t); assert.ok(r && r.do === 'add', t + ' → ' + JSON.stringify(r)); for (const k in o) assert.equal(r.act[k], o[k], t + ' · ' + k); };
    ok('Đặt lịch họp với Lan ba giờ chiều mai', { type: 'create_event', title: 'Họp với Lan', date: '2026-12-24', time: '15:00', duration: 60 });
    ok('em ơi đặt giúp anh lịch khám răng 8 giờ sáng thứ bảy'.replace('đặt giúp anh', 'giúp anh đặt'), { title: 'Khám răng', date: '2026-12-26', time: '08:00' });
    ok('đặt lịch cà phê với Minh chín rưỡi sáng mai ở phố cổ nhé', { title: 'Cà phê với Minh', time: '09:30', location: 'Phố cổ' });
    ok('tạo cuộc họp dự án từ 2 giờ đến 4 giờ chiều mai tại phòng 2', { title: 'Họp dự án', time: '14:00', duration: 120, location: 'Phòng 2' });
    ok('đặt lịch với Lan 4 giờ chiều nay', { title: 'Hẹn với Lan', date: '2026-12-23', time: '16:00' });
    ok('thêm việc gọi thợ sửa ống nước sáng mai', { type: 'create_task', title: 'Gọi thợ sửa ống nước', dueDate: '2026-12-24', deadline: '09:00' });
    ok('nhắc anh mua thuốc tối nay tám giờ', { type: 'create_task', title: 'Mua thuốc', dueDate: '2026-12-23', deadline: '20:00' });
    ok('nhắc tôi 30 phút nữa gọi cho mẹ', { title: 'Gọi cho mẹ', deadline: '10:30' }); ok('nhắc anh 9 giờ gọi điện cho bố', { dueDate: '2026-12-24', deadline: '09:00' });
    ok('thêm việc mua sữa và bánh', { title: 'Mua sữa và bánh', dueDate: '' }); ok('thêm việc đi chợ', { title: 'Đi chợ' });
    ok('giao cho Hùng làm báo cáo tuần hạn thứ sáu', { type: 'create_delegation', assignee: 'Hùng', title: 'Làm báo cáo tuần', dueDate: '2026-12-25' });
    ok('nhờ chị Lan đặt phòng họp trước 5 giờ chiều mai', { assignee: 'Lan', title: 'Đặt phòng họp', dueDate: '2026-12-24', content: 'Trước 17:00' }); ok('giao việc cho Quỳnh Anh kiểm tra số liệu', { assignee: 'Quỳnh Anh', title: 'Kiểm tra số liệu' });
    ok('anh hứa gửi Minh tài liệu thứ năm', { type: 'create_task', promisedTo: 'Minh', title: 'Gửi tài liệu', dueDate: '2026-12-24' });
    ok('anh vừa hứa với Lan là sẽ xem lại hợp đồng mẫu ngày kia', { promisedTo: 'Lan', title: 'Xem lại hợp đồng mẫu', dueDate: '2026-12-25' });
    ok('tôi hứa gửi bản kế hoạch cho Hùng', { promisedTo: 'Hùng', title: 'Gửi bản kế hoạch' }); ok('anh hứa gọi cho Lan chiều mai', { promisedTo: 'Lan', title: 'Gọi cho Lan' });
    ok('ghi chú ý tưởng làm video về đầu tư', { type: 'create_note', content: 'Ý tưởng làm video về đầu tư' });
});
test('câu lắt léo hay gặp', () => {
    const a = t => { const r = u(t); return r?.act ? [r.act.type.slice(7), r.act.title, r.act.assignee || r.act.promisedTo || '', (r.act.date || r.act.dueDate || '').slice(5), r.act.time || r.act.deadline || ''].join('|') : null; };
    for (const [t, want] of [['nhắc anh mai họp phụ huynh cho con lúc 7 giờ tối', 'task|Họp phụ huynh cho con||12-24|19:00'], ['nhắc anh mười hai giờ đêm nay xem bóng đá', 'task|Xem bóng đá||12-24|00:00'], ['đặt lịch tập gym từ sáu đến bảy giờ sáng mai', 'event|Tập gym||12-24|06:00'], ['thêm việc giao cho Hùng gửi số liệu', 'delegation|Gửi số liệu|Hùng||'],
        ['anh hứa với Mai mai gửi file', 'task|Gửi file|Mai|12-24|'], ['nhắc anh ăn trưa với mẹ ngày mai', 'task|Ăn trưa với mẹ||12-24|'], ['thêm việc nộp thuế trước 31/1', 'task|Nộp thuế||01-31|'], ['đặt lịch đi khám với bác sĩ Nam 2 giờ chiều thứ hai tuần sau ở bệnh viện Bạch Mai', 'event|Đi khám với bác sĩ Nam||12-28|14:00']]) assert.equal(a(t), want, t);
    const near = u('nhắc anh trước cuộc họp với Lan 15 phút'); assert.deepEqual([near.do, near.q, near.kinds, near.patch], ['edit', 'họp với Lan', ['E'], { remind: [15] }]);
    for (const t of ['thêm việc đọc xong cuốn sách trong 3 ngày', 'hủy lịch họp với Lan chiều mai và báo cho Lan', 'giao cho Lan và Hùng chuẩn bị tài liệu', 'em có rảnh không', 'đặt lịch họp với Lan 3 giờ chiều qua', 'thêm việc cho Lan gửi báo giá', 'nhắc tôi việc hôm qua']) assert.equal(u(t), null, t + ' → ' + JSON.stringify(u(t)));
});
test('sửa, xong, xóa', () => {
    const e = (t, o) => { const r = u(t); assert.ok(r, t); assert.partialDeepStrictEqual ? assert.partialDeepStrictEqual(r, o, t) : assert.deepEqual({ ...r, ...o }, r, t); };
    e('dời cuộc họp với Lan sang bốn giờ', { do: 'edit', type: 'update', kinds: ['E'], q: 'họp với Lan', patch: { date: '', time: '16:00', saidPart: false } });
    e('đổi lịch khám răng sang sáng thứ hai tuần sau', { q: 'khám răng', patch: { date: '2026-12-28', time: 'part:sáng', saidPart: false } }); e('chuyển việc đóng học phí sang ngày mai', { kinds: ['T', 'D'], q: 'đóng học phí', patch: { date: '2026-12-24', time: '', saidPart: false } });
    e('dời cuộc họp chiều mai sang thứ sáu', { q: 'họp', at: { date: '2026-12-24', time: '', part: 'chiều' } }); e('lùi cuộc họp với Lan 30 phút', { shift: { minutes: 30 } }); e('dời việc mua hoa thêm hai ngày', { shift: { days: 2 } });
    e('dời hết việc hôm nay sang mai', { do: 'all', type: 'update', date: '2026-12-23', to: '2026-12-24' }); e('đánh dấu xong hết việc hôm nay', { do: 'all', type: 'complete', date: '2026-12-23' });
    e('việc gọi thợ sửa điều hòa xong rồi', { type: 'complete', q: 'gọi thợ sửa điều hòa' }); e('xong việc mua hoa rồi', { type: 'complete', q: 'mua hoa' }); e('Lan nộp báo cáo xong rồi', { type: 'complete', q: 'Lan nộp báo cáo' });
    e('xóa việc mua quà sinh nhật mẹ', { type: 'delete', kinds: ['T', 'D'], q: 'mua quà sinh nhật mẹ' }); e('hủy lịch họp với Minh thứ sáu', { type: 'delete', kinds: ['E'], q: 'họp với Minh' });
});
test('câu hỏi về lịch và việc', () => {
    const q = (t, o) => assert.deepEqual(u(t), { do: 'ask', ...o }, t);
    q('tuần này có những cuộc họp nào', { q: 'week', next: false }); q('tuần sau anh có lịch gì', { q: 'week', next: true }); q('chiều mai anh rảnh lúc nào', { q: 'free', date: '2026-12-24', part: 'chiều', time: '' }); q('anh rảnh lúc nào', { q: 'free', date: '', part: '', time: '' });
    q('thứ sáu anh có bận không', { q: 'day', date: '2026-12-25', part: '' }); q('chiều mai có lịch gì không', { q: 'day', date: '2026-12-24', part: 'chiều' }); q('việc nào đang quá hạn', { q: 'overdue' }); q('còn bao nhiêu việc chưa xong', { q: 'count' });
    q('cuộc họp tiếp theo mấy giờ', { q: 'next' }); q('ai đang trễ việc', { q: 'late' }); q('mấy giờ rồi', { q: 'clock' }); q('hôm nay thứ mấy', { q: 'date', date: '2026-12-23' }); q('số điện thoại của Lan', { q: 'phone', who: 'Lan' }); q('tìm ghi chú về dự án 3', { q: 'find', what: 'dự án 3' });
});
test('không chắc thì nhường AI', () => {
    for (const t of ['giao Lan gọi khách mỗi thứ hai', 'đặt lịch họp với Lan 3 giờ chiều mai và nhắc anh mua hoa', 'giao cho Tuấn hồ sơ Minh Phát', 'anh hứa gửi Tuấn tài liệu', 'đặt vé máy bay đi Đà Nẵng', 'họp với Lan có cần chuẩn bị gì không', 'dời cuộc họp với Lan', 'dời sang tuần sau', 'dời cuộc họp với Lan sang chỗ khác', 'xong rồi', 'việc này chưa xong', 'bài này sắp xong rồi', 'chuyển khoản cho Lan ngày mai', 'chuyển cho Lan sang ngày mai',
        'thời tiết hôm nay thế nào', 'giá vàng hôm nay', 'soạn tin xin lỗi Lan vì trễ hẹn', 'dịch câu này sang tiếng Anh', 'hôm nay ăn gì', 'thứ sáu đi đâu chơi', 'mai mưa không', 'nhắc anh việc gì ấy nhỉ', 'nếu mai mưa thì hủy lịch đá bóng', 'đừng nhắc anh nữa', 'nhắc Hùng nộp báo cáo', 'thêm việc', 'nợ xấu là gì', 'số nào đẹp', 'anh muốn hỏi về lịch sử', 'tuần này thị trường thế nào', 'ngày mai VN-Index có tăng không', 'họp Fed tuần này kết luận gì', 'xóa việc thì làm thế nào', 'đổi tên việc mua hoa thành mua hồng', 'xem ghi chú nào mới nhất', 'ghi chú về cuộc họp', 'hủy', 'hôm nay']) assert.equal(u(t), null, t + ' → ' + JSON.stringify(u(t)));
});

test('nghe na ná: sửa tên đúng chỗ, không đụng chỗ khác', () => {
    const P = ['Lan', 'Hùng', 'Trâm', 'Khuê', 'Bảo'], f = t => L.fixNames(t, P);
    for (const [a, b, sure] of [['vùng còn nợ gì', 'Hùng còn nợ gì', false], ['anh hứa gửi làn tài liệu thứ năm', 'anh hứa gửi Lan tài liệu thứ năm', true], ['anh hứa gửi trầm tài liệu', 'anh hứa gửi Trâm tài liệu', true], ['đặt lịch họp với lan ba giờ chiều mai', 'đặt lịch họp với Lan ba giờ chiều mai', true], ['giao cho chị khuê làm báo cáo', 'giao cho chị Khuê làm báo cáo', true]]) assert.deepEqual(f(a), { text: b, sure }, a);
    for (const t of ['anh còn nợ ai gì', 'nhắc anh mua hoa', 'họp với khách hàng lúc 3 giờ', 'mua hoa cho mẹ', 'nhờ em xem giúp']) assert.equal(f(t).text, t, t);
});
test('nghe na ná: khớp câu lệnh, chưa chắc thì hỏi, câu đã hiểu thì giữ nguyên', () => {
    const o = { people: ['Lan', 'Hùng'], known: t => !!u(t) }, f = t => L.fixHeard(t, o);
    assert.deepEqual(f('Giao bản'), { text: 'Giao ban', ask: false, was: 'Giao bản' }); assert.equal(f('Chuẩn bị học').text, 'Chuẩn bị họp'); assert.equal(f('hoàn tát').ask, true); assert.deepEqual([f('cho bạn').text, f('cho bạn').ask], ['Giao ban', true]);
    assert.equal(f('rời cuộc họp với lan sang bốn giờ').text, 'dời cuộc họp với Lan sang bốn giờ'); assert.equal(f('rời cuộc họp với lan xăng bốn giờ').text, 'dời cuộc họp với Lan sang bốn giờ'); assert.equal(f('hủy lịch học với lan thứ sáu').text, 'hủy lịch họp với Lan thứ sáu');
    assert.equal(f('giao cho làng làm báo cáo tuần').ask, true);
    for (const t of ['cảm ơn em', 'thôi khỏi', 'trời mưa không', 'anh đói rồi', 'kể chuyện cười đi', 'giá vàng hôm nay thế nào', 'mua hai cân thịt bò', 'hôm nay ăn gì', 'đặt lịch học đàn cho con thứ bảy']) assert.equal(f(t).text, t, t);
});
test('bộ nghe rơi mất tên: không tự điền bừa', () => { for (const t of ['đặt lịch họp với ba giờ chiều mai', 'dời cuộc họp với sang bốn giờ', 'anh hứa gửi thứ năm']) assert.equal(u(t), null, t + JSON.stringify(u(t))); });

test('đặt lịch thiếu giờ thì hỏi lại, rồi nhận câu trả lời', () => {
    const r = u('Đặt lịch sáng mai đi ăn sáng với thầy đụ'); assert.equal(r.do, 'slot'); assert.deepEqual([r.act.date, r.act.time, r.part, r.act.title], ['2026-12-24', '', 'sáng', 'Đi ăn sáng với thầy đụ']);
    const s = (t, p = 'sáng') => L.slotFill(t, p, ctx)?.time;
    for (const [t, p, want] of [['7 giờ', 'sáng', '07:00'], ['bảy rưỡi', 'sáng', '07:30'], ['tám', 'sáng', '08:00'], ['lúc 7 giờ nhé', 'sáng', '07:00'], ['7 giờ', 'tối', '19:00'], ['3 giờ chiều', '', '15:00'], ['khoảng 9 giờ 15', '', '09:15']]) assert.equal(s(t, p), want, t + ' ' + p);
    for (const t of ['hôm nay có lịch gì', 'thôi', 'xóa lịch 7 giờ', 'cuối tuần', '7 giờ họp với Lan']) assert.equal(s(t), undefined, t);
    const miss = t => { const x = u(t); return [x.do, x.act.date, x.act.time, !!x.late].join(); };
    assert.equal(miss('đặt lịch họp với Lan'), 'slot,,,false'); assert.equal(miss('đặt lịch họp với Lan chiều mai'), 'slot,2026-12-24,,false'); assert.equal(miss('đặt lịch họp với Lan 9 giờ sáng nay'), 'slot,2026-12-23,,true');
    assert.deepEqual([L.slotFill('9 giờ sáng thứ sáu', '', ctx).date, L.slotFill('sáng mai', '', ctx).date], ['2026-12-25', '2026-12-24']);
});
test('v6.2: "đặt lịch cho anh…" hiểu trên máy, bữa ăn không bị cắt tên', () => {
    const L = require('../js/local.js'), c = { today: '2026-12-23', now: '20:05', people: ['Lan'] }, u = t => { const r = L.understand(t, c); return r && [r.do, r.act.title, r.act.date, r.act.time].join('|'); };
    assert.equal(u('Đặt lịch cho anh bảy giờ bốn mươi lăm ngày mai ăn sáng'), 'add|Ăn sáng|2026-12-24|07:45');
    assert.equal(u('đặt lịch cho anh ăn sáng lúc 7 giờ 45 ngày mai'), 'add|Ăn sáng|2026-12-24|07:45');
    assert.equal(u('đặt lịch ăn tối với Lan 7 giờ mai'), 'add|Ăn tối với Lan|2026-12-24|19:00');
    assert.equal(u('đặt lịch ăn sáng mai 7 giờ'), 'add|Ăn sáng|2026-12-24|07:00');
    assert.equal(u('đặt lịch cho anh ăn sáng với thầy đụ ngày mai'), 'slot|Ăn sáng với thầy đụ|2026-12-24|');
    assert.equal(u('đặt lịch cho anh Hùng 7 giờ mai họp'), null); assert.equal(u('đặt lịch cho anh lan 7 giờ mai họp'), null);
});
test('v6.2: lọc suy luận AI ghi lẫn vào tên, lấy lại ngày giờ', () => {
    const L = require('../js/local.js'), c = { today: '2026-12-23', now: '20:05', people: [] };
    const bad = "Ăn sáng cùng thầy Đụ / Ăn sáng ngày mai (24/12 lúc 07:45 - 60 phút)? Sếp nói: 'Đặt lịch cho anh' → Lấy title là Ăn sáng. Title: Ăn sáng. Date: 2026-12-24, Time: 07:45, Duration: 60.";
    assert.equal(L.cleanTitle(bad), 'Ăn sáng'); assert.equal(L.cleanTitle(bad.split(' Title: ')[0]), 'Ăn sáng cùng thầy Đụ');
    for (const t of ['Họp: rà soát hồ sơ (vòng 2) / thẩm định', 'Bay HN → SG', 'Update website']) assert.equal(L.cleanTitle(t), t);
    const r = (t, x = {}) => { const a = L.repairEvent({ type: 'create_event', title: bad, ...x }, t, c); return `${a.title}|${a.date}|${a.time}`; };
    assert.equal(r('ừ đặt đi em'), 'Ăn sáng|2026-12-24|07:45'); assert.equal(r('mai 8 giờ sáng nhé'), 'Ăn sáng|2026-12-24|08:00', 'lời Sếp thắng'); assert.equal(r('x', { date: '2026-12-25', time: '09:00' }), 'Ăn sáng|2026-12-25|09:00');
});
test('v6.3: giờ nói tắt không bao giờ thành giờ khác hay lọt vào tên', () => {
    const L = require('../js/local.js'), c = { today: '2026-12-23', now: '20:05', people: [] }, u = t => { const r = L.understand(t, c); return r && `${r.act.title}|${r.act.date}|${r.act.time}`; };
    assert.equal(u('Đặt lịch bảy giờ bốn lăm ngày mai ăn sáng'), 'Ăn sáng|2026-12-24|07:45');
    assert.equal(u('đặt lịch bảy giờ không năm ngày mai ăn sáng'), 'Ăn sáng|2026-12-24|07:05');
    assert.equal(u('đặt lịch họp chi nhánh thứ hai ba giờ chiều'), 'Họp chi nhánh|2026-12-28|15:00');
    assert.equal(u('đặt lịch họp chi nhánh thứ hai mười giờ'), 'Họp chi nhánh|2026-12-28|10:00');
    for (const t of ['đặt lịch bảy giờ bốn hai ngày mai ăn sáng', 'đặt lịch họp 7 giờ 24/12', 'đặt lịch ngày mai 7 giờ 5 người ăn sáng']) assert.equal(u(t), null, t);
    const D = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
    for (let h = 1; h <= 12; h++) for (let m = 1; m < 60; m++) { const t = Math.floor(m / 10), x = m % 10, say = !t ? `không ${D[x]}` : t === 1 ? `mười ${x === 5 ? 'lăm' : x ? D[x] : ''}`.trim() : `${D[t]} mươi ${x === 5 ? 'lăm' : x === 1 ? 'mốt' : x ? D[x] : ''}`.trim(), r = L.understand(`đặt lịch ${h} giờ ${say} ngày mai họp chi nhánh`, c); const [a, b] = r.act.time.split(':').map(Number); assert.equal((a * 60 + b) % 720, (h * 60 + m) % 720, `${h} giờ ${say}`); assert.equal(r.act.title, 'Họp chi nhánh'); }
});
test('v6.3: chữa giờ ngay sau khi đặt; AI đổi tên mà quên đổi giờ thì sửa theo lời Sếp', () => {
    const L = require('../js/local.js'), c = { today: '2026-12-23', now: '20:05', people: [] }, t = x => L.amend(x, '07:00', c)?.time;
    for (const x of ['không, 7 giờ 45 cơ', 'bảy giờ bốn lăm chứ', 'sửa lại thành bảy giờ bốn lăm', 'không phải 7 giờ mà là 7 giờ 45']) assert.equal(t(x), '07:45', x);
    for (const x of ['8 giờ', 'sai rồi', 'mai 8 giờ họp', 'không, 8 giờ được không']) assert.equal(t(x), undefined, x);
    const fix = (a, said, reply) => { const r = L.repairTime(a, '07:00', said, reply, c); return `${r.title || ''}|${r.time || ''}`; };
    assert.equal(fix({ title: 'Ăn sáng lúc 7:45' }, 'bảy giờ bốn lăm cơ mà', 'em sửa thành 7 giờ 45 rồi ạ'), 'Ăn sáng|07:45');
    assert.equal(fix({ time: '07:00' }, 'anh nói bảy giờ bốn lăm', 'em sửa từ 7 giờ sang 7 giờ 45'), '|07:45');
    assert.equal(fix({ title: 'Ăn sáng với Lan' }, 'đổi tên thành ăn sáng với Lan', 'em đổi tên rồi ạ'), 'Ăn sáng với Lan|');
    const s = require('../js/scout.js'); assert.match(s.scan({ events: [{ id: 'a', title: 'Ăn sáng lúc 7:45', date: '2026-12-24', time: '07:00', duration: 60 }], date: '2026-12-23', now: '20:00' })[0].text, /tên ghi 7:45 nhưng lại đặt lúc 07:00/);
});
test('v6.4: ngày AI nói có khớp ngày đã ghi không', () => {
    const L = require('../js/local.js'), c = { today: '2026-12-23', now: '20:05', people: [] }, s = (t, d) => L.saysDay(t, d, c);   // 23/12/2026 là thứ tư
    assert.equal(s('Em ghi việc hạn thứ sáu rồi ạ', '2026-12-25'), true); assert.equal(s('Em ghi việc hạn thứ sáu rồi ạ', '2026-12-24'), false);
    assert.equal(s('hạn ngày mai ạ', '2026-12-24'), true); assert.equal(s('hạn 25/12 ạ', '2026-12-24'), false); assert.equal(s('hạn ngày 25 tháng 12', '2026-12-25'), true);
    assert.equal(s('Dạ em ghi rồi ạ', '2026-12-24'), null); assert.equal(s('Em ghi rồi, hôm nay Sếp nghỉ ngơi. Em sẽ nhắc Sếp sáng mai.', '2026-12-23'), true);
    assert.equal(s('Em ghi rồi ạ. Sáng mai em nhắc Sếp.', '2026-12-25'), null, 'câu nói lúc nhắc không phải hạn');
});
test('v6.4: AI bỏ sót hạn mà Sếp và AI cùng nói thì điền; hai bên khác nhau thì để nguyên', () => {
    const L = require('../js/local.js'), c = { today: '2026-12-23', now: '20:05', people: [] }, d = (a, rec, said, reply) => { const r = L.repairDue(a, rec, said, reply, c); return `${r.dueDate || ''}|${r.deadline || r.content || ''}`; };
    assert.equal(d({ type: 'create_task', title: 'Nộp báo cáo' }, null, 'nhắc anh nộp báo cáo thứ sáu', 'em ghi việc hạn thứ sáu rồi ạ'), '2026-12-25|');
    assert.equal(d({ type: 'create_task', title: 'Nộp báo cáo', dueDate: '2026-12-24' }, null, 'nộp báo cáo thứ sáu nhé', 'em ghi hạn thứ sáu ạ'), '2026-12-25|');
    assert.equal(d({ type: 'create_task', title: 'Gọi Lan', dueDate: '2026-12-24' }, null, 'mai 3 giờ chiều gọi Lan', 'em nhắc Sếp gọi lúc 3 giờ chiều mai'), '2026-12-24|15:00');
    assert.equal(d({ type: 'create_task', title: 'Nộp báo cáo', dueDate: '2026-12-24' }, null, 'nộp báo cáo', 'em ghi hạn thứ sáu ạ'), '2026-12-24|', 'Sếp không nói ngày: không tự sửa');
    assert.equal(d({ type: 'update', title: 'Nộp báo cáo quý' }, { k: 'T', dueDate: '2026-12-24' }, 'dời sang thứ sáu', 'em dời sang thứ sáu rồi ạ'), '2026-12-25|');
});
test('v6.4: tin cần theo dõi chỉ là lịch Google có thẻ tin hoặc để Rảnh; Sếp chọn thì thắng', () => {
    const { isNews, newsKey } = require('../js/core.js'), g = (title, x = {}) => ({ id: 'g1', title, gext: { link: '', ...x } });
    for (const t of ['[Vĩ mô] Mỹ công bố GDP quý 3', '[VĨ MÔ] Fed họp', '[Tin tức] CPI']) assert.equal(isNews(g(t)), true, t);
    for (const t of ['Họp ALCO', '[Họp] Giao ban', '[Gấp] Gặp khách', 'Vĩ mô: họp nhóm']) assert.equal(isNews(g(t)), false, t);
    assert.equal(isNews(g('Sinh nhật Lan', { free: true })), true); assert.equal(isNews({ id: 'a', title: '[Vĩ mô] Sếp tự ghi' }), false, 'lịch của app không bao giờ là tin');
    const e = g('[Vĩ mô] GDP'); assert.equal(isNews(e, { [newsKey(e)]: false }), false); const m = g('Họp ALCO'); assert.equal(isNews(m, { [newsKey(m)]: true }), true);
});
test('v6.5: giao việc cho người chưa có trong danh bạ; chữ chỉ hạn không dính vào tên việc', () => {
    const L = require('../js/local.js'), u = (t, people = []) => { const r = L.understand(t, { today: '2026-12-23', now: '20:51', people }); return r?.act?.type === 'create_delegation' ? `${r.do}|${r.act.assignee}|${r.act.title}|${r.act.dueDate}` : null; };
    for (const p of [[], ['Lan']]) for (const t of ['Giao lan làm báo cáo thứ sáu nộp', 'Giao Lan làm báo cáo, thứ sáu nộp', 'giao cho Lan làm báo cáo thứ sáu phải xong', 'bảo lan làm báo cáo thứ sáu xong']) assert.equal(u(t, p), 'add|Lan|Làm báo cáo|2026-12-25', t);
    assert.equal(u('giao anh Tuấn Anh rà soát hợp đồng'), 'add|Tuấn Anh|Rà soát hợp đồng|'); assert.equal(u('giao Lan Anh làm báo cáo', ['Lan']), 'add|Lan Anh|Làm báo cáo|');
    assert.equal(u('giao Lan làm báo cáo', ['Nguyễn Thị Lan']), 'add|Nguyễn Thị Lan|Làm báo cáo|'); assert.equal(u('giao Lan làm báo cáo', ['Nguyễn Thị Lan', 'Chị Lan']), 'who|Lan|Làm báo cáo|');
    for (const t of ['giao anh làm báo cáo', 'giao chị ấy làm báo cáo', 'giao phòng kế toán làm báo cáo', 'giao hồ sơ làm sớm', 'giao ban chuẩn bị tài liệu', 'giao việc làm báo cáo thứ sáu', 'nhờ em soạn tin nhắn', 'giao lan với hùng làm báo cáo', 'bảo hiểm xe làm xong', 'bảo hành máy tính xong', 'giao lưu gặp khách hàng', 'giao dịch chuyển tiền', 'giao nhiệm vụ làm báo cáo cho Lan', 'giao mai làm báo cáo']) assert.equal(u(t), null, t);
});
test('v6.6: robot nhìn quanh nhẹ, có chớp mắt, chạm vào thì cười', () => {
    const { pose } = require('../js/robot.js'); let shut = 0, n = 0;
    for (const heat of [0, .5, 1]) for (let t = 0; t < 120; t += .033) { const p = pose(t, heat); assert.ok(Math.abs(p.yaw) < .6 && Math.abs(p.pitch) < .3 && Math.abs(p.roll) < .3 && p.blink >= 0 && p.blink <= 1); n++; if (p.blink > .5) shut++; }
    assert.ok(shut > 20 && shut / n < .06, 'chớp nhanh, phần lớn là mở mắt'); assert.equal(pose(1).blink, 0, 'hình đứng yên phải mở mắt'); assert.equal(pose(2, 0, 1).joy, 1); assert.equal(pose(2).joy, 0);
});
test('v6.8: số phiên bản trong Cài đặt khớp mục mới nhất của README', () => {
    const fs = require('fs'), path = require('path'), read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    const shown = read('index.html').match(/id="app-version"[^>]*>(v[\d.]+)</)?.[1], latest = read('README.md').match(/^## Có gì mới ở (v[\d.]+)/m)?.[1];
    assert.ok(shown); assert.equal(shown, latest); assert.doesNotMatch(read('js/voice.js'), /Orion v\d/, 'nhật ký lỗi lấy số từ index.html');
});

test('báo bản mới: đọc đúng số trong index.html, so số phiên bản theo từng phần', () => {
    const read = f => require('node:fs').readFileSync(require('node:path').join(__dirname, '..', f), 'utf8'), vm = require('node:vm'), g = {}; vm.createContext(g); vm.runInContext(read('js/update.js'), g); const { versionOf, newer } = g.ThuKyUpdate;
    assert.match(versionOf(read('index.html')), /^\d+\.\d+$/); assert.equal(versionOf('<html>Đăng nhập Wi-Fi</html>'), '');
    for (const [a, b, r] of [['7.0', '6.9', true], ['6.10', '6.9', true], ['7.1', '7.0', true], ['7.0', '7.0', false], ['6.9', '7.0', false], ['', '7.0', false], ['7.0', '', false], ['7.0.1', '7.0', true]]) assert.equal(newer(a, b), r, a + ' ' + b);
});
test('v7.6: chữ "hạn", "ngày" của nghiệp vụ không bị cắt khỏi tên việc', () => {
    for (const [t, ten, ngay] of [['thêm việc rà soát nợ quá hạn', 'Rà soát nợ quá hạn', ''], ['thêm việc xử lý nợ quá hạn thứ sáu', 'Xử lý nợ quá hạn', '2026-12-25'], ['thêm việc lọc khoản vay quá hạn 90 ngày', 'Lọc khoản vay quá hạn 90 ngày', ''], ['thêm việc báo cáo cho vay ngắn hạn', 'Báo cáo cho vay ngắn hạn', ''], ['giao Lan lập danh sách khoản vay đến hạn thứ sáu', 'Lập danh sách khoản vay đến hạn', '2026-12-25'], ['giao Lan làm báo cáo hạn thứ sáu', 'Làm báo cáo', '2026-12-25'], ['thêm việc nộp hồ sơ hạn chót 25/12', 'Nộp hồ sơ', '2026-12-25']]) { const r = u(t); assert.equal(r?.act?.title, ten, t); assert.equal(r.act.dueDate, ngay, t); }
});
test('v7.6: nói buổi mà buổi đó đang trôi qua thì không đặt giờ đã qua', () => {
    const luc = (t, now) => L.understand(t, { ...ctx, now }).act.deadline;
    for (const [now, want] of [['10:00', '14:00'], ['14:00', '14:30'], ['16:20', '17:00'], ['17:20', '']]) assert.equal(luc('nhắc anh chiều nay gọi Nam', now), want, now);
    assert.equal(luc('nhắc anh sáng nay gọi Nam', '15:00'), ''); assert.equal(luc('nhắc anh chiều mai gọi Nam', '16:20'), '14:00');
});
test('v7.7: "14h-15h30", "sau 2 tiếng"', () => {
    const e = u('đặt lịch họp chi nhánh 14h-15h30 ngày mai').act; assert.deepEqual([e.title, e.date, e.time, e.duration], ['Họp chi nhánh', '2026-12-24', '14:00', 90]); assert.equal(u('đặt lịch họp với Lan 9h - 10h sáng mai').act.duration, 60);
    const t = u('nhắc anh sau 2 tiếng uống thuốc').act; assert.deepEqual([t.title, t.dueDate, t.deadline], ['Uống thuốc', '2026-12-23', '12:00']); assert.equal(u('đặt lịch họp với Lan sau 2 giờ chiều mai').act.time, '14:00');
});
test('v7.6: câu gọn đủ ý thì hiểu luôn; câu kể chuyện thì để AI', () => {
    const a = t => { const r = u(t); return r?.act ? [r.act.type.slice(7), r.act.title, r.act.dueDate || r.act.date, r.act.deadline || r.act.time, r.act.duration || ''].join('|') : null; };
    for (const [t, want] of [['mai 9h họp với phòng tín dụng', 'event|Họp với phòng tín dụng|2026-12-24|09:00|60'], ['họp 2 tiếng với ban giám đốc 9 giờ sáng thứ ba', 'event|Họp với ban giám đốc|2026-12-29|09:00|120'], ['chiều thứ 6 đi gặp khách ở Cầu Giấy lúc 2 giờ rưỡi', 'event|Đi gặp khách|2026-12-25|14:30|60'], ['mai nhớ nộp tiền điện', 'task|Nộp tiền điện|2026-12-24||'], ['nhớ mua quà cho Lan tối nay', 'task|Mua quà cho Lan|2026-12-23|20:00|'], ['10 phút nữa nhắc anh tắt bếp', 'task|Tắt bếp|2026-12-23|10:10|'], ['sáng mai nhắc tôi gọi Hùng', 'task|Gọi Hùng|2026-12-24|09:00|']]) assert.equal(a(t), want, t);
    for (const t of ['mai 9h họp với Lan chưa có tài liệu', 'hôm nay 9 giờ họp với Lan', 'hôm qua 9 giờ họp với Lan', 'họp với Lan chuyển sang 4 giờ chiều mai', 'họp với Lan', 'mai họp với Lan', 'cuộc họp 9 giờ mai bị hoãn', 'anh nhớ mai có họp', 'nhớ em', 'nhớ lại hôm qua', 'mai 9h họp với Lan thì mang gì', 'họp với Lan 9 giờ sáng mai và gửi tài liệu cho Hùng']) assert.equal(u(t)?.do === 'add' ? t : null, null, t);
});

// ---------- v7.8. Hôm nay là thứ Tư 23/12/2026, 10:00; danh bạ có người tên Mai ----------
const A = (t, c = ctx) => { const r = L.understand(t, c), a = r?.act; return a ? [r.do, a.type.slice(7), a.title, a.assignee || '', a.date || a.dueDate, a.allDay ? 'đến ' + a.to : a.time || a.deadline || '', a.repeat || ''].join('|') : r && r.do; };
test('v7.8: lịch cả ngày, nhiều ngày', () => {
    for (const [t, want] of [['Đi Hải Phòng từ 26 đến 28', 'Đi Hải Phòng||2026-12-26|đến 2026-12-28'], ['đặt lịch đi Hải Phòng từ 26 đến 28 tháng 12', 'Đi Hải Phòng||2026-12-26|đến 2026-12-28'], ['đi Đà Nẵng 26-28/12', 'Đi Đà Nẵng||2026-12-26|đến 2026-12-28'], ['đi Đà Nẵng từ 30/12 đến 2/1', 'Đi Đà Nẵng||2026-12-30|đến 2027-01-02'],
        ['đi công tác từ ngày 5 đến ngày 8', 'Đi công tác||2027-01-05|đến 2027-01-08'], ['nghỉ phép từ thứ hai đến thứ tư tuần sau', 'Nghỉ phép||2026-12-28|đến 2026-12-30'], ['nghỉ phép từ thứ sáu đến thứ ba', 'Nghỉ phép||2026-12-25|đến 2026-12-29'], ['nghỉ tết từ 5/2 đến 14/2', 'Nghỉ Tết||2027-02-05|đến 2027-02-14'],
        ['mai tiếp đoàn kiểm tra cả ngày', 'Tiếp đoàn kiểm tra||2026-12-24|đến 2026-12-24'], ['đặt lịch tiếp đoàn kiểm tra cả ngày mai', 'Tiếp đoàn kiểm tra||2026-12-24|đến 2026-12-24'], ['ngày mai anh nghỉ phép', 'Nghỉ phép||2026-12-24|đến 2026-12-24'], ['đi Đà Nẵng 3 ngày từ thứ hai', 'Đi Đà Nẵng||2026-12-28|đến 2026-12-30'], ['đặt lịch hội nghị khách hàng ở Vinpearl từ 28 đến 30/12', 'Hội nghị khách hàng ở Vinpearl||2026-12-28|đến 2026-12-30']]) assert.equal(A(t), `add|event|${want}|`, t);
    assert.equal(A('đặt lịch tiếp đoàn kiểm tra cả ngày'), 'slot|event|Tiếp đoàn kiểm tra|||đến |');
    for (const t of ['đi Hải Phòng từ 5 đến 8', 'đặt lịch họp từ 8 đến 10 ngày mai', 'ngày mai Lan nghỉ phép', 'từ 26 đến 28 Lan nghỉ phép', 'vay từ 26 đến 28 triệu', 'đặt lịch họp cả ngày mai', 'ngày mai nghỉ họp', 'đi Hải Phòng từ 28/12 đến 28/6', 'kiểm tra lịch từ 26 đến 28', 'nhắc anh từ 26 đến 28 gọi Lan', 'giao Lan trực từ 26 đến 28']) assert.equal(A(t), null, t);
    assert.equal(L.understand('họp từ 8 giờ đến 10 giờ sáng ngày mai với Lan', ctx).act.duration, 120); assert.notEqual(L.understand('đặt lịch rà soát nợ quá hạn 30 ngày thứ hai', ctx).act.allDay, true);
    assert.deepEqual(u('dời lịch đi Hải Phòng sang từ 27 đến 29').patch, { date: '2026-12-27', to: '2026-12-29', time: '' });
});
test('v7.8: việc và lịch lặp', () => {
    for (const [t, want] of [['Mỗi sáng thứ hai gửi báo cáo tuần', 'add|task|Gửi báo cáo tuần||2026-12-28|09:00|weekly'], ['nhắc anh mỗi ngày uống thuốc lúc 8 giờ tối', 'add|task|Uống thuốc||2026-12-23|20:00|daily'], ['mỗi tối 9 giờ uống thuốc', 'add|task|Uống thuốc||2026-12-23|21:00|daily'], ['mỗi sáng uống thuốc', 'add|task|Uống thuốc||2026-12-24|09:00|daily'],
        ['mỗi sáng thứ tư gửi báo cáo tuần', 'add|task|Gửi báo cáo tuần||2026-12-30|09:00|weekly'], ['nhắc anh ngày 25 hàng tháng trả lãi vay', 'add|task|Trả lãi vay||2026-12-25||monthly'], ['mỗi ngày làm việc 8 giờ gọi khách nợ', 'add|task|Gọi khách nợ||2026-12-24|08:00|weekdays'],
        ['đặt lịch họp với Lan mỗi thứ hai lúc 9 giờ', 'add|event|Họp với Lan||2026-12-28|09:00|weekly'], ['thứ hai hằng tuần 8 giờ họp giao ban', 'add|event|Họp giao ban||2026-12-28|08:00|weekly'], ['mỗi thứ hai họp giao ban', 'slot|event|Họp giao ban||2026-12-28||weekly']]) assert.equal(A(t), want, t);
    for (const t of ['mỗi thứ hai và thứ tư đi bơi', 'mỗi người làm một báo cáo', 'giao Lan gọi khách nhắc nợ mỗi thứ hai', 'nhắc anh mỗi ngày uống thuốc đến hết tháng', 'gửi báo cáo hằng tuần']) assert.equal(A(t), null, t);
});
test('v7.8: cuối tháng, câu mở đầu bằng ngày', () => {
    for (const [t, want] of [['Cuối tháng nộp báo cáo', 'Nộp báo cáo||2026-12-31'], ['cuối tháng sau trả lãi vay', 'Trả lãi vay||2027-01-29'], ['ngày mai nộp báo cáo', 'Nộp báo cáo||2026-12-24']]) assert.equal(A(t), `add|task|${want}||`, t);
    assert.equal(A('giao Lan nộp báo cáo trước cuối tháng'), 'add|delegation|Nộp báo cáo|Lan|2026-12-31||');
    assert.equal(A('Cuối tháng nộp báo cáo', { ...ctx, today: '2027-01-31' }), 'add|task|Nộp báo cáo||2027-01-31||');   // ngày làm việc cuối đã qua: lấy ngày cuối tháng
    assert.equal(A('nhắc anh cuối tháng 3 nộp thuế'), 'add|task|Nộp thuế||2027-03-31||'); assert.equal(A('nhắc anh cuối tháng 9 giờ nộp thuế'), 'add|task|Nộp thuế||2026-12-31|09:00|');   // "tháng 9 giờ" là 9 giờ, không phải tháng 9
    for (const t of ['nhắc anh làm báo cáo cuối tháng', 'ngày mai gửi hồ sơ cho anh', 'thứ hai soạn bài phát biểu', 'ngày mai gửi hồ sơ rồi', 'cuối tháng này lãi suất có giảm không']) assert.equal(A(t), null, t);
    const no = { ...ctx, people: ['Lan'] }; assert.equal(A('Mai 9h họp với Lan', no), 'add|event|Họp với Lan||2026-12-24|09:00|'); assert.equal(A('Mai 9h họp với Lan'), null);   // có người tên Mai
});
test('v7.8: dời sang tuần sau, hỏi bận, báo đã làm', () => {
    assert.deepEqual([u('Đẩy việc nộp báo cáo sang tuần sau').patch.week, u('dời lịch họp với Lan sang tuần sau').kinds], [true, ['E']]); assert.equal(u('dời hết việc hôm nay sang tuần sau'), null);
    assert.deepEqual(u('9 giờ sáng ngày mai anh có bận không'), { do: 'ask', q: 'free', busy: true, date: '2026-12-24', part: '', time: '09:00' }); for (const t of ['9 giờ sáng ngày mai em có bận không', '9 giờ sáng ngày mai Lan có bận không']) assert.equal(u(t), null, t);
    assert.equal(u('cả ngày mai anh có gì không').q, 'day');
    const r = t => { const x = u(t); return x && [x.type, x.kinds.join(), x.who || '', x.verb, x.q].join('|'); };
    assert.equal(r('Lan đã nộp báo cáo'), 'complete|D|Lan|nộp|báo cáo'); assert.equal(r('chị Lan nộp báo cáo rồi'), 'complete|D|Lan|nộp|báo cáo'); assert.equal(r('Quỳnh đã gửi hồ sơ'), 'complete|D|Quỳnh Anh|gửi|hồ sơ'); assert.equal(r('anh đã nộp thuế rồi'), 'complete|T||nộp|thuế');
    for (const t of ['Lan đã nộp báo cáo chưa', 'Lan chưa nộp báo cáo', 'Tùng đã nộp báo cáo', 'Lan đã nộp']) assert.equal(u(t), null, t);
    for (const [v, t, want] of [['nộp', 'Nộp báo cáo', true], ['nộp', 'Làm báo cáo', true], ['nộp', 'Báo cáo tuần', true], ['soạn', 'Nộp báo cáo', false], ['gửi', 'Kiểm tra báo cáo', false], ['gọi', 'Gọi khách', true]]) assert.equal(L.settles(v, t), want, v + ' / ' + t);
});

test('mức nhắc riêng và giờ đi đường, nói bằng lời', () => {
    const L = require('../js/local.js'), c = { today: '2026-12-24', now: '08:00', people: ['Lan', 'Minh'] }, u = t => L.understand(t, c), add = t => { const a = u(t)?.act; return a && [a.title, a.time ?? a.deadline, a.remind || 0, a.travel || 0]; }, sua = t => { const r = u(t); return r?.do === 'edit' && [r.last ? 'này' : r.q, r.patch.remind || 0, r.patch.travel || 0]; };
    assert.deepEqual(add('đặt lịch họp với Minh 9h mai, nhắc trước 1 tiếng'), ['Họp với Minh', '09:00', [60], 0]); assert.deepEqual(add('đặt lịch họp với Minh 9 giờ sáng mai nhắc anh trước nửa tiếng nhé'), ['Họp với Minh', '09:00', [30], 0]);
    assert.deepEqual(add('mai 9h họp với Lan, nhắc anh từ tối hôm trước'), ['Họp với Lan', '09:00', ['eve'], 0]); assert.deepEqual(add('mai 14h họp ở Thủ Đức, đi mất 40 phút'), ['Họp ở Thủ Đức', '14:00', 0, 40]);
    assert.deepEqual(add('đặt lịch họp ở chi nhánh Thủ Đức 14h mai đi mất khoảng 1 tiếng rưỡi, nhắc trước 1 ngày'), ['Họp ở chi nhánh Thủ Đức', '14:00', [1440], 90]); assert.deepEqual(add('nhắc anh nộp báo cáo 3h chiều mai, nhắc trước 2 tiếng'), ['Nộp báo cáo', '15:00', [120], 0]); assert.deepEqual(add('nhắc anh gọi Lan 9h mai trước 30 phút'), ['Gọi Lan', '09:00', [30], 0]);
    assert.deepEqual(sua('họp này nhắc trước 1 tiếng'), ['này', [60], 0]); assert.deepEqual(sua('họp này nhắc từ tối hôm trước'), ['này', ['eve'], 0]); assert.deepEqual(sua('đi mất 40 phút'), ['này', 0, 40]); assert.deepEqual(sua('nhắc trước 1 ngày và 30 phút cuộc họp giao ban'), ['họp giao ban', [1440, 30], 0]);
    for (const t of ['nhắc anh trước 30 phút họp với Minh', 'nhắc anh 30 phút trước khi họp với Minh', 'nhắc anh họp với Minh trước 30 phút', 'họp với Minh nhắc trước ba mươi phút']) assert.deepEqual(sua(t), ['họp với Minh', [30], 0], t);
    // "trước 5 giờ" là hạn 5 giờ, không phải 5 tiếng; hai nghĩa thì để AI hỏi
    assert.deepEqual(add('nhắc anh trước 5 giờ nộp báo cáo'), ['Nộp báo cáo', '17:00', 0, 0]);
    for (const t of ['nhắc anh trước 5 giờ', 'nhắc anh trước 3h họp với Minh', 'nhắc Lan trước 30 phút', 'giao Lan nộp báo cáo mai, nhắc trước 1 ngày', 'gửi tin nhắc trước 1 ngày cho khách', 'hôm qua đi mất 40 phút', 'đi bộ 30 phút', 'đi Hà Nội mất 2 tiếng', 'nhắc trước 1 tiếng được không', 'sao em không nhắc trước 1 tiếng', 'thêm việc nộp hồ sơ thứ sáu, nhắc trước 1 tiếng', 'đi Hải Phòng từ 26 đến 28, nhắc trước 30 phút', 'xóa lịch họp với Minh, nhắc trước 1 tiếng']) assert.equal(u(t), null, t);
});
test('v8.1: ngày mốt, buổi khi giao việc, lịch hôm nay không nói ngày, ghi chú vào mục khác', () => {
    const L = require('../js/local.js'), c = { today: '2026-12-24', now: '12:30', people: ['Hương', 'Lan'] }, a = t => L.understand(t, c)?.act;
    for (const [t, d] of [['ngày mốt 10h phỏng vấn', '2026-12-26'], ['sáng mốt họp với Lan 9h', '2026-12-26']]) assert.equal(a(t)?.date, d, t);
    assert.equal(a('nhờ Hương in tài liệu sáng mai').content, 'Buổi sáng');
    for (const [t, h] of [['14h họp thử', '14:00'], ['14h00 họp thử', '14:00'], ['7h tối họp online', '19:00']]) assert.deepEqual([a(t)?.date, a(t)?.time], [c.today, h], t);
    for (const t of ['7h họp online', '11h họp thử', 'thêm ghi chú vào họp thử mang theo hợp đồng', '14h họp thử được không']) assert.equal(L.understand(t, c), null, t);
});
test('v8.2: báo lỗi che dữ liệu riêng, nhận đúng câu gọi', () => {
    const vm = require('node:vm'), g = { URL }; vm.createContext(g); vm.runInContext(require('node:fs').readFileSync(require('node:path').join(__dirname, '../js/report.js'), 'utf8'), g); const { scrub, broken, link, wants } = g.ThuKyReport;
    for (const [a, b] of [['"Họp chị Lan" chưa có ngày giờ', '"…" chưa có ngày giờ'], ['Unexpected token \'D\', "{"title":"Vay 5 tỷ"..." is not valid JSON', 'Unexpected token \'D\', "…" is not valid JSON'], ['Lỗi với a.b@gmail.com', 'Lỗi với [email]'], ['Failed https://script.google.com/macros/s/AKfy/exec?k=1', 'Failed script.google.com'], ['key AIzaSyA1234567890abcdefghijklmnop sai', 'key [khóa] sai'], ['STK 0123 456 789 lỗi 503', 'STK # lỗi 503'], ['Đang mở "Gặp khách', 'Đang mở "…']]) assert.equal(scrub(a), b);
    for (const t of ['Lỗi Google Calendar: x', 'Không thể phân tích ảnh lúc này.', 'Chưa sao lưu được: hết giờ', 'Đăng nhập Google thất bại: x']) assert.ok(broken(t), t);
    for (const t of ['Mã PIN phải gồm đúng 4 chữ số.', 'Nội dung công việc không được để trống.', 'Chưa có lịch họp sắp tới nào.']) assert.ok(!broken(t), t);
    const f = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
    for (const t of ['báo lỗi', 'em ơi anh muốn góp ý', 'gửi góp ý cho em', 'app bị lỗi rồi em', 'Orion báo lỗi app']) assert.ok(wants(f(t)), t);
    for (const t of ['góp ý cho Lan về báo cáo', 'báo lỗi máy in cho phòng IT', 'việc góp ý dự thảo mai nộp', 'app của khách bị lỗi mai kiểm tra']) assert.ok(!wants(f(t)), t);
    const u = link({ url: 'https://form.vi-du/r/x?a=1', text: 't', info: 'i' }, 'Lưu & thoát', ['Bản', ...Array(99).fill('đ'.repeat(60))].join('\n')); assert.ok(u.length <= 7000); assert.equal(new URL(u).searchParams.get('t'), 'Lưu & thoát'); assert.match(new URL(u).searchParams.get('i'), /^Bản\nđ/);
});
