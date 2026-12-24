/*!
 * Thư Ký — Lịch cả ngày và lịch được chia sẻ, đọc từ Google (v7.3)
 *  - Lịch cả ngày (công tác, nghỉ phép, sinh nhật, ngày lễ) KHÔNG nằm trong `events`: mọi phép tính giờ họp, trùng giờ, nhắc trước
 *    đều dựa vào giờ. Chúng ở kho riêng `thuky_daycal`, chỉ để hiện và để Orion trả lời.
 *  - v7.8: lịch cả ngày do app tạo thì nằm trong `events` (allDay: true, date, to), ở đây chỉ gộp chung để hiện. Chúng mang dấu `mine`.
 *  - Mỗi lịch Google ở một trong ba mức: own = tính là lịch của Sếp (báo trùng, nhắc), look = chỉ hiện, off = không đọc.
 *  - Các lịch ngoài lịch chính chỉ đọc được qua Kết nối vĩnh viễn (js/glink.js). Phần tải nằm ở js/gcal-sync.js.
 */
(function (root) {
    'use strict';
    const LS = 'thuky_daycal', MAX = 20, APP_CAL = 'Thư Ký', p2 = n => String(n).padStart(2, '0');
    const dayOf = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`, shift = (s, n) => { const [y, m, d] = s.split('-').map(Number); return dayOf(new Date(y, m - 1, d + n)); }, dm = s => `${+s.slice(8)}/${+s.slice(5, 7)}`;
    const cut = (s, n) => { const t = String(s || '').trim(); return t.length > n ? t.slice(0, n - 1).trim() + '…' : t; };

    // ---------- Phần tính toán thuần (tests/daycal.test.js) ----------
    const isHoliday = c => /#holiday@group\.v\.calendar\.google\.com$/.test(c.id || '');
    /** Danh sách lịch Google trả về → các lịch app quan tâm. Bỏ lịch chính (đọc riêng), lịch "Thư Ký" của app, lịch chỉ cho xem bận hay rảnh */
    function tidy(items, appCal = '') {
        return (items || []).filter(c => c && c.id && !c.primary && !c.hidden && c.id !== appCal && c.summary !== APP_CAL && c.accessRole !== 'freeBusyReader')
            .map(c => ({ id: c.id, name: cut(String(c.summaryOverride || c.summary || c.id).replace(/@.*$/, ''), 40), own: c.accessRole === 'owner', shown: !!c.selected }));
    }
    /** Sếp chọn thì theo Sếp; chưa chọn thì theo ô tick bên Google: lịch của mình tính là lịch mình, lịch người khác chỉ hiện */
    const modeOf = (c, pick) => { const m = pick?.m?.[c.id]; return ['own', 'look', 'off'].includes(m) ? m : !c.shown ? 'off' : c.own ? 'own' : 'look'; };
    const active = (cals, pick) => cals.map(c => ({ ...c, mode: modeOf(c, pick) })).filter(c => c.mode !== 'off').slice(0, MAX);
    /** Một sự kiện Google → một mục cả ngày, hoặc null. Lịch có giờ mà kéo từ 24 tiếng thì các ngày sau cũng là mục cả ngày */
    function fromGoogle(g, cal) {
        if (!g || g.status === 'cancelled' || g.eventType === 'workingLocation' || (g.attendees || []).some(a => a.self && a.responseStatus === 'declined')) return null;
        let date, to;
        if (g.start?.date) { date = g.start.date; to = g.end?.date ? shift(g.end.date, -1) : date; }
        else {
            const a = new Date(g.start?.dateTime || NaN), b = new Date(g.end?.dateTime || NaN); if (!(b - a >= 864e5)) return null;
            date = shift(dayOf(a), 1); to = dayOf(new Date(b - 1));
        }
        if (!/^\d{4}-\d\d-\d\d$/.test(date) || to < date) to = date;
        const secret = ['private', 'confidential'].includes(g.visibility), look = cal?.mode === 'look';
        return { id: 'g' + g.id, title: String(g.summary || '').trim() || (secret ? 'Bận (riêng tư)' : '(Lịch không tên)'), date, to, link: /^https:\/\/(www|calendar)\.google\.com\//.test(g.htmlLink || '') ? g.htmlLink : '',
            ...(secret ? { isConfidential: true } : {}), ...(cal ? { cal: cal.id, ...(isHoliday(cal) ? { fest: true } : { name: cal.name }) } : {}), ...(look ? { look: true } : {}) };
    }
    /** Gộp các danh sách, lịch của Sếp đứng trước; cùng một mục nằm ở nhiều lịch thì giữ một */
    function join(list) {
        const seen = new Set(), key = x => `${x.date}|${x.to}|${x.title.toLowerCase()}`;
        return list.filter(Boolean).sort((a, b) => !!a.look - !!b.look || a.date.localeCompare(b.date)).filter(x => !seen.has(x.id) && !seen.has(key(x)) && seen.add(x.id) && seen.add(key(x)));
    }
    const pickDays = (list, from, to = from) => list.filter(x => x.date <= to && x.to >= from);
    const label = (x, day, show) => `${x.isConfidential && !show ? 'một mục Mật' : x.title}${x.name ? ` (${x.name})` : ''}${x.to > day ? `, đến ${dm(x.to)}` : ''}`;
    /** "Đi công tác, đến 26/12; Nghỉ phép (Chị Lan)". Rỗng nếu ngày đó không có gì */
    function lineOf(list, day, { max = 4, show = false } = {}) {
        const l = pickDays(list, day); return l.slice(0, max).map(x => label(x, day, show)).join('; ') + (l.length > max ? ` và ${l.length - max} mục nữa` : '');
    }

    // ---------- Kho trên máy ----------
    let st = { days: [], cals: [] };
    /** Lịch cả ngày do app tạo, đứng trước lịch đọc từ Google; hai bên trùng nhau thì giữ bản của app */
    const own = () => typeof events === 'undefined' ? [] : events.filter(e => e.allDay && !e.gext).map(e => ({ id: e.id, title: e.title, date: e.date, to: e.to > e.date ? e.to : e.date, link: '', mine: true, ...(e.isConfidential ? { isConfidential: true } : {}) }));
    const all = () => { const l = own(); return l.length ? join([...l, ...st.days]) : st.days; };
    const load = () => { try { const x = JSON.parse(localStorage.getItem(LS)); if (Array.isArray(x?.days) && Array.isArray(x.cals)) st = x; } catch (e) { /* đọc lại từ Google */ } };
    /** Ghi kết quả vừa tải. Trả về true nếu có gì đổi */
    function save(days, cals = st.cals) {
        const next = { days, cals }, t = JSON.stringify(next); if (t === JSON.stringify(st)) return false;
        st = next; try { localStorage.setItem(LS, t); } catch (e) { /* đầy bộ nhớ: vẫn dùng được tới khi đóng app */ } return true;
    }
    const clear = () => save([], []);
    /** Cho AI: 14 ngày tới, tên nhạy cảm đã che */
    function forAI(from, days = 14, { mine = true } = {}) {
        const l = pickDays(all(), from, shift(from, days)).filter(x => mine || !x.mine).slice(0, 15);
        return l.map(x => `${x.date}${x.to > x.date ? ' đến ' + x.to : ''} ${aiSafeTitle(x)}${x.fest ? ' (ngày lễ)' : x.look ? ` (lịch của ${aiSafeText(x.name || 'người khác')}, không phải của Sếp)` : ''}`).join('; ');
    }

    // ---------- Chọn lịch ----------
    const S = () => root.ThuKySync, P = () => root.ThuKyPlanner;
    let timer = null;
    function choose(id, mode) {
        settings.calPick = { at: new Date().toISOString(), m: { ...(settings.calPick?.m || {}), [id]: mode } }; saveAllData();
        clearTimeout(timer); timer = setTimeout(() => S().pullMain(true), 700);
    }
    function open() {
        const { sheet, btn, acts, row } = P().ui, box = sheet('Chọn lịch Google'), say = t => box.insertAdjacentHTML('beforeend', `<p>${t}</p>`);
        const again = () => { if (box.isConnected) { P().closeSheet(); open(); } };
        if (!settings.readMainCal) {
            say('Em chưa đọc lịch nào trên Google. Bật lên thì em báo trùng giờ và nhắc chuẩn bị họp. Em chỉ xem, không sửa.');
            return acts(box, btn('Bật đọc lịch', () => { P().closeSheet(); S().toggleMain(true); }, 'p'), btn('Để sau', () => P().closeSheet()));
        }
        row(box, 'Lịch chính của Sếp', 'Luôn đọc, gồm cả lịch cả ngày');
        if (!S().linked) {
            say('Muốn đọc thêm lịch khác, như lịch gia đình hay lịch người khác chia sẻ, thì máy này cần <b>Kết nối vĩnh viễn</b>.');
            return acts(box, btn('Kết nối vĩnh viễn', () => { P().closeSheet(); root.ThuKyGLink.open(); }, 'p'));
        }
        st.cals.forEach(c => {
            const s = document.createElement('select'); s.setAttribute('aria-label', 'Cách đọc lịch ' + c.name); s.style.cssText = 'width:auto;max-width:52%;flex:none';
            [['own', 'Lịch của Sếp'], ['look', 'Chỉ hiện'], ['off', 'Không đọc']].forEach(([v, t]) => s.add(new Option(t, v)));
            s.value = modeOf(c, settings.calPick); s.onchange = () => choose(c.id, s.value);
            row(box, c.name, isHoliday(c) ? 'Ngày lễ' : c.own ? 'Lịch Sếp tạo' : 'Được chia sẻ', s);
        });
        say(st.cals.length ? '<b>Lịch của Sếp</b>: em báo trùng giờ và nhắc trước. <b>Chỉ hiện</b>: em cho xem thôi, không nhắc.' + (st.cals.length > MAX ? ` Em đọc tối đa ${MAX} lịch.` : '') : 'Tài khoản Google này chưa có lịch nào khác. Ai chia sẻ lịch thì Sếp mở thư mời, thêm vào Google Calendar rồi bấm Tải lại.');
        acts(box, btn('Xong', () => P().closeSheet(), 'p'), btn('Tải lại danh sách', async e => { e.target.disabled = true; e.target.textContent = 'Đang tải…'; await S().pullMain(true); again(); }));
    }
    load();
    const api = {
        tidy, modeOf, active, fromGoogle, join, lineOf, pickDays, shift, save, clear, forAI, open, isHoliday,
        get days() { return st.days; }, get all() { return all(); }, get cals() { return st.cals; },
        on: (from, to) => pickDays(all(), from, to), line: (day, o) => lineOf(all(), day, o), label
    };
    root.ThuKyDayCal = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
