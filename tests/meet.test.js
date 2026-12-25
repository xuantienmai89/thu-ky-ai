const test = require('node:test'), assert = require('node:assert/strict'), M = require('../js/meet.js'), O = require('../js/office.js');
const T = (t, s, x, d = 5) => ({ t, e: t + d, s, x });

test('chia đoạn gối nhau, không đoạn nào quá 15 phút, phủ hết file', () => {
    assert.deepEqual(M.windowsOf(600), [{ a: 0, b: 600 }]); assert.deepEqual(M.windowsOf(null), [{ a: 0, b: null }]); assert.deepEqual(M.windowsOf(860), [{ a: 0, b: 860 }]);
    for (const d of [841, 871, 900, 1621, 3600, 7205, 10800]) { const w = M.windowsOf(d); assert.equal(w[0].a, 0); assert.equal(w.at(-1).b, d); w.forEach((x, i) => { assert.ok(x.b - x.a <= 900, `${d}: ${x.b - x.a}`); if (i) assert.equal(x.a, w[i - 1].b - 60); }); }
});
test('mốc giờ: tính từ đầu đoạn hay đầu file đều ra đúng', () => {
    const p = o => [{ audioTranscription: { speakerLabel: 'spk:0', words: [{ word: 'chào', startOffset: o + 's', endOffset: o + 1 + 's' }, { word: 'anh', startOffset: o + 1 + '.5s' }] } }];
    assert.deepEqual(M.wordsOf(p(10), { a: 780, b: 1620 }).map(w => w.t), [790, 791.5]); assert.deepEqual(M.wordsOf(p(900), { a: 780, b: 1620 }).map(w => w.t), [900, 901.5]); assert.deepEqual(M.wordsOf(p(10), { a: 0, b: 840 }).map(w => w.t), [10, 11.5]);
    assert.equal(M.wordsOf([{ text: 'x' }], { a: 0, b: 1 }).length, 0); assert.deepEqual(M.wordsOf([{ audioTranscription: { text: 'cả câu' } }], { a: 0, b: 9 }), [{ w: 'cả câu', t: 0, e: 0, s: '' }]);
});
test('nối hai đoạn: đúng người dù Google đánh số lại, phần gối không lặp chữ', () => {
    const say = (from, to, who) => { const o = []; for (let t = from; t < to; t++) o.push({ w: 'chữ' + t, t, e: t + .9, s: who(t) }); return o; };
    const real = t => Math.floor(t / 10) % 2;   // đổi người mỗi 10 giây
    let all = M.join([], say(0, 840, t => 'spk:' + real(t)), { a: 0, b: 840 });
    all = M.join(all, say(780, 1200, t => t > 1100 ? 'spk:2' : 'spk:' + (1 - real(t))), { a: 780, b: 1200 });   // nhãn bị đảo, thêm người mới
    assert.equal(all.length, 1200); assert.ok(all.every((w, i) => w.t === i)); assert.ok(all.filter(w => w.t <= 1100).every(w => w.s === real(w.t))); assert.ok(all.filter(w => w.t > 1100).every(w => w.s === 2));
});
test('gộp chữ thành lượt nói, đánh A B theo thứ tự lên tiếng', () => {
    const t = M.turnsOf([{ w: 'dạ', t: 1, e: 2, s: 5 }, { w: 'vâng.', t: 2, e: 3, s: 5 }, { w: 'ừ', t: 3, e: 4, s: 0 }, { w: 'còn', t: 60, e: 61, s: 0 }]);
    assert.deepEqual(t.map(x => [x.s, x.x, x.t]), [[0, 'dạ vâng.', 1], [1, 'ừ', 3], [1, 'còn', 60]]); assert.equal(M.transcript(t.slice(0, 1)), '[00:01] A: dạ vâng.');
});
test('đối chiếu với chữ chép: sửa mốc sai, bắt số sai và câu bịa', () => {
    const turns = [T(10, 0, 'Chị Lan gửi báo giá trước thứ sáu nhé'), T(300, 1, 'Mình chốt phương án hai với ngân sách 1.500 triệu')];
    assert.deepEqual(M.verify({ text: 'Chốt phương án hai, 1500 triệu', t: '05:02', q: 'chốt phương án hai với ngân sách' }, turns), { t: 302, flag: '' });
    assert.equal(M.verify({ text: 'Chốt phương án hai', t: '00:10', q: 'chốt phương án hai với ngân sách' }, turns).t, 300);
    assert.match(M.verify({ text: 'Ngân sách 1.800 triệu', t: '05:00', q: 'chốt phương án hai với ngân sách' }, turns).flag, /1800/);
    assert.match(M.verify({ text: 'Tăng lương', t: '05:00', q: 'cả phòng được tăng lương ngay' }, turns).flag, /không thấy/); assert.match(M.verify({ text: 'x', t: '99:00', q: '' }, turns).flag, /chưa có/);
    const so = [T(5, 0, 'đạt 42 trên 42 bài, hạn 25 tháng 12, họp lúc 8 giờ 30')], coi = text => M.verify({ text, t: '00:05', q: 'đạt 42 trên 42 bài' }, so).flag;
    for (const x of ['Đạt 42/42 bài', 'Hạn 25/12', 'Họp 08:30']) assert.equal(coi(x), '', x); for (const x of ['Đạt 41/42 bài', 'Đạt 42/4 bài', 'Hạn 25/11', 'Đạt 2/42 bài']) assert.match(coi(x), /chưa khớp/, x);
    assert.equal(M.parseClock('1:02:03'), 3723); assert.equal(M.parseClock('75:10'), 4510); assert.equal(M.clock(4510), '75:10');
});
const turns = [T(10, 0, 'Chị Lan gửi báo giá trước thứ sáu nhé'), T(20, 1, 'Dạ em gửi, anh hứa duyệt trong ngày nhé'), T(30, 0, 'Chốt phương án hai')];
const raw = { decisions: [{ text: 'Chọn phương án hai do {A} đề xuất', t: '00:30', q: 'chốt phương án hai' }], points: [], open: [{ text: 'Chưa rõ nguồn vốn', t: '00:30', q: 'chốt phương án hai' }], speakers: [{ label: 'B', name: 'Lan' }, { label: 'Z', name: 'Ma' }],
    items: [{ kind: 'task', text: 'Gửi báo giá', who: 'B', date: '2026-12-25', t: '00:20', q: 'dạ em gửi' }, { text: 'Duyệt báo giá', who: 'A', to: 'B', date: 'mai', t: '00:20', q: 'anh hứa duyệt trong ngày' }, { text: 'Đặt phòng', who: '', t: '00:20', q: 'dạ em gửi' }, { kind: 'event', text: 'Họp lại', date: '2026-12-28', time: '9:00', t: '00:30', q: 'chốt phương án hai' }] };
