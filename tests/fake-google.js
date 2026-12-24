// Google giả lập cho bài thử đồng bộ hai máy: chạy đúng đoạn mã Apps Script mà app đưa cho Sếp, kho có đủ giới hạn (9 KB mỗi ô, 500 KB cả kho).
const assert = require('node:assert'), fs = require('fs'), vm = require('vm'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const wait = ms => new Promise(r => setTimeout(r, ms));
const U = 'https://script.google.com/macros/s/AKfycbTESTTESTTESTTESTTEST/exec', K = 'a'.repeat(40), LINK = `${U}#k=${K}`;
/** Phía Google: kho của đoạn mã, lịch, và chính đoạn mã đó */
function google({ old = false } = {}) {
    const props = {}, cals = { 'chung@group.calendar.google.com': new Map(), 'rieng@group.calendar.google.com': new Map() }, box = { props, cals, calls: [], down: false, locked: 0, old, hen: [], go: [], dich: () => 201, nay: () => Date.now() };
    const size = () => Object.entries(props).reduce((n, [k, v]) => n + Buffer.byteLength(k + v), 0);
    const put = (k, v) => { assert.ok(Buffer.byteLength(v) <= 9216, 'ô quá 9 KB'); props[k] = String(v); assert.ok(size() <= 500 * 1024, 'kho quá 500 KB'); };
    const P = { getProperty: k => props[k] ?? null, getProperties: () => ({ ...props }), getKeys: () => Object.keys(props), setProperty: put, setProperties: o => { if (box.cut) { const k = Object.keys(o)[0]; put(k, o[k]); throw new Error('đứt giữa chừng'); } Object.entries(o).forEach(([k, v]) => put(k, v)); }, deleteProperty: k => { delete props[k]; } };
    const cal = (url, o) => {
        if (box.calDown) return [500];
        const p = decodeURIComponent(url.split('/calendar/v3')[1]), m = p.match(/^\/calendars\/([^/]+)\/events(?:\/(.+))?$/), b = o.payload ? JSON.parse(o.payload) : null; box.calls.push(o.method + ' ' + p);
        if (p.startsWith('/users/me')) return [200, { items: Object.keys(cals).map(id => ({ id, summary: 'Thư Ký' })) }];
        const c = m && cals[m[1]]; if (!c) return [404];
        if (o.method === 'post') { if (c.has(b.id)) return [409]; c.set(b.id, b); return [200, b]; }
        if (o.method === 'put') { if (!c.has(m[2])) return [404]; c.set(m[2], b); return [200, b]; }
        if (!c.has(m[2])) return [410]; c.delete(m[2]); return [204];
    };
    const g = { JSON, String, Math, Date: class extends Date { constructor(...a) { a.length ? super(...a) : super(box.nay()); } static now() { return box.nay(); } }, Object, PropertiesService: { getScriptProperties: () => P }, LockService: { getScriptLock: () => ({ waitLock() { box.locked++; }, releaseLock() { box.locked--; } }) }, ScriptApp: {
        getOAuthToken: () => 'BI-MAT', getProjectTriggers: () => { if (box.thieuQuyen) throw new Error('Specified permissions are not sufficient to call ScriptApp.getProjectTriggers. Required permissions: https://www.googleapis.com/auth/script.scriptapp'); return [...box.hen]; }, deleteTrigger: t => { box.hen.splice(box.hen.indexOf(t), 1); },
        newTrigger: f => ({ timeBased: () => ({ everyMinutes: n => { assert.ok([1, 5, 10, 15, 30].includes(n)); return { create: () => { const t = { getHandlerFunction: () => f, n }; box.hen.push(t); return t; } }; } }) }) },
    UrlFetchApp: { fetch: (u, o) => { if (!u.startsWith('https://www.googleapis.com/calendar/')) { box.go.push({ u, ...o, at: box.nay() }); return { getResponseCode: () => box.dich(u), getContentText: () => '' }; } const r = cal(u, o); return { getResponseCode: () => r[0], getContentText: () => JSON.stringify(r[1] || {}) }; } }, ContentService: { MimeType: { JSON: 1, TEXT: 2 }, createTextOutput: t => ({ setMimeType: () => t }) } };
    vm.createContext(g); vm.runInContext(read('js/glink.js'), g); vm.runInContext(g.ThuKyGLink.code(K), g);
    box.g = g;
    box.post = body => g.doPost({ postData: { contents: body } });
    box.ask = q => { const j = JSON.parse(box.post(JSON.stringify({ k: K, ...q }))); return j.e ? j : JSON.parse(j.d); };
    /** Phím tắt iPhone gửi JSON tới địa chỉ có sẵn khóa */
    box.phimTat = (x, t, k = K) => g.doPost({ parameter: { k, ...x }, postData: { type: 'application/json', contents: typeof t === 'string' ? JSON.stringify({ t }) : t.tho } });
    box.get = () => g.doGet({});
    box.fetch = async (u, o) => {
        await wait(1); if (box.down) throw new Error('mạng'); if (box.before) await box.before(JSON.parse(o.body));
        const q = JSON.parse(o.body); if (box.v72 && ['nhan', 'ban'].includes(q.x)) return { status: 200, text: async () => JSON.stringify({ s: 200, d: '{"loi":"la"}' }) }; if (box.old && q.x) return { status: 200, text: async () => '{"e":"cam"}' };
        const t = box.post(o.body); return { status: 200, text: async () => t };
    };
    /** Google gọi các hẹn giờ một lượt */
    box.phut = () => box.hen.forEach(t => g[t.getHandlerFunction()]());
    box.live = () => Object.entries(cals).flatMap(([c, m]) => [...m.values()].map(e => ({ c, ...e })));
    return box;
}
module.exports = { google, U, K, LINK };
