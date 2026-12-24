/* Orion — mở được app khi không có mạng (v5.1).
 *  - Trang chính: LUÔN hỏi mạng trước để có bản mới nhất; mạng chậm quá 4 giây hoặc mất mạng mới dùng bản đã lưu.
 *  - Bản đã lưu chỉ được thay khi mọi file của bản mới đã tải đủ, nên không có cảnh nửa cũ nửa mới.
 *  - Không đụng tới dữ liệu của Sếp, tới Google hay Gemini, và tới mô hình nghe (đã có kho riêng "orion-asr-1").
 */
'use strict';
const SHELL = 'orion-shell-1', ROOT = new URL('./', self.location.href).href, HOME = ROOT + 'index.html';
const EXTRA = ['manifest.webmanifest', 'icons/icon-192.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png', 'asr/sherpa-onnx-wasm-nodejs.js', 'asr/sherpa-onnx-asr.js'];
const BIG = /\/asr\/.*(?:\.onnx|\.wasm|\.txt)$/;
/** Các file cùng trang mà index.html và bộ nghe cần */
function assetsOf(html) {
    const out = new Set(EXTRA.map(x => ROOT + x));
    for (const m of html.matchAll(/(?:src|href)="((?!https?:|data:|#|\/\/)[^"]+\.(?:js|css|png|webmanifest)(?:\?[^"]*)?)"/g)) out.add(new URL(m[1], ROOT).href);
    for (const m of html.matchAll(/data-lazy="([^"]+)"/g)) m[1].split(' ').forEach(x => out.add(new URL(x, ROOT).href));
    return [...out];
}
async function keep(res) {
    const html = await res.clone().text(); if (!/<title>Thư Ký/.test(html)) return;   // trang lạ (Wi‑Fi công cộng): không lưu
    const box = await caches.open(SHELL), old = await box.match(HOME), same = old && await old.text() === html, need = assetsOf(html);
    const missing = []; for (const u of need) if (!await box.match(u)) missing.push(u);
    if (same && !missing.length) return;
    const got = await Promise.all((same ? missing : need).map(async u => { if (/\?v=/.test(u) && await box.match(u)) return null; const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) throw new Error(u); return [u, r]; }));
    for (const x of got) if (x) await box.put(x[0], x[1]);
    await box.put(HOME, new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } }));
    const want = new Set([HOME, ...need]); for (const k of await box.keys()) if (!want.has(k.url)) await box.delete(k);
}
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(fetch(ROOT, { cache: 'no-cache' }).then(r => r.ok ? keep(r) : null).catch(() => {})); });
self.addEventListener('activate', e => e.waitUntil(Promise.all([self.clients.claim(), caches.keys().then(l => Promise.all(l.filter(k => k.startsWith('orion-shell-') && k !== SHELL).map(k => caches.delete(k))))])));
async function page(e) {
    const saved = () => caches.open(SHELL).then(b => b.match(HOME));
    const net = fetch(e.request.url, { cache: 'no-cache', redirect: 'follow' }).then(r => { if (r.ok) { const copy = r.clone(); e.waitUntil(keep(copy).catch(() => {})); } return r; });
    e.waitUntil(net.catch(() => {}));
    const first = await Promise.race([net.catch(() => null), new Promise(ok => setTimeout(() => ok('slow'), 4000))]);
    if (first && first !== 'slow' && first.ok) return first;
    return await saved() || net;
}
async function asset(req) {
    const box = await caches.open(SHELL);
    if (/\?v=/.test(req.url)) { const hit = await box.match(req.url); if (hit) return hit; return fetch(req); }
    try { const r = await fetch(req); if (r.ok) return r; throw new Error('HTTP ' + r.status); } catch (err) { const hit = await box.match(req.url); if (hit) return hit; throw err; }
}
self.addEventListener('fetch', e => {
    const u = new URL(e.request.url);
    if (e.request.method !== 'GET' || !e.request.url.startsWith(ROOT) || BIG.test(u.pathname)) return;
    if (e.request.mode === 'navigate') { if (u.pathname === new URL(ROOT).pathname || u.pathname.endsWith('/index.html')) e.respondWith(page(e)); return; }
    e.respondWith(asset(e.request));
});
// js/update.js: người dùng chạm "cập nhật" thì cất đủ bản mới rồi mới báo cho trang tải lại
self.addEventListener('message', e => {
    if (e.data !== 'tai-ban-moi') return;
    e.waitUntil(fetch(ROOT, { cache: 'no-cache' }).then(r => r.ok ? keep(r) : null).catch(() => {}).then(() => e.ports[0]?.postMessage('xong')));
});
// ---------- Chuông nhắc khi khóa máy (js/bell.js) ----------
// Gói gõ cửa rỗng, nên lời nhắc lấy ở đây: hai máy đồng bộ thì hỏi đoạn mã Google của Sếp trước (máy kia có thể vừa đổi lịch), không thì lấy bản app đã cất trên máy.
const PHUT = 6e4;
function ngan(put) {
    return new Promise((ok, no) => {
        const q = indexedDB.open('thuky_chuong', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onerror = () => no(q.error);
        q.onsuccess = () => {
            const d = q.result, t = d.transaction('kv', put ? 'readwrite' : 'readonly'), s = t.objectStore('kv'), out = {}; t.oncomplete = () => { d.close(); ok(out); }; t.onerror = t.onabort = () => { d.close(); no(t.error); };
            if (put) Object.entries(put).forEach(([k, v]) => s.put(v, k)); else s.openCursor().onsuccess = e => { const c = e.target.result; if (c) { out[c.key] = c.value; c.continue(); } };
        };
    });
}
async function hoiGoogle(kv) {
    const c = new AbortController(), h = setTimeout(() => c.abort(), 6000);
    try {
        const r = await fetch(kv.link.u, { method: 'POST', credentials: 'omit', signal: c.signal, body: JSON.stringify({ k: kv.link.k, x: 'bao', d: kv.d }) }), b = JSON.parse((await r.json()).d).b, raw = Uint8Array.from(atob(b.slice(1)), x => x.charCodeAt(0));
        const s = b[0] === 'g' ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).text() : new TextDecoder().decode(raw); return JSON.parse(s).map(([t, k, x]) => ({ t: t * PHUT, k, x }));
    } finally { clearTimeout(h); }
}
/** quiet: hiện lại lời vừa kêu, không kêu nữa. iPhone buộc mỗi lần gõ cửa phải hiện một thông báo, không thì thu quyền */
function hien(x, quiet) {
    const d = new Date(x.t || Date.now()), late = x.t && Date.now() - x.t > 3 * PHUT, two = n => String(n).padStart(2, '0');
    return self.registration.showNotification('Orion nhắc Sếp', { body: (late ? `Lúc ${two(d.getHours())}:${two(d.getMinutes())}. ` : '') + x.x, tag: x.k, icon: 'icons/icon-192.png', badge: 'icons/favicon-32.png', data: { k: x.k }, requireInteraction: true, ...(quiet ? { silent: true } : { renotify: true, vibrate: [300, 150, 300, 150, 300] }) });
}
async function goCua() {
    let kv = {}; try { kv = await ngan(); } catch (e) { /* kho trên máy chưa có */ }
    const now = Date.now(), rung = kv.rung || [], had = new Set(rung.map(x => x.k)), from = Math.max(Math.min(kv.seen || 0, now - 3 * PHUT), now - 240 * PHUT);
    if (kv.test > now - 2 * PHUT) { await ngan({ test: 0 }).catch(() => {}); return hien({ k: 'thu', x: 'Chuông chạy tốt. Từ giờ em báo được cả khi Sếp khóa máy.' }); }
    /** Mỗi mục chỉ lấy lời mới nhất đã tới lượt, và chỉ khi lời đó chưa kêu */
    const pick = l => { const m = new Map(); (l || []).filter(x => x.t <= now + 1.5 * PHUT && x.t > from).sort((a, b) => a.t - b.t).forEach(x => m.set(x.k.split('|').slice(0, 2).join('|'), x)); return [...m.values()].filter(x => !had.has(x.k)).slice(-3); };
    let hit = []; if (kv.shared && kv.link) { try { hit = pick(await hoiGoogle(kv)); } catch (e) { hit = pick(kv.list); } if (!hit.length) hit = pick((kv.list || []).filter(x => x.k.startsWith('thu|'))); } else hit = pick(kv.list);
    if (!/iPhone|iPad|Mac OS X/.test(self.navigator.userAgent) && (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).some(c => c.visibilityState === 'visible') && !hit.some(x => x.k.startsWith('thu|'))) return;   // app đang hiện trên máy tính: khung nhắc trong app đã lo
    if (hit.length) { await ngan({ rung: [...rung, ...hit.map(x => ({ k: x.k, t: x.t, x: x.x, at: now }))].slice(-60) }).catch(() => {}); return Promise.all(hit.map(x => hien(x))); }
    const last = rung[rung.length - 1]; return last && now - last.at < 15 * PHUT ? hien(last, true) : hien({ k: 'chung', x: 'Có lời nhắc tới giờ. Chạm để mở app xem.' });
}
self.addEventListener('push', e => e.waitUntil(goCua()));

// Chạm vào thông báo nhắc giờ thì mở lại app
self.addEventListener('notificationclick', e => {
    e.notification.close();
    e.waitUntil(self.clients.matchAll({ type: 'window' }).then(l => { const c = l.find(x => x.url.startsWith(ROOT)); return c ? c.focus() : self.clients.openWindow(ROOT); }));
});
