/* Orion — nén tiếng họp thành MP3 ngay trên máy (js/rec.js gọi). Không gửi gì đi đâu.
 *  MP3 vì các khúc nối đuôi nhau vẫn là một file nghe được: app bị đóng giữa chừng thì phần đã cất vẫn dùng được, ghi tiếp thì nối thêm vào.
 */
'use strict';
const RATE = 16000, KBPS = 48, BYTES = KBPS * 125, PART = 5;   // 6.000 byte mỗi giây, khoảng 21 MB một giờ

/** Đổi tần số lấy mẫu của micro về 16 kHz, nối liền giữa các khối */
function resampler(from, to = RATE) {
    if (from === to) return x => x;
    const k = from / to, s = Math.max(1, k), half = Math.ceil(10 * s), cut = .46 / s, PH = 128, tab = [];
    for (let p = 0; p <= PH; p++) {
        const row = new Float32Array(2 * half); let sum = 0;
        for (let i = 0; i < row.length; i++) { const d = i - half + 1 - p / PH, a = 2 * Math.PI * cut * d; sum += row[i] = Math.abs(d) < half ? (a ? Math.sin(a) / a : 1) * (.5 + .5 * Math.cos(Math.PI * d / half)) : 0; }
        tab.push(row.map(v => v / sum));
    }
    let buf = new Float32Array(half - 1), pos = half - 1;
    return x => {
        const a = new Float32Array(buf.length + x.length), out = new Float32Array(Math.ceil(a.length / k) + 1); a.set(buf); a.set(x, buf.length); let n = 0;
        for (;;) { const b = Math.floor(pos); if (b + half >= a.length) break; const row = tab[Math.round((pos - b) * PH)]; let v = 0; for (let i = 0; i < row.length; i++) v += a[b - half + 1 + i] * row[i]; out[n++] = v; pos += k; }
        const go = Math.min(a.length, Math.floor(pos) - half + 1); buf = a.slice(go); pos -= go; return out.subarray(0, n);
    };
}
/** Người ngồi xa micro nói nhỏ: nâng dần lên mức nghe rõ, nhiều nhất 10 lần. Không nâng khi chỉ có tiếng nền */
function leveler() {
    let env = .02, gain = 1;
    return x => {
        let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i]; const rms = Math.sqrt(s / (x.length || 1)), sec = x.length / RATE;
        env = Math.max(.008, rms > env ? env + (rms - env) * Math.min(1, sec * 6) : env * Math.exp(-sec / 12));   // tiếng to thì theo ngay, im lặng thì quên chậm
        const want = Math.min(10, Math.max(1, .09 / env)), from = gain, step = (gain += (want - gain) * Math.min(1, sec * (want < gain ? 8 : 1.2))) - from, out = new Int16Array(x.length);
        for (let i = 0; i < x.length; i++) { let v = x[i] * (from + step * i / x.length); const a = Math.abs(v); if (a > .8) v = Math.sign(v) * (.8 + .2 * Math.tanh((a - .8) / .2)); out[i] = Math.round(v * 32767); }   // sát trần thì ép mềm, không vỡ tiếng
        return out;
    };
}
/** Nhận khối tiếng, cứ đủ PART giây thì trả một khúc MP3 */
function packer(Mp3Encoder, rate, emit) {
    const down = resampler(rate), level = leveler(), enc = new Mp3Encoder(1, RATE, KBPS); let got = [], size = 0;
    const add = u8 => { if (u8.length) { got.push(new Uint8Array(u8)); size += u8.length; } };
    const send = () => { if (!size) return; const all = new Uint8Array(size); let at = 0; for (const g of got) { all.set(g, at); at += g.length; } got = []; size = 0; emit(all, all.length / BYTES); };
    return { push(x) { const y = down(x); if (y.length) add(enc.encodeBuffer(level(y))); if (size >= PART * BYTES) send(); }, end() { add(enc.flush()); send(); }, send };
}
if (typeof module !== 'undefined' && module.exports) module.exports = { resampler, leveler, packer, RATE, BYTES, PART };
else {
    importScripts(new URL('../js/vendor/lame-1.2.7.min.js?v=08c2d3fe', self.location.href).href);
    let p = null; const emit = (u8, sec) => postMessage({ part: u8.buffer, sec }, [u8.buffer]);
    onmessage = ({ data: d }) => {
        try {
            if (d.open) { p?.end(); p = packer(lamejs.Mp3Encoder, d.open, emit); }
            else if (d.f) p?.push(d.f);
            else if (d.end) { p?.end(); p = null; postMessage({ ended: d.end }); }
            else if (d.save) p?.send();
        } catch (e) { postMessage({ error: String(e?.message || e) }); }
    };
}
