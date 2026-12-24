// Đồng bộ hai máy: chạy js/twin.js, js/gcal-sync.js, js/glink.js thật và đúng đoạn mã Apps Script app đưa cho Sếp,
// với Google giả lập trong tests/fake-google.js.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), vm = require('vm'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const wait = ms => new Promise(r => setTimeout(r, ms));
const { google, K, LINK } = require('./fake-google.js');
/** Một máy: đủ các biến và hàm mà index.html cung cấp */
function machine(net, { disk = {}, cal = '', ua = 'Windows' } = {}) {
    const g = {
        console, setTimeout: (f, ms) => { const t = setTimeout(f, ms >= 200 && ms < 1000 ? ms / 100 : ms); if (ms >= 1000) t.unref(); return t; }, clearTimeout, setInterval: () => 0, clearInterval() {}, TextEncoder, TextDecoder, CompressionStream, DecompressionStream, Response, Blob, btoa, atob, crypto: globalThis.crypto, URL, URLSearchParams, Date,
        location: { origin: 'https://x', pathname: '/' }, navigator: { userAgent: ua }, document: { getElementById: () => null, addEventListener() {}, head: { appendChild() {} }, createElement: () => ({}), hidden: false, activeElement: null },
        localStorage: { getItem: k => disk[k] ?? null, setItem: (k, v) => { disk[k] = v; }, removeItem: k => { delete disk[k]; } },
        tasks: [], events: [], notes: [], delegations: [], contacts: [], weeklyReviews: [], memories: [], MEM_MAX: 200, settings: { gcalPush: true, gcalDigest: false }, toasts: [],
        persistLocal() {}, openSettingsModal() {}, addEventListener() {}, saveMemories() {}, renderMemoryList() {}, ThuKyCommands: { renderAll() {} }, ThuKyVault: { snaps: 0, dailySnap() { this.snaps++; return Promise.resolve(); } }
    };
    g.showToast = (t, k, a) => g.toasts.push({ t, a }); g.window = g; g.fetch = (u, o) => net.fetch(u, o);
    disk.thuky_glink = disk.thuky_glink || LINK;
    vm.createContext(g); for (const f of ['core', 'glink', 'remind', 'gcal-sync', 'twin']) vm.runInContext(read(`js/${f}.js`), g);
    if (disk.data) Object.assign(g, JSON.parse(disk.data));
    g.saveAllData = () => { g.ThuKySync.onSave(); g.ThuKyTwin.touch(); const { tasks, events, notes, delegations, contacts, weeklyReviews, memories } = g; disk.data = JSON.stringify({ tasks, events, notes, delegations, contacts, weeklyReviews, memories }); };
    g.ThuKySync.init(); if (cal && !g.ThuKySync.meta.calendarId) g.ThuKySync.meta.calendarId = cal; g.ThuKyTwin.init();
    return { g, disk, T: g.ThuKyTwin, S: g.ThuKySync, save: () => g.saveAllData(), sync: () => g.ThuKyTwin.run(), idle: async () => { for (let i = 0; i < 300; i++) { await g.ThuKySync.flush(); if (!g.ThuKySync.pendingCount()) return; await wait(5); } } };
}
const ids = l => [...l.map(x => x.id)].sort(), C = 'chung@group.calendar.google.com', R = 'rieng@group.calendar.google.com';
const task = (id, title = 'Việc ' + id, o = {}) => ({ id, title, status: 'todo', dueDate: '', subtasks: [], ...o });
const ev = (id, title = 'Họp ' + id, time = '09:00') => ({ id, title, date: '2027-01-05', time, duration: 60, location: '' });

