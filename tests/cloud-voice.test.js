const test = require('node:test'), assert = require('node:assert'), C = require('../js/cloud-voice.js');
test('câu thường được gửi, câu nhạy cảm thì không', () => {
    for (const t of ['Dạ, hôm nay Sếp có 3 cuộc họp, đầu tiên lúc 9:30 ngày 23/12/2026.', 'Dạ em đã đặt lịch họp giao ban lúc 14:00 (dài 60 phút).', 'Hôm nay trời nắng, 32 độ.']) assert.ok(C.mayShare(t), t);
    for (const t of ['', 'Gọi anh Nam số 0912345678', 'CCCD 001089012345', 'Số tài khoản 19012345678901 của khách hàng', 'x'.repeat(5000)]) assert.ok(!C.mayShare(t), t.slice(0, 40));
});
test('nhắc tới mục Mật thì không gửi, kể cả khác hoa thường và dấu', () => {
    const r = [{ title: 'Thương vụ Sao Mai', isConfidential: true }, { title: 'Họp giao ban' }];
    assert.ok(!C.mayShare('Dạ, còn việc thuong vu SAO MAI hạn mai.', r)); assert.ok(C.mayShare('Dạ, 9 giờ họp giao ban.', r));
});
test('thân yêu cầu', () => { const b = C.buildBody('Dạ', 'gemini:Kore'); assert.equal(b.generationConfig.speechConfig.voiceConfig.voice, 'Kore'); assert.equal(b.contents[0].parts[0].text, 'Dạ'); assert.ok(C.isCloud('gemini:Kore') && !C.isCloud('gemini:Xyz') && !C.isCloud('')); });
test('WAV giữ nguyên, PCM trần được gắn đầu', () => {
    const wav = Buffer.from('RIFF....WAVE'); assert.deepEqual(Buffer.from(C.toWav(wav.toString('base64'))), wav);
    const out = Buffer.from(C.toWav(Buffer.alloc(480).toString('base64'), 'audio/L16;rate=16000')); assert.equal(out.length, 524); assert.equal(out.readUInt32LE(24), 16000); assert.equal(out.readUInt32LE(40), 480);
});
test('nghỉ khi bị từ chối', () => {
    assert.deepEqual(C.backoff(429, '"retryDelay": "17s"'), { wait: 17000, why: 'minute' }); assert.equal(C.backoff(503).why, 'busy'); assert.equal(C.backoff(403).why, 'refused');
    const d = C.backoff(429, 'GenerateRequestsPerDayPerProject', Date.UTC(2026, 11, 23, 7, 0)); assert.deepEqual(d, { wait: 3600e3, why: 'day' });   // 23:00 giờ Thái Bình Dương
});
