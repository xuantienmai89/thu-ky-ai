/* Chép lời tiếng Việt ngay trên máy (sherpa-onnx, WebAssembly). Không có lệnh gửi dữ liệu ra ngoài: chỉ tải file cùng trang. */
'use strict';
const BASE = '../asr/', CACHE = 'orion-asr-1';
const FILES = [['sherpa-onnx-wasm-nodejs.wasm', 16553660], ['encoder.onnx', 70876129], ['decoder.onnx', 5165084], ['joiner.onnx', 1033417], ['tokens.txt', 25847]];
const TOTAL = FILES.reduce((a, f) => a + f[1], 0);
// Bộ chạy được đóng gói cho Node nên có gọi require('path'); ở đây chỉ cần đường dẫn kiểu /a/b
const norm = p => { const abs = p[0] === '/', o = []; p.split('/').forEach(x => { if (!x || x === '.') return; if (x === '..') o.pop(); else o.push(x); }); return (abs ? '/' : '') + o.join('/') || (abs ? '/' : '.'); };
const pathShim = { isAbsolute: p => p[0] === '/', normalize: norm, join: (...a) => norm(a.filter(Boolean).join('/')), dirname: p => norm(p + '/..'), basename: p => p.split('/').filter(Boolean).pop() || '', resolve: (...a) => norm('/' + a.reduce((x, y) => y[0] === '/' ? y : x + '/' + y, '')), relative: (a, b) => b.replace(a, '').replace(/^\//, '') };
pathShim.posix = pathShim;
self.require = n => { if (n === 'path') return pathShim; throw new Error('không có ' + n); };
let rec = null, booting = null;
async function get(name, size, onBytes) {
    const url = new URL(BASE + name, self.location.href).href, box = await caches.open(CACHE).catch(() => null);
    let res = await box?.match(url);
    if (res) { const b = new Uint8Array(await res.arrayBuffer()); if (b.length === size) { onBytes(size); return b; } await box.delete(url); }
    res = await fetch(url); if (!res.ok) throw new Error('tải lỗi ' + res.status);
    const out = new Uint8Array(size), r = res.body.getReader(); let n = 0;
    for (;;) { const { done, value } = await r.read(); if (done) break; if (n + value.length > size) throw new Error('file sai cỡ'); out.set(value, n); n += value.length; onBytes(value.length); }
    if (n !== size) throw new Error('tải thiếu');
    try { await box?.put(url, new Response(out)); } catch (e) { /* hết chỗ: vẫn dùng được lần này */ }
    return out;
}
async function boot() {
    let got = 0, last = -1;
    const tick = n => { got += n; const p = Math.floor(got / TOTAL * 100); if (p !== last) { last = p; postMessage({ progress: p }); } };
    const data = {}; for (const [n, s] of FILES) data[n] = await get(n, s, tick);
    importScripts(BASE + 'sherpa-onnx-wasm-nodejs.js', BASE + 'sherpa-onnx-asr.js');
    const mod = await new Promise((ok, no) => { const m = { wasmBinary: data[FILES[0][0]], print() {}, printErr() {}, onRuntimeInitialized: () => ok(m), onAbort: e => no(new Error('abort ' + e)) }; Promise.resolve(Module(m)).then(x => ok(x || m), no); });
    for (const [n] of FILES.slice(1)) { mod.FS.writeFile('/' + n, data[n]); delete data[n]; }
    rec = new OfflineRecognizer({ modelConfig: { transducer: { encoder: '/encoder.onnx', decoder: '/decoder.onnx', joiner: '/joiner.onnx' }, tokens: '/tokens.txt', numThreads: 1 }, decodingMethod: 'modified_beam_search', maxActivePaths: 4 }, mod);
    for (const [n] of FILES.slice(1)) mod.FS.unlink('/' + n);   // mô hình đã nằm trong bộ nhớ, trả lại phần file
}
onmessage = async ({ data: { id, samples, rate } }) => {
    try {
        await (booting = booting || boot());
        if (!samples) return postMessage({ id, ready: true });
        const s = rec.createStream(); s.acceptWaveform(rate, samples); rec.decode(s); const text = rec.getResult(s).text || ''; s.free();
        postMessage({ id, text });
    } catch (e) { booting = rec ? booting : null; postMessage({ id, error: String(e && e.message || e) }); }
};