test('hai máy có dữ liệu riêng: gộp đủ cả hai phía, sửa và xóa truyền sang nhau', async () => {
    const G = google(), a = machine(G), b = machine(G, { ua: 'iPhone' });
    a.g.tasks.push(task('a1')); a.g.notes.push({ id: 'n1', title: 'Biên bản', content: 'Đã chốt lãi suất' }); a.g.contacts.push({ id: 'c1', name: 'Lan' }); a.g.memories.push({ id: 'mem_1', text: 'Báo cáo ngắn gọn', createdAt: 1000 }); a.save();
    b.g.tasks.push(task('b1')); b.g.events.push(ev('b2')); b.g.settings.dayPlan = { date: '2026-12-23', top: ['b1'] }; b.save();
    await a.sync(); await b.sync(); await a.sync();
    for (const m of [a, b]) { assert.deepEqual(ids(m.g.tasks), ['a1', 'b1']); assert.deepEqual(ids(m.g.events), ['b2']); assert.equal(m.g.notes[0].content, 'Đã chốt lãi suất'); assert.equal(m.g.contacts[0].name, 'Lan'); assert.equal(m.g.memories[0].text, 'Báo cáo ngắn gọn'); assert.equal(m.g.settings.dayPlan.top[0], 'b1'); }
    assert.match(b.g.toasts.map(x => x.t).join(), /nhận thêm 4 mục/); assert.equal(b.g.ThuKyVault.snaps, 1, 'giữ một bản trước khi gộp');
    a.g.tasks.find(t => t.id === 'b1').title = 'Đổi tên'; a.g.tasks.splice(a.g.tasks.findIndex(t => t.id === 'a1'), 1); a.g.memories.length = 0; a.save();
    await a.sync(); await b.sync(); assert.deepEqual(b.g.tasks.map(t => t.title).join(), 'Đổi tên'); assert.equal(b.g.memories.length, 0);
    await b.sync(); await a.sync(); assert.equal(a.g.tasks.length, 1, 'mục đã xóa không quay lại'); assert.match(a.T.status(), /Máy kia: iPhone/); assert.equal(G.locked, 0);
});
test('không có gì đổi: chỉ hỏi số thứ tự, không ghi lại', async () => {
    const G = google(), a = machine(G); a.g.tasks.push(task('a1')); a.save(); await a.sync(); const v = JSON.parse(G.props.dau).v, seen = []; G.before = q => seen.push(q.x + q.v);
    await a.sync(); await a.sync(); assert.deepEqual(seen, ['lay' + v, 'lay' + v]); assert.equal(JSON.parse(G.props.dau).v, v);
});
test('hai máy ghi cùng lúc: đọc lại rồi ghép, không mất mục nào', async () => {
    const G = google(), a = machine(G), b = machine(G); await a.sync(); await b.sync();
    a.g.tasks.push(task('a1')); a.save(); b.g.tasks.push(task('b1')); b.save();
    let once = false; G.before = async q => { if (q.x === 'ghi' && !once) { once = true; await b.sync(); } };
    await a.sync(); G.before = null; await b.sync(); assert.deepEqual(ids(a.g.tasks), ['a1', 'b1']); assert.deepEqual(ids(b.g.tasks), ['a1', 'b1']);
});
test('Sếp sửa trong lúc đang chờ Google: bản sửa không bị đè', async () => {
    const G = google(), a = machine(G), b = machine(G); a.g.tasks.push(task('x')); a.save(); await a.sync(); await b.sync();
    a.g.tasks[0].title = 'Máy A'; a.save(); await a.sync(); await wait(3);
    let once = false; G.before = q => { if (q.x === 'lay' && !once) { once = true; b.g.tasks[0].title = 'Máy B sửa sau'; b.save(); } };
    await b.sync(); G.before = null; await a.sync(); assert.equal(b.g.tasks[0].title, 'Máy B sửa sau'); assert.equal(a.g.tasks[0].title, 'Máy B sửa sau');
});
test('cùng một mục ghi tay ở cả hai máy: gộp làm một, bù ô còn trống, Google không nhắc đôi', async () => {
    const G = google(), a = machine(G, { cal: C }), b = machine(G, { cal: C });
    a.g.contacts.push({ id: 'c1', name: 'Lan', phone: '' }); a.g.events.push(ev('e1', 'Họp phòng')); a.save(); await a.idle(); await a.sync();
    b.g.contacts.push({ id: 'c9', name: ' lan ', phone: '0900' }); b.g.events.push(ev('e9', 'Họp phòng')); b.save(); await b.idle(); assert.equal(G.live().length, 2);
    await b.sync(); await b.idle(); await a.sync(); await a.idle();
    for (const m of [a, b]) { assert.deepEqual(ids(m.g.contacts), ['c1']); assert.equal(m.g.contacts[0].phone, '0900'); assert.deepEqual(ids(m.g.events), ['e1']); }
    assert.equal(G.live().length, 1);
    a.g.tasks.push(task('t1', 'Gọi khách'), task('t2', 'Gọi khách')); a.save(); await a.sync(); await b.sync(); assert.equal(b.g.tasks.length, 2, 'hai việc trùng tên trên cùng một máy là cố ý');
});
test('hai máy từng ghi vào hai lịch Google khác nhau: dồn về một lịch, đổi giờ không để lại nhắc cũ', async () => {
    const G = google(), a = machine(G, { cal: C }), b = machine(G, { cal: R });
    a.g.events.push(ev('e1')); a.save(); await a.idle(); b.g.events.push(ev('e2')); b.save(); await b.idle(); assert.deepEqual(G.live().map(e => e.c).sort(), [C, R]);
    await a.sync(); await b.sync(); await b.idle(); assert.equal(b.S.meta.calendarId, C); assert.deepEqual(G.live().map(e => e.c), [C, C]);
    b.g.events.find(e => e.id === 'e1').time = '15:00'; b.save(); await b.idle(); await b.sync(); await a.sync(); await a.idle();
    const l = G.live().filter(e => /e1/.test(e.summary)); assert.equal(l.length, 1); assert.match(l[0].start.dateTime, /T15:00/);
    a.g.events.splice(a.g.events.findIndex(e => e.id === 'e2'), 1); a.save(); await a.sync(); await b.sync(); await a.idle(); await b.idle(); assert.equal(G.live().length, 1);
});
test('lịch đọc từ Google chính không gửi sang máy kia', async () => {
    const G = google(), a = machine(G), b = machine(G); a.g.events.push({ ...ev('ga'), gext: { cal: 'primary' } }); a.save(); await a.sync(); await b.sync(); assert.equal(b.g.events.length, 0); assert.equal(a.g.events.length, 1);
});
test('mất mạng, đứt giữa lúc ghi, đóng mở app: không mất dữ liệu', async () => {
    const G = google(), a = machine(G), b = machine(G); a.g.tasks.push(task('a1')); a.save(); await a.sync();
    G.down = true; a.g.tasks.push(task('a2')); a.save(); await a.sync(); assert.match(a.T.status(), /thử lại/); G.down = false;
    G.cut = true; await a.sync(); assert.match(a.T.status(), /đứt/); G.cut = false; await b.sync(); assert.deepEqual(ids(b.g.tasks), ['a1'], 'bản cũ còn nguyên'); assert.equal(G.locked, 0);
    a.g.tasks.splice(0, 1); a.save();   // xóa a1 rồi đóng app ngay
    const a2 = machine(G, { disk: a.disk }); await a2.sync(); await b.sync(); assert.deepEqual(ids(b.g.tasks), ['a2']);
    // Máy mất sạch dữ liệu (cài lại): lấy về đủ, không xóa máy kia
    const c = machine(G); await c.sync(); assert.deepEqual(ids(c.g.tasks), ['a2']); await b.sync(); assert.equal(b.g.tasks.length, 1);
    // Trình duyệt chỉ mất phần dữ liệu, còn nhật ký: cũng lấy về đủ
    delete a2.disk.data; const d = machine(G, { disk: a2.disk }); await d.sync(); assert.deepEqual(ids(d.g.tasks), ['a2']);
});
test('xóa sạch một máy: máy kia và lịch Google giữ nguyên; bật lại thì lấy về đủ', async () => {
    const G = google(), a = machine(G, { cal: C }), b = machine(G, { cal: C }); a.g.events.push(ev('e1')); a.g.tasks.push(task('t1')); a.save(); await a.idle(); await a.sync(); await b.sync();
    for (const k of ['tasks', 'events']) b.g[k] = []; b.save(); assert.equal(b.T.leave(), true); await b.idle(); await b.sync(); await a.sync();
    assert.equal(a.g.tasks.length, 1); assert.equal(G.live().length, 1); assert.match(b.T.status(), /tắt/);
    await b.T.join(); await a.sync(); assert.deepEqual([ids(b.g.tasks), ids(b.g.events), ids(a.g.tasks)], [['t1'], ['e1'], ['t1']]);
});
test('máy kia xóa nhiều mục: báo và lấy lại được ở cả hai máy', async () => {
    const G = google(), a = machine(G), b = machine(G); for (let i = 0; i < 6; i++) a.g.tasks.push(task('t' + i)); a.save(); await a.sync(); await b.sync();
    a.g.tasks = []; a.save(); await a.sync(); await b.sync(); assert.equal(b.g.tasks.length, 0); const t = b.g.toasts.at(-1); assert.match(t.t, /xóa 6 mục/); t.a.fn(); await b.sync(); await a.sync(); assert.equal(a.g.tasks.length, 6); assert.equal(b.g.tasks.length, 6);
});
test('khôi phục bản sao lưu cũ khi chưa đồng bộ: không thắng bản mới hơn của máy kia', async () => {
    const G = google(), a = machine(G), b = machine(G); a.g.tasks.push(task('x', 'Cũ')); a.save(); const old = JSON.parse(JSON.stringify(a.g.tasks)); await wait(3); a.g.tasks[0].title = 'Mới'; a.save(); await a.sync();
    b.g.tasks = old; b.save(); await b.sync(); await a.sync(); assert.equal(b.g.tasks[0].title, 'Mới'); assert.equal(a.g.tasks[0].title, 'Mới');
});
test('mã cũ chưa có kho: nhắc cập nhật, không đụng dữ liệu; cập nhật xong thì chạy', async () => {
    const G = google({ old: true }), a = machine(G); a.g.tasks.push(task('a1')); a.save(); await a.sync(); assert.equal(a.T.ask, true); assert.match(a.T.status(), /cập nhật mã/); assert.equal(a.T.on, false); assert.deepEqual(G.props, {});
    G.old = false; await a.T.join(); assert.equal(a.T.ask, false); assert.equal(a.T.on, true); assert.match(a.T.status(), /Đã đồng bộ/);
});
test('bản chung hỏng hoặc của app mới hơn: không ghi đè, nói rõ', async () => {
    const G = google(), a = machine(G); a.g.tasks.push(task('a1')); a.save(); await a.sync(); const keep = { ...G.props };
    const slot = JSON.parse(G.props.dau).v % 2 ? 'A0' : 'B0'; G.props[slot] = 'gAAAA'; const b = machine(G); await b.sync(); assert.match(b.T.status(), /không đọc được/); assert.equal(G.props.dau, keep.dau);
    G.ask({ x: 'ghi', v: JSON.parse(G.props.dau).v, d: await a.T._.pack({ f: 9, r: {}, d: {} }) }); await b.sync(); assert.match(b.T.status(), /app mới hơn/);
});
test('dữ liệu lớn: 300 KB chữ vẫn vừa kho; quá lớn thì báo, kho không hỏng', async () => {
    const G = google(), a = machine(G), w = 'khách hàng đề nghị giải ngân hạn mức dự án biên bản cuộc họp lãi suất tài sản bảo đảm'.split(' '); let s = 7; const rnd = n => (s = (s * 1103515245 + 12345) % 2147483648) % n;
    for (let i = 0; i < 100; i++) a.g.notes.push({ id: 'n' + i, title: 'Ghi chú ' + i, content: Array.from({ length: 500 }, () => w[rnd(w.length)]).join(' ') }); a.save(); await a.sync(); const b = machine(G); await b.sync(); assert.equal(b.g.notes.length, 100); assert.equal(b.g.notes.find(n => n.id === 'n7').content, a.g.notes.find(n => n.id === 'n7').content);
    a.g.notes.push({ id: 'to', title: 'to', content: Array.from({ length: 60000 }, () => rnd(1e9).toString(36)).join('') }); a.save(); await a.sync(); assert.match(a.T.status(), /quá lớn/); await b.sync(); assert.equal(b.g.notes.length, 100);
});
test('đoạn mã: sai khóa không đọc được kho; hộp nhận câu từ Phím tắt', () => {
    const G = google(); assert.equal(JSON.parse(G.post(JSON.stringify({ k: 'b'.repeat(40), x: 'lay', v: -1 }))).e, 'khoa');
    assert.equal(G.ask({ x: 'gui', t: '  mai 9 giờ họp phòng ' }).ok, true); assert.equal(G.ask({ x: 'gui', t: ' ' }).loi, 'rong'); const l = G.ask({ x: 'nhan', m: 'a' }).l; assert.equal(l[0].t, 'mai 9 giờ họp phòng'); G.ask({ x: 'bo', l: [l[0].i, 'dau'] }); assert.equal(G.ask({ x: 'nhan', m: 'a' }).l.length, 0);
    G.ask({ x: 'ghi', v: 0, d: 'uAA' }); G.ask({ x: 'bo', l: ['dau', 'A0'] }); assert.equal(G.ask({ x: 'lay', v: -1 }).d, 'uAA'); assert.equal(G.ask({ x: 'ghi', v: 0, d: 'x' }).cu, true); assert.equal(G.ask({ x: 'la lạ' }).loi, 'la');
});
test('việc lặp và lịch lặp: hai máy cùng sinh kỳ sau thì ra một mục', async () => {
    const src = read('js/planner.js'), fn = /const nextId = .*$/m.exec(src)[0]; const g = { uid: k => k + '_moi' }; vm.createContext(g); vm.runInContext(fn.replace('const nextId', 'nextId'), g);
    assert.equal(g.nextId('t_1', '2027-01-05', [], 't'), 't_1_r20270105'); assert.equal(g.nextId('t_1_r20270105', '2027-01-12', [], 't'), 't_1_r20270112'); assert.equal(g.nextId('t_1', '2027-01-05', [{ id: 't_1_r20270105' }], 't'), 't_moi');
});
test('ba máy làm loạn ngẫu nhiên: cuối cùng giống hệt nhau, không mất và không sống lại mục nào', async () => {
    for (const seed of [1, 2, 3, 4]) {
        let s = seed * 7919; const rnd = n => (s = (s * 1103515245 + 12345) % 2147483648) % n;
        const G = google(), all = [machine(G, { cal: C }), machine(G, { cal: R }), machine(G, { cal: C })], last = new Map(); let n = 0, tick = Date.now() + 600e3;
        for (let i = 0; i < 90; i++) {
            const m = all[rnd(3)], l = m.g.tasks; m.S.meta.clock = tick += 10;   // thời điểm thao tác tăng dần, máy nào sau thì thắng
            const what = rnd(5);
            if (what < 2) { const id = `k${n++}`; l.push(task(id)); last.set(id, 'Việc ' + id); m.save(); }
            else if (what === 2 && l.length) { const t = l[rnd(l.length)]; t.title = `s${i}`; last.set(t.id, t.title); m.save(); }
            else if (what === 3 && l.length) { const t = l.splice(rnd(l.length), 1)[0]; last.set(t.id, null); m.save(); }
            else await m.sync();
            if (rnd(9) === 0) await Promise.all(all.map(x => x.sync()));
        }
        for (let r = 0; r < 3; r++) for (const m of all) await m.sync();
        const want = [...last].filter(x => x[1]).map(x => x.join('=')).sort(); for (const m of all) assert.deepEqual([...m.g.tasks.map(t => `${t.id}=${t.title}`)].sort(), want, 'hạt ' + seed);
    }
});
test('đứt mạng hoặc hết chỗ đúng lúc ghi: lần sau gửi lại, không báo nhầm là xong', async () => {
    const G = google(), a = machine(G), b = machine(G); a.g.tasks.push(task('a1')); a.save(); await a.sync(); await b.sync(); await a.sync();
    a.g.tasks.push(task('a2')); a.save(); G.before = q => { if (q.x === 'ghi') throw new Error('đứt'); }; await a.sync(); assert.match(a.T.status(), /thử lại/); await a.sync(); assert.match(a.T.status(), /thử lại/, 'vẫn đứt thì vẫn báo');
    G.before = null; await a.sync(); assert.match(a.T.status(), /Đã đồng bộ/); await b.sync(); assert.ok(b.g.tasks.some(t => t.id === 'a2'), 'máy kia nhận được việc ghi lúc đứt mạng');
    let s = 7; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648).toString(36); a.g.notes.push({ id: 'to', title: 'to', content: Array.from({ length: 60000 }, rnd).join('') }); a.save(); await a.sync(); assert.match(a.T.status(), /quá lớn/); await a.sync(); assert.match(a.T.status(), /quá lớn/, 'chưa bớt thì vẫn báo quá lớn');
});
test('v8.3: lịch cả ngày ghi tay ở cả hai máy trước khi đồng bộ thì gộp làm một', async () => {
    const day = (id, to) => ({ id, title: 'Đi công tác', date: '2027-01-05', to, time: '', allDay: true, location: '' });
    const G = google(), a = machine(G), b = machine(G, { ua: 'iPhone' }); a.g.events.push(day('a1', '2027-01-06')); a.save(); b.g.events.push(day('b1', '2027-01-06'), day('b2', '2027-01-09')); b.save();
    await a.sync(); await b.sync(); await a.sync(); for (const m of [a, b]) assert.deepEqual(m.g.events.map(e => e.to).sort(), ['2027-01-06', '2027-01-09']);
});
test('v8.3: xóa rồi Hoàn tác sau khi máy kia đã nhận lệnh xóa: mục sống lại ở cả hai máy', async () => {
    const G = google(), a = machine(G), b = machine(G, { ua: 'iPhone' }); a.g.tasks.push(task('a1')); a.save(); await a.sync(); await b.sync(); assert.equal(b.g.tasks.length, 1);
    const [x] = a.g.tasks.splice(0, 1); a.save(); await a.sync(); await b.sync(); assert.equal(b.g.tasks.length, 0); a.g.tasks.push(x); a.save(); await a.sync(); await b.sync(); await a.sync(); for (const m of [a, b]) assert.equal(m.g.tasks.length, 1);
});
