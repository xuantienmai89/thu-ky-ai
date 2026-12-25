// Ghi âm trong app: đổi tần số, nâng tiếng nhỏ, nén và nối khúc MP3, hiểu câu lệnh. node --test tests/rec.test.js
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const W = require('../js/rec-worker.js'), R = require('../js/rec.js');
const box = {}; vm.createContext(box); vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/vendor/lame-1.2.7.min.js'), 'utf8') + ';this.L = lamejs', box);
const tone = (n, rate, f, a = .3) => Float32Array.from({ length: n }, (_, i) => a * Math.sin(2 * Math.PI * f * i / rate)), rms = x => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
const feed = (fn, x, step = 2048) => { const out = []; for (let i = 0; i < x.length; i += step) out.push(...fn(x.slice(i, i + step))); return Float32Array.from(out); };

test('đổi tần số: nối liền giữa các khối, giữ tiếng nói, bỏ tiếng quá cao', () => {
    for (const rate of [48000, 44100, 24000, 8000]) {
        const y = feed(W.resampler(rate), tone(rate * 2, rate, 440)); assert.ok(Math.abs(y.length - 32000) < 40, rate + ': ' + y.length);
        const want = tone(y.length, 16000, 440); let err = 0; for (let i = 200; i < y.length - 200; i++) err = Math.max(err, Math.abs(y[i] - want[i])); assert.ok(err < .01, `${rate}: lệch ${err}`);
    }
    assert.ok(rms(feed(W.resampler(48000), tone(96000, 48000, 11000)).slice(500)) < .004, '11 kHz không được lộn xuống thành tiếng lạ');
    const x = tone(100, 16000, 440); assert.equal(W.resampler(16000)(x), x);
});
test('nâng tiếng: người ngồi xa nghe rõ, tiếng to không vỡ, im lặng không thành ồn', () => {
    const run = a => { const l = W.leveler(), x = tone(16000 * 8, 16000, 300, a), out = []; for (let i = 0; i < x.length; i += 683) out.push(...l(x.slice(i, i + 683))); return out.slice(-16000).map(v => v / 32767); };
    assert.ok(rms(run(.012)) > .05); assert.ok(Math.max(...run(.95)) <= 1 && rms(run(.95)) > .5); assert.ok(rms(run(.0004)) < .004);
});
test('nén: đúng thời lượng, dừng rồi ghi tiếp vẫn nối thành một file', () => {
    const parts = [], emit = (u, s) => parts.push([u, s]);
    for (const [rate, sec] of [[48000, 12], [44100, 7]]) { const p = W.packer(box.L.Mp3Encoder, rate, emit), x = tone(rate * sec, rate, 440); for (let i = 0; i < x.length; i += 2048) p.push(x.slice(i, i + 2048)); p.end(); }
    const sec = parts.reduce((n, p) => n + p[1], 0); assert.ok(parts.length >= 4 && Math.abs(sec - 19) < .4, `${parts.length} khúc, ${sec} giây`);
    const all = Buffer.concat(parts.map(p => Buffer.from(p[0]))); let at = 0, n = 0; while (at < all.length) { assert.ok(all[at] === 0xff && (all[at + 1] & 0xe0) === 0xe0, 'lệch khung ở ' + at); at += 216; n++; } assert.equal(at, all.length); assert.ok(Math.abs(n * .036 - sec) < .01);
});
test('câu lệnh ghi âm', () => {
    const f = t => { const r = R.understand(t); return r ? r.name ? [r.do, r.name] : r.do : ''; };
    for (const t of ['ghi âm', 'Ghi âm cuộc họp này đi em', 'bắt đầu ghi âm', 'bật ghi âm giúp anh', 'em ơi ghi âm họp nhé', 'thu âm cuộc họp', 'ghi âm lại cuộc họp']) assert.equal(f(t), 'start', t);
    assert.deepEqual(f('ghi âm cuộc họp giao ban'), ['start', 'giao ban']); assert.deepEqual(f('Ghi âm họp với chị Lan nhé'), ['start', 'với chị Lan']);
    for (const t of ['dừng ghi âm', 'tắt ghi âm đi em', 'kết thúc ghi âm', 'ngừng ghi âm nhé', 'ghi âm xong rồi']) assert.equal(f(t), 'stop', t);
    for (const t of ['đánh dấu đoạn này', 'đánh dấu chỗ này nhé']) assert.equal(f(t), 'mark', t);
    for (const t of ['tạm dừng ghi âm']) assert.equal(f(t), 'pause', t); for (const t of ['ghi âm tiếp', 'ghi tiếp đi em']) assert.equal(f(t), 'resume', t);
    for (const t of ['ghi âm thành biên bản', 'biên bản từ file ghi âm', 'file ghi âm', 'nhắc anh ghi âm cuộc họp lúc 3 giờ', 'ghi âm cuộc họp lúc 3 giờ chiều mai', 'đặt lịch ghi âm quảng cáo', 'ghi chú: ghi âm lại', 'có nên ghi âm cuộc họp không', 'đánh dấu việc này đã xong', 'dừng lại', 'ghi âm cuộc gọi với khách có hợp pháp không']) assert.equal(f(t), '', t);
});
test('báo quãng bị mất và nhắc AI về chỗ đánh dấu', () => {
    const r = { marks: [{ t: 65 }, { t: 3700 }], gaps: [{ t: 750, ms: 190000 }, { t: 900, ms: 60000, by: 1 }] };
    assert.equal(R.lostText(r), 'Bản ghi bị ngắt ở 12:30, mất khoảng 3 phút.'); assert.equal(R.lostText({ gaps: [{ t: 900, ms: 60000, by: 1 }] }), ''); assert.equal(R.lostText({}), '');
    assert.equal(R.lostText({ gaps: [{ t: 30, ms: 8000 }, { t: 90, ms: 100000 }] }), 'Bản ghi bị ngắt 2 lần: ở 00:30 mất khoảng 8 giây, ở 01:30 mất khoảng 2 phút.');
    const c = R.context(r); assert.match(c, /01:05, 61:40/); assert.match(c, /12:30/); assert.equal(R.context({}), '');
});
