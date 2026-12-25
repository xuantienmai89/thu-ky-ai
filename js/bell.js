/*!
 * Orion — Chuông nhắc (v8.8). Hai phần:
 *  1. App đang mở: khung nhắc giữ nguyên tới khi Sếp bấm, kèm chuông; mở app muộn thì báo cuộc họp đang diễn ra.
 *  2. Khóa máy hoặc đã đóng app: máy đăng ký nhận thông báo (Web Push), đoạn mã Google Apps Script của chính Sếp (js/glink.js) mỗi phút
 *     xem giờ và gõ cửa máy. Gói gõ cửa rỗng: Apple, Google chỉ biết có tiếng gõ, không biết nội dung. sw.js tự tra lời nhắc rồi hiện ra.
 *  Apps Script không ký được ES256 nên máy ký sẵn giấy thông hành cho 14 ngày; mở app là ký tiếp. Khóa ký không rời khỏi máy.
 */
(function (root) {
    'use strict';
    const node = typeof module !== 'undefined' && module.exports, STEP = 20 * 3600, DAYS = 14, MIN = 6e4, DAY = 864e5;

    // ---------- Phần tính toán thuần (tests/bell.test.js) ----------
    const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); return btoa(s); };
    const b64u = u8 => b64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    /** Giấy thông hành ký sẵn: [[hết hạn (giây), JWT]], cách nhau 20 giờ. Apple và Google không nhận giấy còn hạn quá 24 giờ, nên mỗi tờ chỉ dùng trong ngày của nó */
    async function tokens(sign, { aud, sub, now, days = DAYS }) {
        const te = new TextEncoder(), part = o => b64u(te.encode(JSON.stringify(o))), out = [], s = Math.floor(now / 1000);
        for (let exp = s + STEP; exp <= s + days * 86400 + STEP; exp += STEP) { const body = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud, exp, sub }); out.push([exp, body + '.' + b64u(new Uint8Array(await sign(te.encode(body))))]); }
        return out;
    }
    /** Gói lời nhắc cho máy kia tra: [[phút, mã, lời]], nén, vừa một ô 9 KB của Apps Script */
    async function pack(list) {
        for (let n = list.length; ; n = Math.floor(n * .7)) {
            const raw = new TextEncoder().encode(JSON.stringify(list.slice(0, n).map(x => [Math.round(x.at / MIN), x.key, x.text])));
            const s = typeof CompressionStream === 'undefined' ? 'j' + b64(raw) : 'g' + b64(new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()));
            if (s.length <= 8800 || !n) return s;
        }
    }
    const TAIL = '(?: (?:di|em|nhe|nha|giup|voi|a|cho|anh|sep|toi|len|lai|xem|the|nhi|vay|luon|nao))*$', WHAT = '(?:chuong|thong bao|canh bao|loi nhac|nhac)(?: (?:nhac|bao|lich|viec|gio|hop|khi khoa may|khi tat may|tren may|dien thoai))*';
    const VOCAB = new Set('sao tai vi the em e orion thu ky anh a sep toi k ko kg khong chua chang cha thay nghe co nhac lich viec gio hop canh bao thong chuong tieng keu reo hien ra len gi nhi vay nhe ca lai den luc khi app dien thoai may tat khoa man hinh nua roi duoc dc mat cai la nao hay bi loi hong van ma nay do am thanh voi u ha ta day'.split(' '));
    /** Câu nói về chuông nhắc. f: câu đã bỏ dấu, chữ thường */
    function understand(f) {
        if (new RegExp('^(?:tat|bo) (?:tieng )?(?:chuong|am thanh)(?: (?:nhac|bao|lich|viec))*' + TAIL).test(f)) return 'mute';
        if (new RegExp('^(?:bat|mo)(?: lai)? (?:tieng )?(?:chuong|am thanh)(?: (?:nhac|bao|lich|viec))*' + TAIL).test(f)) return 'unmute';
        if (new RegExp('^(?:thu|nghe thu|kiem tra|test|bat|mo|cai|cai dat|cho phep)(?: lai)?(?: cai| phan)? ' + WHAT + TAIL).test(f) && !/^(?:thu|kiem tra|bat|mo|cai) nhac$/.test(f)) return 'open';
        const w = f.split(' '); if (w.length > 16 || !w.every(x => VOCAB.has(x))) return '';
        return /\b(?:khong|k|ko|kg|chua|chang|cha)\b/.test(f) && /\b(?:nhac|chuong|canh bao|thong bao|am thanh|tieng)\b/.test(f) && /\b(?:thay|nghe|keu|reo|hien|co|nhac|bao)\b/.test(f.replace(/\b(?:canh|thong) bao\b/g, '')) ? 'why' : '';
    }
    const api = { tokens, b64u, pack, understand, STEP };
    if (node) { module.exports = api; return; }

    // ---------- Trạng thái ----------
    const LS = 'thuky_bell', $ = id => document.getElementById(id), R = () => root.ThuKyRemind, G = () => root.ThuKyGLink, P = () => root.ThuKyPlanner, V = () => root.ThuKyVoice, link = () => G()?.load() || null, two = n => String(n).padStart(2, '0');
    let st = {}, busy = null, timer = 0, dirty = false, checked = false, told = new Set();
    const save = () => { try { localStorage.setItem(LS, JSON.stringify(st)); } catch (e) { /* bộ nhớ đầy */ } };
    const load = () => { try { st = JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { st = {}; } if (!st.d) st.d = 'b' + Math.random().toString(36).slice(2, 10); if (!st.acked) st.acked = {}; };
    const hm = t => { const d = new Date(t); return `${two(d.getHours())}:${two(d.getMinutes())}`; }, when = t => new Date(t).toDateString() === new Date().toDateString() ? hm(t) : `${hm(t)} ngày ${two(new Date(t).getDate())}/${two(new Date(t).getMonth() + 1)}`;
    const apple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || /Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1, installed = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
    const perm = () => 'Notification' in window ? Notification.permission : 'none', able = () => 'serviceWorker' in navigator && 'PushManager' in window && perm() !== 'none';
    /** on: đang chạy; home: iPhone chưa thêm app ra màn hình chính; no: máy không có; denied: đã từ chối; link: chưa nối vĩnh viễn; old: Google chạy mã cũ; off: bật được ngay */
    function where() {
        if (st.on && perm() === 'granted' && link() && !st.old) return 'on'; if (apple() && !installed()) return 'home'; if (!able()) return 'no';
        return perm() === 'denied' ? 'denied' : !link() ? 'link' : st.old ? 'old' : 'off';
    }
    /** Ngăn nhỏ dùng chung với sw.js */
    async function kv(put) {
        const d = await new Promise((ok, no) => { const q = indexedDB.open('thuky_chuong', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
        try {
            return await new Promise((ok, no) => {
                const t = d.transaction('kv', put ? 'readwrite' : 'readonly'), s = t.objectStore('kv'), out = {}; t.onerror = t.onabort = () => no(t.error); t.oncomplete = () => ok(out);
                if (put) Object.entries(put).forEach(([k, v]) => s.put(v, k)); else s.openCursor().onsuccess = e => { const c = e.target.result; if (c) { out[c.key] = c.value; c.continue(); } };
            });
        } finally { d.close(); }
    }

    // ---------- Khung nhắc khi app đang mở ----------
    const CSS = `.bell-c{pointer-events:auto;background:#fff;color:#0f172a;border:2px solid #f59e0b;border-radius:16px;box-shadow:0 12px 32px rgba(3,18,33,.38);padding:12px 14px;font-size:15px;font-weight:700;line-height:1.4;overflow-wrap:anywhere}.dark .bell-c{background:#0f172a;color:#f1f5f9}
.bell-c div{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}.bell-c button{border:1px solid rgba(100,116,139,.45);border-radius:11px;padding:8px 13px;min-height:42px;font-size:14px;font-weight:700;background:transparent;color:inherit}.bell-c button.p{background:#0B4A7A;border-color:#0B4A7A;color:#fff}`;
    const recKey = x => `${x.kind}|${x.rec.id}`, find = x => ({ E: events, T: tasks, D: delegations }[x.kind] || []).find(r => r.id === x.rec.id), startOf = e => new Date(`${e.date}T${String(e.time).padStart(5, '0')}:00`).getTime(), endOf = e => startOf(e) + (e.duration || 60) * MIN;
    const cards = new Map();   // mục -> { x, el, at, rang }
    function drop(x) { const c = cards.get(recKey(x)); c?.el.remove(); cards.delete(recKey(x)); }
    /** Sếp đã thấy: cất khung, cất luôn thông báo trên màn hình khóa */
    function ack(x) {
        st.acked[x.key] = Date.now(); for (const k of Object.keys(st.acked)) if (Date.now() - st.acked[k] > 2 * DAY) delete st.acked[k]; save(); drop(x);
        navigator.serviceWorker?.getRegistration().then(r => r?.getNotifications({ tag: x.key })).then(l => l?.forEach(n => n.close())).catch(() => {});
    }
    function ring(x) {
        if (!$('bell-style')) { const s = document.createElement('style'); s.id = 'bell-style'; s.textContent = CSS; document.head.appendChild(s); }
        drop(x); const el = document.createElement('section'), text = document.createElement('span'), acts = document.createElement('div'), id = { k: x.kind, id: x.rec.id }; el.className = 'bell-c'; el.dataset.bell = x.key; el.setAttribute('role', 'alert'); text.textContent = '🔔 ' + x.text;
        const b = (label, fn, main) => { const n = document.createElement('button'); n.type = 'button'; n.textContent = label; if (main) n.className = 'p'; n.onclick = () => { ack(x); fn?.(); }; acts.append(n); }, later = n => b(`Nhắc lại sau ${n} phút`, () => root.ThuKyNudge.quick(id, n));
        if (x.kind === 'T') { b('Đã xong', () => root.ThuKyNudge.quick(id), true); later(10); b('Đã biết'); }
        else if (x.kind === 'D') { b(`Soạn tin hỏi ${x.rec.assignee}`, () => P().chase(x.rec.assignee), true); later(10); b('Đã biết'); }
        else { b('Đã biết', null, true); if (!x.rec.work) x.now ? (b('Ghi nhanh', () => root.ThuKyMinutes.desk(x.rec)), root.ThuKyRec?.supported() && !root.ThuKyRec.state && b('🎙 Ghi âm', () => root.ThuKyRec.open(x.rec))) : b('Chuẩn bị', () => root.ThuKyOffice.prep(x.rec)); if (!x.now && startOf(x.rec) - Date.now() > 6 * MIN) later(5); }
        el.append(text, acts); $('toast-container').prepend(el); cards.set(recKey(x), { x, el, at: Date.now(), rang: 1 });
        for (const c of [...cards.values()].slice(0, -5)) drop(c.x);   // nhiều quá thì che hết màn hình
    }
    /** Mở app khi cuộc họp đã bắt đầu quá 10 phút mà Sếp chưa thấy lời nhắc nào của nó */
    function ongoing(now) {
        return meetings().filter(e => !e.work && /^\d{1,2}:\d{2}$/.test(e.time || '') && e.date).filter(e => { const s = startOf(e), id = `E|${e.id}|${e.date}|${e.time}|`; return now - s >= 10 * MIN && now - s < 180 * MIN && now < endOf(e) && !Object.keys(st.acked).some(k => k.startsWith(id)) && !cards.has(`E|${e.id}`); })
            .map(e => ({ key: `E|${e.id}|${e.date}|${e.time}|on`, kind: 'E', rec: e, now: true, text: `Đang diễn ra từ ${e.time}: ${e.isConfidential ? 'một lịch Mật' : e.title}` }));
    }
    /** Cất khung của việc đã xong, đã xóa, đã dời, họp đã tan */
    function tidy() { for (const { x } of [...cards.values()]) { const r = find(x); if (!r || r.status === 'done' || (x.kind === 'E' && (!x.key.startsWith(`E|${r.id}|${r.date}|${r.time}|`) || Date.now() > endOf(r)))) drop(x); } }
    /** Đang ghi âm cuộc họp này thì khỏi nhắc nó nữa */
    function seen(id) { for (const { x } of [...cards.values()]) if (x.kind === 'E' && x.rec.id === id) ack(x); }
    /** index.html gọi mỗi 30 giây và mỗi lần quay lại app. list: ThuKyRemind.due(...) */
    function check(list) {
        tidy(); const now = Date.now(), fresh = [...list, ...ongoing(now)].filter(x => !told.has(x.key) && !st.acked[x.key]).filter(x => { const same = x.kind === 'E' && root.ThuKyRec?.event === x.rec.id; if (same) { told.add(x.key); ack(x); } return !same; }); if (!fresh.length) return again(now);
        fresh.forEach(x => {
            told.add(x.key); ring(x); root.ThuKyNudge.fired(x); V().remind(x.text); if (navigator.vibrate && !root.ThuKyRec?.live) navigator.vibrate([200, 100, 200]);
            // Chuông ngoài app đang bật thì sw.js lo thông báo, trừ khi trang đang hiện trên máy tính (sw.js nhường)
            if (settings.meetingNotify && (where() !== 'on' || !document.hidden && !apple())) R().notify('Orion nhắc Sếp', x.text, x.key);
        });
        chime();
    }
    /** Đúng giờ mà Sếp chưa bấm thì kêu thêm hai lần, sau 30 giây và 90 giây */
    function again(now) { const l = [...cards.values()].filter(c => c.x.now && c.rang < 3 && now - c.at >= [0, 25, 85][c.rang] * 1000); if (l.length) { l.forEach(c => c.rang++); chime(); } }

    // ---------- Tiếng chuông ----------
    let ctx = null, rest = 0;
    const audio = () => { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; if (!ctx || ctx.state === 'closed') ctx = new A(); return ctx; };
    /** Trình duyệt chỉ cho phát tiếng sau khi người dùng đã chạm vào trang: mở khóa ngay ở cú chạm đầu tiên rồi cho nghỉ */
    function unlock() { if (settings.bellMute) return; try { const c = audio(); c?.resume().then(() => { if (Date.now() > rest) c.suspend(); }, () => {}); ['touchend', 'click', 'keydown'].forEach(t => document.removeEventListener(t, unlock, true)); } catch (e) { /* máy không có loa */ } }
    const listenTap = () => ['touchend', 'click', 'keydown'].forEach(t => document.addEventListener(t, unlock, true));
    async function chime(force) {
        if (!force && (settings.bellMute || V().active || V().listening || root.ThuKyEar?.open)) return false;   // đang nghe Sếp nói thì chỉ hiện chữ
        if (root.ThuKyRec?.live) return false;   // đang ghi âm cuộc họp: không kêu giữa phòng họp, không lọt vào bản ghi
        try {
            const c = audio(); if (!c) return false; rest = Date.now() + 3200; await Promise.race([c.resume(), new Promise(ok => setTimeout(ok, 600))]); if (c.state !== 'running') return false;
            const t0 = c.currentTime + .05; [0, 1.35].forEach(o => [[0, 880], [.2, 1174.66], [.4, 1567.98]].forEach(([d, f]) => { const osc = c.createOscillator(), g = c.createGain(), t = t0 + o + d; osc.type = 'triangle'; osc.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.5, t + .015); g.gain.exponentialRampToValueAtTime(.0001, t + .85); osc.connect(g).connect(c.destination); osc.start(t); osc.stop(t + .9); }));
            setTimeout(() => { if (Date.now() >= rest) c.suspend().catch(() => {}); }, 3300); return true;
        } catch (e) { return false; }
    }

    // ---------- Chuông khi khóa máy ----------
    const old = r => r?.loi === 'la', plan = () => {
        const now = Date.now(), end = new Date(now); end.setHours(24 * 13, 0, 0, 0);
        const l = R().plan({ events: events.filter(e => !isNews(e)), tasks, delegations, from: now - 4 * 36e5, to: end.getTime(), lead: settings.gcalReminderMin || 15, taskLead: settings.gcalTaskLeadMin || 60, nag: R().nagAfter(settings.nagMin) });
        if (st.test > now - 10 * MIN) l.push({ at: st.test, key: 'thu|' + st.test, text: 'Chuông chạy tốt. Từ giờ em báo được cả khi Sếp khóa máy.' }); return l.sort((a, b) => a.at - b.at);
    };
    async function keys() {
        const k = (await kv()).keys; if (k) return k; const p = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
        const out = { priv: p.privateKey, pub: new Uint8Array(await crypto.subtle.exportKey('raw', p.publicKey)) }; await kv({ keys: out }); return out;
    }
    const same = (sub, pub) => { const a = sub.options?.applicationServerKey; return !a || b64u(new Uint8Array(a)) === b64u(pub); };
    /** Lấy địa chỉ nhận thông báo của máy này. Trên iPhone lần đầu phải nằm trong cú chạm */
    async function subscribe(k) {
        const m = (await Promise.race([navigator.serviceWorker.ready, new Promise((ok, no) => setTimeout(() => no(Object.assign(new Error('sw'), { name: 'AbortError' })), 10000))])).pushManager; let s = await m.getSubscription(); if (s && !same(s, k.pub)) { await s.unsubscribe(); s = null; }
        s = s || await m.subscribe({ userVisibleOnly: true, applicationServerKey: k.pub }); if (s.endpoint !== st.ep) { st.ep = s.endpoint; st.exp = 0; } return s;
    }
    /** Gửi các mốc giờ lên đoạn mã Google. whole: gửi lại cả địa chỉ máy và giấy thông hành */
    async function send(whole) {
        const l = link(); if (!st.on || !l) return; const now = Date.now(), twin = !!root.ThuKyTwin?.on, list = plan(), k = await keys(), n = twin ? 'chung' : st.d, was = (await kv()).link;
        if (was && was.u !== l.u) G().store(was, { x: 'chuong', d: st.d, may: null }).catch(() => {});   // đổi sang liên kết khác: đoạn mã cũ thôi gõ cửa
        await kv({ list: list.map(x => ({ t: x.at, k: x.key, x: x.text })), link: l, d: st.d, shared: twin, seen: document.hidden ? now - 1000 : now });
        if (!checked) { try { await subscribe(k); checked = true; } catch (e) { if (perm() !== 'granted' || e.name === 'NotAllowedError') { st.on = false; st.lost = 1; save(); P().renderCard(); return; } } }
        const wait = twin && !(now - root.ThuKyTwin.at < 3 * MIN);   // chưa gộp với máy kia thì chưa gửi mốc giờ, kẻo đè mất lịch vừa ghi bên đó. Đồng bộ xong sẽ gọi lại
        const next = list.filter(x => x.at > now), sig = l => JSON.stringify(l.filter(x => x[0] > now)), mine = next.map(x => [x.at, x.text]), g = [...new Set(list.filter(x => x.at > now - 3 * MIN).map(x => Math.round(x.at / MIN)))]; whole = whole || st.u !== l.u || st.n !== n || !(st.exp * 1000 - now > 9 * DAY);
        dirty = wait; if (!whole && (wait || sent && sig(sent) === sig(mine))) return;
        const q = { x: 'chuong', d: st.d, n, ...(wait ? {} : { g, ...(twin ? { b: await pack(list.filter(x => x.at > now - 10 * MIN)) } : {}) }) };
        if (whole) { const u = new URL(st.ep), t = await tokens(b => crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k.priv, b), { aud: u.origin, sub: location.origin + location.pathname.replace(/[^/]*$/, ''), now }); q.may = { e: st.ep, p: b64u(k.pub), n, t }; st.exp = t[t.length - 1][0]; }
        let r; try { r = await G().store(l, q); } catch (e) { dirty = true; if (whole) st.exp = 0; if (e.old) st.old = 1; save(); throw e; }
        if (old(r)) { st.old = 1; save(); throw Object.assign(new Error('mã cũ'), { old: true }); }
        if (!r.co && !whole) return send(true);   // Google đã bỏ máy này (thông báo từng bị tắt): đăng ký lại
        if (!wait) sent = mine; Object.assign(st, { u: l.u, n, at: now, run: r.r || 0, code: r.s || '', next: next.length }); delete st.old; delete st.err; save();
    }
    let sent = null;   // các mốc đã gửi lần gần nhất
    function push(whole) { clearTimeout(timer); if (busy) return busy.then(() => push(whole), () => push(whole)); return busy = send(whole).finally(() => { busy = null; }); }
    /** Dữ liệu vừa đổi: gửi sớm, vì iPhone có thể đóng app ngay sau đó */
    function touch() { tidy(); if (!st.on) return; dirty = true; clearTimeout(timer); timer = setTimeout(() => push().catch(() => {}), 1200); }

    async function turnOn(k) {
        if (perm() !== 'granted' && await Notification.requestPermission() !== 'granted') return 'denied';
        await subscribe(k); st.on = true; st.since = Date.now(); delete st.lost; checked = true; save();
        try { await push(true); } catch (e) { st.on = false; save(); throw e; }
        if (dirty) root.ThuKyTwin?.run(); await kv({ test: Date.now() }); const r = await G().store(link(), { x: 'thu', d: st.d }); st.code = r.s + ' ' + Date.now(); save(); if (!(r.s >= 200 && r.s < 300)) throw Object.assign(new Error('mã ' + r.s), { code: r.s });
        return 'on';
    }
    async function turnOff() {
        const l = link(); st.on = false; delete st.old; sent = null; save(); clearTimeout(timer);
        try { await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription().then(s => s?.unsubscribe()); } catch (e) { /* đã gỡ */ }
        if (l) await G().store(l, { x: 'chuong', d: st.d, may: null }).catch(() => {});
    }

    /** Sếp bấm Ngắt kết nối Google: báo đoạn mã thôi gõ cửa máy này trước khi quên liên kết */
    function unlink() { if (st.on) turnOff().then(render); }

    // ---------- Trang Chuông nhắc ----------
    const UPDATE = { title: 'Cập nhật mã để báo khi khóa máy', where: 'Chuông nhắc', test: async l => { const v = await G().store(l, { x: 'ban' }); if (!(v.ban >= 4)) throw Object.assign(new Error('cu'), { old: true }); await G().store(l, { x: 'chuong', d: 'kiem-tra', may: null }); }, done: () => { delete st.old; save(); open(); } };
    const HOME = '<ol style="list-style:decimal;padding-left:22px"><li>Mở trang này bằng <b>Safari</b>.</li><li>Bấm nút <b>Chia sẻ</b> (hình vuông có mũi tên lên).</li><li>Chọn <b>Thêm vào Màn hình chính</b>, bấm <b>Thêm</b>.</li><li>Mở app từ biểu tượng mới, vào lại Cài đặt → Chuông nhắc.</li></ol>';
    const DENIED = () => apple() ? 'Máy đang chặn thông báo của app. Vào Cài đặt của iPhone → Thông báo → Thư Ký, bật Cho phép thông báo và Âm thanh, rồi mở lại app.' : 'Trình duyệt đang chặn thông báo của trang này. Bấm biểu tượng bên trái địa chỉ trang → Thông báo → Cho phép, rồi tải lại trang.';
    async function open() {
        const { sheet, btn, acts } = P().ui, box = sheet('Chuông nhắc', '<p class="pl-h">Khi khóa máy hoặc đã đóng app</p><p id="bl-st" role="status"></p><div id="bl-a"></div><p class="pl-h" style="margin-top:20px">Khi app đang mở</p><p id="bl-in"></p><div id="bl-b"></div>'), q = s => box.querySelector(s), here = () => box.isConnected;
        const inApp = () => {
            q('#bl-in').textContent = `Tới giờ thì hiện khung nhắc, giữ tới khi Sếp bấm${settings.bellMute ? '. Chuông đang tắt.' : ', kèm chuông.' + (apple() ? ' iPhone gạt sang im lặng thì chỉ hiện khung.' : '')}`; q('#bl-b').replaceChildren();
            acts(q('#bl-b'), btn('🔊 Nghe thử', async () => { if (!await chime(true)) showToast('Máy chưa phát được tiếng. Sếp kiểm tra loa giúp em.', 'error'); }), btn(settings.bellMute ? 'Bật chuông' : 'Tắt chuông', () => { mute(!settings.bellMute); inApp(); }));
        };
        const say = (t, bad) => { if (!here()) return; q('#bl-st').innerHTML = ''; q('#bl-st').className = bad ? 'pl-warn' : ''; q('#bl-st').textContent = t; }, put = (...b) => { if (!here()) return; q('#bl-a').replaceChildren(); if (b.length) acts(q('#bl-a'), ...b); };
        const later = btn => { btn.disabled = true; btn.textContent = 'Đang làm…'; };
        inApp(); draw();
        async function draw() {
            const w = where();
            if (w === 'on') return drawOn(); if (w === 'no') return say(apple() ? 'iPhone cần iOS 16.4 trở lên mới báo được khi khóa máy.' : 'Trình duyệt này không nhận được thông báo khi app đã đóng. Sếp dùng Chrome hoặc Edge giúp em.', true);
            if (w === 'home') { say(''); q('#bl-st').innerHTML = '<b>iPhone chỉ cho app báo khi khóa máy nếu app nằm trên Màn hình chính.</b>' + HOME; return; }
            if (w === 'denied') return say(DENIED(), true);
            if (w === 'link') { say('Muốn báo khi khóa máy thì cần Kết nối vĩnh viễn: đoạn mã trong tài khoản Google của Sếp canh giờ và gõ cửa máy này. Miễn phí, làm một lần.'); put(btn('Kết nối vĩnh viễn', () => { P().closeSheet(); G().open(); }, 'p'), ...(perm() === 'default' ? [btn('Chỉ báo khi app đang mở', async () => { settings.meetingNotify = await Notification.requestPermission() === 'granted'; saveAllData(); draw(); })] : [])); return; }
            say('Đang hỏi Google…'); put(); const k = await keys().catch(() => null); let v = {}, e0 = null; try { v = await G().store(link(), { x: 'ban' }); } catch (e) { e0 = e; }
            if (!here()) return; if (e0 && !e0.old) { say(G().explain(e0, navigator.onLine !== false), true); return put(btn('Thử lại', draw, 'p')); }
            if (!(v.ban >= 4)) { st.old = 1; save(); say('Đoạn mã trong tài khoản Google của Sếp là bản cũ, chưa biết canh giờ. Cần thay một lần trên máy tính, khoảng 2 phút.'); return put(btn('Cập nhật mã', () => G().update(UPDATE), 'p')); }
            if (st.old) { delete st.old; save(); } if (!k) return say('Máy không cho lưu khóa thông báo. Sếp tắt chế độ duyệt riêng tư rồi thử lại giúp em.', true);
            say((st.lost ? 'Máy đã ngừng nhận thông báo, cần bật lại. ' : 'Chưa bật trên máy này. ') + 'Bấm nút dưới, máy hỏi thì chọn Cho phép.');
            const go = btn('Bật báo khi khóa máy', async () => {
                later(go); try { if (await turnOn(k) === 'denied') { say(DENIED(), true); return put(); } P().renderCard(); render(); drawOn(true); }
                catch (e) { say(fault(e), true); put(btn('Thử lại', draw, 'p'), ...(authErr(e) ? [btn('Cập nhật mã', () => G().update(UPDATE))] : [])); }
            }, 'p'); put(go);
        }
        function drawOn(justNow) {
            const next = plan().filter(x => x.at > Date.now()), bad = st.code && !/^2/.test(st.code), dead = st.since && Date.now() - st.since > 15 * MIN && st.at - st.run > 15 * MIN;
            say(justNow ? 'Đã bật, em vừa gửi một thông báo thử. Sếp thấy chưa?' : bad ? `Lần gõ cửa gần nhất không tới được máy (mã ${st.code.split(' ')[0]}). Sếp bấm Bật lại giúp em.` : dead ? 'Google chưa chạy đồng hồ canh giờ. Sếp cập nhật lại mã trên máy tính, nhớ cho phép đủ các ô quyền.' : next.length ? `Đang bật trên máy này. Đã hẹn ${next.length} lời nhắc, gần nhất ${when(next[0].at)}: ${next[0].text.replace(/[.…]+$/, '')}.` : 'Đang bật trên máy này. Hiện chưa có lời nhắc nào sắp tới.', !justNow && (bad || dead));
            const t = btn('Thử khi khóa máy', async () => {
                later(t); st.test = Math.ceil((Date.now() + 75e3) / MIN) * MIN; save(); try { await push(); if (dirty) await root.ThuKyTwin.run().then(() => push()); if (dirty) throw new Error('chưa gửi được'); say(`Sếp khóa máy lại đi ạ. Khoảng ${hm(st.test)} máy sẽ kêu.`); put(); } catch (e) { delete st.test; say(fault(e), true); put(btn('Thử lại', draw, 'p')); }
            }, 'p');
            put(...(bad ? [btn('Bật lại', async () => { await turnOff(); draw(); }, 'p')] : dead ? [btn('Cập nhật mã', () => G().update(UPDATE), 'p')] : [t]), btn('Tắt trên máy này', async e => { later(e.target); await turnOff(); render(); draw(); }));
            q('#bl-a').insertAdjacentHTML('beforeend', `<p style="margin-top:10px;font-size:13.5px;color:#64748b">${apple() ? 'Có thông báo mà không nghe tiếng: xem nút gạt im lặng, chế độ Tập trung, và Cài đặt iPhone → Thông báo → Thư Ký → Âm thanh.' : 'Trên máy tính, Chrome phải đang chạy thì mới báo được, app có thể đã đóng.'} Máy tắt nguồn hoặc mất mạng thì báo khi có lại.</p>`);
        }
    }
    const authErr = e => /permission|authoriz|ACCESS_TOKEN|script\.scriptapp|quyền/i.test(String(e?.why || '')) || e?.why === 'trang';
    const fault = e => e?.name === 'NotAllowedError' ? DENIED() : e?.name === 'AbortError' ? 'Máy chưa đăng ký được với dịch vụ thông báo. Sếp kiểm tra mạng rồi thử lại giúp em.' : authErr(e) ? 'Google chưa cho đoạn mã canh giờ. Trên máy tính, làm lại phần Cập nhật mã, ở bước 3 nhớ đánh dấu hết các ô quyền.' : e?.code >= 400 && e.code < 500 && !e.link ? `Dịch vụ thông báo không nhận (mã ${e.code}). Sếp bấm Thử lại, vẫn vậy thì bấm Báo lỗi trong Cài đặt giúp em.` : G().explain(e, navigator.onLine !== false);
    function mute(on) { settings.bellMute = on; saveAllData(); if (!on) unlock(); render(); }

    // ---------- Gắn vào app ----------
    const words = () => ({ on: 'Đang bật: khóa máy vẫn báo.', home: 'Chưa bật khi khóa máy: cần thêm app ra Màn hình chính.', no: 'Máy này không báo được khi đóng app.', denied: 'Thông báo đang bị chặn trên máy này.', link: 'Chưa bật khi khóa máy.', old: 'Chưa bật khi khóa máy: cần cập nhật mã Google một lần.', off: 'Chưa bật khi khóa máy.' })[where()] + (settings.bellMute ? ' Chuông trong app đang tắt.' : '');
    function render() { const el = $('set-bell-status'); if (el) el.textContent = words(); }
    /** Thẻ Hôm nay: mời bật khi có lời nhắc sắp tới */
    function card(bd) {
        const w = where(); if (['on', 'no'].includes(w) || settings.bellAsk > Date.now() || !(st.lost || events.length || tasks.length)) return; const now = Date.now();
        if (!st.lost && !R().plan({ events: meetings(), tasks, delegations, from: now, to: now + 7 * DAY, max: 1 }).length) return; const { row, btn } = P().ui;
        row(bd, st.lost ? 'Chuông khi khóa máy vừa bị tắt' : 'Chưa bật báo khi khóa máy', 'Bật thì tới giờ máy kêu, kể cả khi đã đóng app. Miễn phí', btn('Bật chuông', open), btn('Để sau', () => { settings.bellAsk = Date.now() + 7 * DAY; delete st.lost; save(); saveAllData(); P().renderCard(); }));
    }
    function handleLocal(f) {
        const k = understand(f); if (!k) return null; const on = where() === 'on';
        if (k === 'mute') { mute(true); return { reply: `Dạ, em tắt chuông trong app. Tới giờ khung nhắc vẫn hiện ạ.${on ? ' Thông báo khi khóa máy vẫn kêu, muốn tắt thì Sếp vào Cài đặt → Chuông nhắc.' : ''}` }; }
        if (k === 'unmute') { mute(false); if (on) return { reply: 'Dạ, em bật chuông rồi ạ.' }; }
        open(); return k === 'why' ? { reply: on ? 'Dạ, máy này đang bật chuông. Em vừa mở trang Chuông nhắc, Sếp bấm Thử khi khóa máy để kiểm tra giúp em ạ.' : `Dạ, em xin lỗi Sếp. ${words()} Em vừa mở trang Chuông nhắc, Sếp làm theo là tới giờ máy kêu ạ.`, tools: [{ label: 'Mở Chuông nhắc', run: open }] } : { opened: true };
    }
    function init() {
        if (settings.bellV !== 1) { settings.bellV = 1; settings.meetingNotify = true; }   // trước v8.8 mục này tắt sẵn nên không ai thấy; máy vẫn hỏi quyền trước khi hiện
        listenTap();
        document.addEventListener('visibilitychange', () => { if (!st.on) return; if (document.hidden) dirty ? push().catch(() => {}) : kv({ seen: Date.now() }).catch(() => {}); else { checked = false; touch(); } });
        document.addEventListener('visibilitychange', () => { if (!document.hidden) listenTap(); });   // iPhone ngắt loa khi rời app: chờ cú chạm kế tiếp để mở lại
        window.addEventListener('online', touch); setInterval(() => { if (!document.hidden) touch(); }, MIN); if (st.on) setTimeout(touch, 2500); render();
    }
    load();   // đồng hồ của index.html có thể gọi check() trước init()
    /** Sếp xóa sạch dữ liệu máy này: bỏ khung đang hiện và lời nhắc cất cho sw.js. Mốc giờ trên Google tự rỗng theo ở lần gửi kế tiếp */
    function clear() { for (const c of [...cards.values()]) drop(c.x); st.acked = {}; told = new Set(); save(); if (st.on) kv({ list: [], rung: [] }).catch(() => {}); }
    root.ThuKyBell = { ...api, init, check, chime, open, touch, clear, seen, unlink, card, handleLocal, render, words, get state() { return where(); }, _: { plan, push, kv, turnOn, turnOff, keys, get st() { return st; }, cards } };
})(typeof window !== 'undefined' ? window : globalThis);