test('biên bản nháp: tên người theo nhãn, đổi "Là Sếp" thì việc đổi chủ', () => {
    const d = M.draftOf(raw, turns); assert.deepEqual(d.names, { 1: 'Lan' }); assert.equal(d.items[1].date, '');
    let a = M.actionsOf(d, 'n1'); assert.deepEqual([a[0].type, a[0].assignee, a[0].dueDate, a[0].sourceId], ['create_delegation', 'Lan', '2026-12-25', 'n1']); assert.equal(a[1].assignee, 'Người A');
    d.names[0] = 'Sếp'; a = M.actionsOf(d, 'n1'); assert.deepEqual([a[1].type, a[1].promisedTo], ['create_task', 'Lan']); assert.match(a[2].title, /^\(chưa rõ ai làm\)/); assert.equal(a[2].type, 'create_task'); assert.deepEqual([a[3].type, a[3].time], ['create_event', '09:00']);
    const note = M.noteText(d, turns); assert.deepEqual(O.conclusion(note), ['Chọn phương án hai do Sếp đề xuất']); assert.match(note, /Lan: Gửi báo giá, hạn 25\/12/); assert.match(note, /Sếp: Duyệt báo giá, hứa với Lan/); assert.match(note, /Người nói: Sếp, Lan/);
    assert.deepEqual(M.draftOf({}, turns).items, []);
});
test('loại file và độ dài m4a', () => {
    assert.equal(M.mimeOf('Ghi âm 1.M4A', 'audio/x-m4a'), 'audio/m4a'); assert.equal(M.mimeOf('a.mp3', ''), 'audio/mp3'); assert.equal(M.mimeOf('a.pdf', 'application/pdf'), null); assert.equal(M.mimeOf('khong duoi', 'audio/mp4'), 'audio/m4a');
    const b = new Uint8Array(64), v = new DataView(b.buffer); b.set([0x6d, 0x76, 0x68, 0x64], 8); v.setUint32(24, 1000); v.setUint32(28, 90500); assert.equal(M.mp4Seconds(b), 90.5); assert.equal(M.mp4Seconds(new Uint8Array(64)), null);
    const w = (n, extra = 0) => { const b = Buffer.alloc(44 + extra + 100); b.write('RIFF', 0); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt32LE(8000, 28); let i = 36; if (extra) { b.write('LIST', i); b.writeUInt32LE(extra - 8, i + 4); i += extra; } b.write('data', i); b.writeUInt32LE(n, i + 4); return new Uint8Array(b); };
    assert.equal(M.wavSeconds(w(8000 * 90), 44 + 8000 * 90), 90); assert.equal(M.wavSeconds(w(8000 * 90, 20), 64 + 8000 * 90), 90); assert.equal(M.wavSeconds(w(0), 44 + 8000 * 60), 60); assert.equal(M.wavSeconds(w(4294967295), 44 + 8000 * 60), 60); assert.equal(M.wavSeconds(new Uint8Array(64), 64), null);
});
