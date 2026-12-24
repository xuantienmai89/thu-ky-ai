/*!
 * Orion — Tự soi và báo trước (v5.6). Lấy ý từ các trợ lý "chủ động": không đợi Sếp hỏi mới nói.
 *  - Soi: lịch ghi nhầm ngày giờ, hai nơi sát giờ không kịp đi, việc giao im ắng, lời hứa sắp tới hạn… Tính trên máy, không gọi AI.
 *  - Nhắn trước: buổi sáng, 30 phút trước họp, cuối ngày, và khi thấy lịch nhầm. Mỗi điều chỉ nói một lần. Sếp bảo thôi loại nào thì thôi loại đó.
 *  - Làm ngầm: "tìm hiểu X rồi báo anh" thì tự làm, cất vào Sổ tay rồi báo. Chỉ chạy khi app đang mở; đóng app thì lần mở sau làm tiếp.
 */
(function (root) {
    'use strict';
    const node = typeof module !== 'undefined' && module.exports;
    const O = () => node ? require('./office.js') : root.ThuKyOffice, P = () => node ? require('./planner.js') : root.ThuKyPlanner, Lunar = node ? require('./lunar.js') : root.ThuKyLunar, Core = node ? require('./core.js') : root.ThuKyCore;
    const nfc = t => String(t ?? '').normalize('NFC'), fold = t => Core.fold(nfc(t)).replace(/[^a-z0-9]+/g, ' ').trim();
    const mins = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; }, dow = d => new Date(d + 'T12:00:00Z').getUTCDay();
    const gapDays = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5), dm = d => `${+d.slice(8)}/${+d.slice(5, 7)}`;
    const WD = ['Chủ nhật', 'thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy'];
    const open = t => t.status !== 'done', cut = s => { s = nfc(s).trim(); return s.length > 60 ? s.slice(0, 58).replace(/ \S*$/, '') + '…' : s; };
    const evName = e => e.isConfidential ? 'một lịch Mật' : `"${cut(e.title)}"`, name = r => r.isConfidential ? 'một việc Mật' : `"${cut(r.title)}"`;
    const evLich = e => e.isConfidential ? 'Một lịch Mật' : 'Lịch ' + evName(e);
    const ONLINE = /\b(?:zoom|teams|meet|online|truc tuyen|http|https|dien thoai|goi)\b/;
    /** Tên từng loại, để Sếp bảo "đừng báo … nữa" */
    const KINDS = {
        wrong: ['lịch ghi nhầm ngày giờ', /nham (?:ngay|gio)|ghi nham/], clash: ['lịch trùng giờ', /trung (?:gio|lich)|lich trung/], gap: ['hai lịch sát giờ khác chỗ', /sat (?:gio|nhau)|khac cho|khong kip/],
        odd: ['lịch vào giờ lạ', /gio la|khuya|sang som|dem muon/], sunday: ['họp vào Chủ nhật', /chu nhat|cuoi tuan/], place: ['lịch thiếu địa điểm', /dia diem/], load: ['ngày quá tải', /qua tai/],
        promise: ['lời hứa sắp tới hạn', /\bhua\b/], quiet: ['việc giao im ắng', /viec (?:da )?giao|im ang/], stale: ['việc để lâu chưa có hạn', /chua co han|de lau|khong co han/], moon: ['rằm, mùng một', /\bram\b|mung (?:mot|1)|am lich/],
        morning: ['tin buổi sáng', /buoi sang|dau ngay/], evening: ['tin cuối ngày', /cuoi ngay|buoi toi/], meeting: ['nhắc chuẩn bị trước họp', /truoc (?:khi )?hop|chuan bi hop/]
    };

    /** Ngày giờ trong tên lịch có mâu thuẫn với ngày giờ đã đặt không */
    function mismatch(e) {
        const f = ` ${fold(e.title)} `, m = f.match(/ (chu nhat|thu (?:hai|ba|tu|nam|sau|bay|[2-7])) /), h = mins(e.time);
        if (m && !/ (?:lan|bai|phan|chuong|ky|quy|tap|phien|vong) thu /.test(f)) {
            const d = { 'chu nhat': 0, 'thu hai': 1, 'thu 2': 1, 'thu ba': 2, 'thu 3': 2, 'thu tu': 3, 'thu 4': 3, 'thu nam': 4, 'thu 5': 4, 'thu sau': 5, 'thu 6': 5, 'thu bay': 6, 'thu 7': 6 }[m[1]];
            // "thứ năm", "thứ tư"… không dấu dễ nhầm với "thư tư vấn": phải có đúng chữ "thứ"
            if (d !== dow(e.date) && (d === 0 || /(?<!\p{L})thứ(?!\p{L})/iu.test(nfc(e.title)))) return `tên ghi ${WD[d]} nhưng lại đặt vào ${WD[dow(e.date)]} ${dm(e.date)}`;
        }
        const x = nfc(e.title).match(/(?<![\d/])(\d{1,2})\/(\d{1,2})(?:\/\d{4})?(?![\d/])/);
        if (x && +x[1] >= 1 && +x[1] <= 31 && +x[2] >= 1 && +x[2] <= 12 && /ngày|hôm|\/\d{4}/iu.test(nfc(e.title)) && `${+x[1]}/${+x[2]}` !== dm(e.date)) return `tên ghi ngày ${+x[1]}/${+x[2]} nhưng lại đặt vào ${dm(e.date)}`;
        const tt = [...nfc(e.title).matchAll(/(?<![\d:.,/])(\d{1,2})(?: ?[h:]| giờ )(\d{2})(?!\d)/giu)].filter(t => +t[1] < 24 && +t[2] < 60);
        if (tt.length && !tt.some(t => (t[1] * 60 + +t[2]) % 720 === h % 720)) return `tên ghi ${tt[0][1]}:${tt[0][2]} nhưng lại đặt lúc ${e.time}`;
        if (/ (?:an sang|diem tam) /.test(f) && h >= 660) return `ăn sáng mà đặt lúc ${e.time}`;
        if (/ (?:an trua|com trua) /.test(f) && (h < 600 || h > 900)) return `ăn trưa mà đặt lúc ${e.time}`;
        if (/ (?:an toi|com toi|tiec toi) /.test(f) && h < 960) return `ăn tối mà đặt lúc ${e.time}`;
        return '';
    }
    /**
     * Những điều nên để mắt. level 3: gần như chắc có vấn đề; 2: nên xem; 1: biết để chuẩn bị.
     * key đổi khi ngày giờ đổi, nên sửa xong mà vẫn sai thì được báo lại.
     */
    function scan({ events = [], tasks = [], delegations = [], date, now = '00:00', mute = [], skip = {} }) {
        const add = P().addDays, out = [], put = (kind, level, key, text, ids, extra) => out.push({ kind, level, key: `${kind}|${key}`, text, ids, ...extra });
        const tm = add(date, 1), ev = events.filter(e => /^\d{1,2}:\d{2}$/.test(e.time || '') && e.date <= add(date, 14) && (e.date > date || e.date === date && mins(e.time) + (e.duration || 60) > mins(now))).sort((a, b) => a.date.localeCompare(b.date) || mins(a.time) - mins(b.time));
        const day = d => d === date ? 'hôm nay' : d === tm ? 'ngày mai' : `${WD[dow(d)]} ${dm(d)}`, id = e => `${e.id}|${e.date}|${e.time}`;
        ev.forEach((e, i) => {
            const f = ` ${fold(e.title)} `, h = mins(e.time), series = !!e.seriesId, near = e.date <= add(date, 7), wrong = mismatch(e);
            if (wrong) put('wrong', 3, id(e), `${evLich(e)}: ${e.isConfidential ? 'ngày giờ không khớp với tên' : wrong}. Có nhầm không ạ?`, [e.id]);
            else if (!series && (h < 330 || h >= 1350) && !/ (?:bay|san bay|chuyen|tau|xe|don|tien|truc|bong|dem|giao thua) /.test(f)) put('odd', 2, id(e), `${evLich(e)} đặt lúc ${e.time} ${day(e.date)}, giờ hơi lạ.`, [e.id]);
            if (!series && dow(e.date) === 0 && / (?:hop|giao ban|hoi nghi) /.test(f) && !wrong) put('sunday', 1, id(e), `${evName(e)} rơi vào Chủ nhật ${dm(e.date)}.`, [e.id]);
            if (!wrong && h >= 330 && e.date === tm && !String(e.location || '').trim() && / (?:gap|hen|an|ca phe|cafe|tiec|tiep) /.test(f)) put('place', 1, id(e), `Ngày mai ${e.time} ${evName(e)} chưa ghi địa điểm.`, [e.id]);
            const n = ev[i + 1]; if (!n || n.date !== e.date || !near) return;
            const free = mins(n.time) - h - (e.duration || 60), a = fold(e.location), b = fold(n.location);
            if (free < 0) put('clash', 3, id(e) + '|' + id(n), `Trùng giờ ${day(e.date)}: ${e.time} ${evName(e)} và ${n.time} ${evName(n)}.`, [n.id, e.id]);
            else if (free < 30 && a && b && a !== b && !ONLINE.test(a) && !ONLINE.test(b)) put('gap', 2, id(e) + '|' + id(n), `${day(e.date).replace(/^./, c => c.toUpperCase())}: ${evName(e)} xong thì ${free ? `chỉ còn ${free} phút` : 'phải có mặt ngay'} để tới ${evName(n)}${n.isConfidential ? '' : ` ở ${cut(n.location)}`}. Sợ không kịp.`, [n.id, e.id]);
        });
        const l = P().dayLoad(events, tasks, tm); if (l.over) put('load', 2, tm, `Ngày mai khoảng ${Math.round((l.meet + l.work) / 60)} tiếng họp và việc, hơi quá sức.`, []);
        tasks.filter(t => open(t) && t.promisedTo && t.dueDate === tm).forEach(t => put('promise', 2, `${t.id}|${t.dueDate}`, `Mai là hạn Sếp hứa với ${t.promisedTo}: ${name(t)}.`, [t.id]));
        delegations.filter(d => open(d) && !d.remindCount && d.assignedDate && d.dueDate >= date && gapDays(date, d.dueDate) <= 3 && gapDays(d.assignedDate, date) >= 4)
            .forEach(d => { const left = gapDays(date, d.dueDate); put('quiet', 2, `${d.id}|${d.dueDate}`, `Giao ${d.assignee} ${name(d)} ${gapDays(d.assignedDate, date)} ngày rồi chưa hỏi lại, ${left ? `còn ${left} ngày` : 'hôm nay'} là tới hạn.`, [d.id], { who: d.assignee }); });
        const old = tasks.filter(t => open(t) && !t.dueDate && t.createdAt && gapDays(t.createdAt.slice(0, 10), date) >= 14);
        if (old.length) put('stale', 1, `${old.length}|${old[0].id}`, `${old.length === 1 ? `Việc ${name(old[0])}` : `${old.length} việc`} để hơn hai tuần mà chưa có hạn.`, old.map(t => t.id));
        const mo = Lunar.of(tm); if (mo.day === 1 || mo.day === 15) put('moon', 1, tm, `Mai là ${mo.day === 1 ? 'mùng 1' : 'rằm'} tháng ${mo.month}${mo.leap ? ' nhuận' : ''} âm lịch.`, []);
        return out.filter(x => !mute.includes(x.kind) && !skip[x.key]).sort((a, b) => b.level - a.level);
    }
    /** Tin cuối ngày */
    function eveningText({ events = [], tasks = [], delegations = [], date, you = 'Sếp', found = [], jobs = [], whole = '' }) {
        const on = t => t.completedAt && new Date(Date.parse(t.completedAt) + 7 * 36e5).toISOString().slice(0, 10) === date && !open(t), tm = P().addDays(date, 1), list = l => l.slice(0, 3).map(name).join(', ') + (l.length > 3 ? ` và ${l.length - 3} việc nữa` : '');
        const did = [...tasks, ...delegations].filter(on), left = tasks.filter(t => open(t) && t.dueDate && t.dueDate <= date), ev = events.filter(e => e.date === tm).sort((a, b) => mins(a.time) - mins(b.time)), out = [];
        if (!did.length && !left.length && !ev.length && !jobs.length && !whole) return '';
        out.push(did.length ? `Hôm nay ${you} xong ${did.length} việc: ${list(did)}.` : `Cuối ngày rồi ${you} ạ.`);
        if (jobs.length) out.push(`Em làm xong ${jobs.length} việc ${you} giao, để trong Sổ tay.`);
        if (left.length) out.push(`Còn dở ${left.length} việc: ${list(left)}.`);
        out.push(ev.length ? `Mai có ${ev.length} lịch, sớm nhất ${ev[0].time} ${evName(ev[0])}.` : whole ? 'Mai không có lịch họp.' : 'Mai chưa có lịch nào.');
        if (whole) out.push(`Cả ngày mai: ${whole}.`);
        found.filter(x => x.level > 1).slice(0, 2).forEach(x => out.push(x.text));
        return out.join('\n');
    }
    const kindIn = f => Object.keys(KINDS).find(k => KINDS[k][1].test(f));
    /** "đừng báo … nữa", "báo lại …", "có gì cần để mắt không" → {do, kind} */
    function command(text) {
        const f = fold(text).replace(/^(?:em oi |orion oi |orion |em )+/, '');
        let m = f.match(/^(?:dung|khong can|thoi khong|thoi dung) (?:tu )?(?:bao|nhac|nhan)(?: (?:anh|toi|truoc|tin|ve|vu|chuyen))*(.*?)(?: nua)?(?: (?:nhe|nha|em|dau))*$/);
        if (m) { const r = m[1].trim(), k = r && kindIn(r); return k ? { do: 'mute', kind: k } : !r && /^(?:dung|khong can|thoi khong|thoi dung) (?:tu |(?:nhan|bao) (?:tin )?truoc)/.test(f) ? { do: 'off' } : null; }
        m = f.match(/^(?:tu )?(?:bao|nhac|nhan) lai(?: (?:cho|anh|toi|ve|vu|chuyen))*(.*?)(?: (?:di|nhe|nha|em))*$/);
        if (m) { const r = m[1].trim(), k = r && kindIn(r); return k ? { do: 'unmute', kind: k } : !r && /^tu /.test(f) ? { do: 'on' } : null; }
        if (/^(?:tu )(?:bao|nhan) truoc (?:cho anh )?(?:di|nhe)$/.test(f)) return { do: 'on' };
        if (/^(?:(?:hom nay|tuan nay|lich) )?(?:co |con )?(?:gi|dieu gi|viec gi|cho nao) (?:can |dang |phai )*(?:de mat|de y|luu y|chu y|bat thuong|lo|khong on)(?: (?:khong|vay|the|em|a|nao))*$/.test(f) || /^(?:tu )?(?:soi|ra soat|kiem tra)(?: lai)? (?:lich|viec|lich va viec|lich viec)(?: (?:giup|cho|anh|toi|di|em|nhe|voi))*$/.test(f)) return { do: 'list' };
        return null;
    }
    /** "tìm hiểu lãi suất huy động rồi báo anh" → nội dung việc; không phải thì '' */
    function jobIn(text) {
        const m = nfc(text).trim().replace(/[.!]+$/, '').match(/^(?:(?:em|orion|em ơi|orion ơi),? )?(?:(?:hãy|giúp anh|giúp tôi) )?((?:tìm hiểu|nghiên cứu|tra cứu|tra google|tra|tìm|soạn|viết|tổng hợp|phân tích|so sánh|lập|chuẩn bị|liệt kê) .{6,}?),? (?:rồi|xong|khi nào xong|xong rồi)(?: thì)? (?:(?:báo|nhắn)(?: lại)?(?: cho)? (?:anh|tôi|sếp|mình)|(?:lưu|để|cất|bỏ)(?: lại)?(?: vào)? sổ tay)(?: (?:nhé|nha|sau|em|cho anh))*$/iu);
        return m && !OWN.test(m[1]) ? m[1].trim() : '';
    }
    /** Hỏi về dữ liệu trong app thì không phải việc làm ngầm: đi đường thường, nơi AI đọc được lịch và việc */
    const OWN = /(?<!\p{L})(?:lịch(?! (?:sử|nghỉ|thi|chiếu|cúp|tàu|bay))|(?:các |những |mấy )?(?:công )?việc (?:của|tuần|tháng|hôm|đã|anh|tôi|quá|trễ|còn|chưa|gấp)|cuộc họp|biên bản|sổ tay|ghi chú|lời hứa)(?!\p{L})/iu;
    /** Việc nào cần tra mạng: tìm hiểu thì luôn tra; soạn, viết thì chỉ khi cần thông tin mới */
    const needsWeb = t => /^(?:tìm|nghiên cứu|tra|tổng hợp|phân tích|so sánh|liệt kê)(?!\p{L})/iu.test(nfc(t)) || /(?<!\p{L})(?:mới nhất|hiện nay|hiện tại|trên mạng|giá|lãi suất|tỷ giá|tin tức|thời sự|quy định|thông tư|nghị định|luật|số liệu|thị trường)(?!\p{L})/iu.test(nfc(t));
    const calc = { KINDS, scan, mismatch, eveningText, command, jobIn, needsWeb };
    if (node) { module.exports = calc; return; }

    // ---------- Từ đây dùng dữ liệu và giao diện của app ----------
    const LS = 'thuky_scout', nowHM = () => new Date().toTimeString().slice(0, 5), U = () => P().ui, conf = () => settings.scout = settings.scout || { mute: [] };
    // Nhật ký "đã nói" chỉ của máy này: mỗi máy tự nhắn một lần. pause: tạm im trên máy này (bài kiểm thử dùng)
    const load = () => { try { return { told: {}, skip: {}, jobs: [], ...JSON.parse(localStorage.getItem(LS) || '{}') }; } catch (e) { return { told: {}, skip: {}, jobs: [] }; } };
    function store(s) { const old = Date.now() - 30 * 864e5; for (const k of ['told', 'skip']) for (const x in s[k]) if (s[k][x] < old) delete s[k][x]; s.jobs = s.jobs.filter(j => !j.done || j.done > Date.now() - 2 * 864e5).slice(-20); try { localStorage.setItem(LS, JSON.stringify(s)); } catch (e) { /* bộ nhớ đầy */ } }
    const put = fn => { const s = load(); fn(s); store(s); };
    const isOn = () => conf().off !== true && !load().pause, muted = k => (conf().mute || []).includes(k);
    const found = () => scan({ events: meetings(), tasks, delegations, date: todayISO, now: nowHM(), mute: conf().mute, skip: load().skip });
    const post = (text, extra = {}) => { P().collapse(); return appendChatMessage('ai', text, [], true, null, { local: true, ...extra }); };   // gập thẻ Hôm nay để không che tin
    const tab = t => { P().closeSheet(); switchWorkspaceTab(t); };

    /** Sửa một lịch: tên, ngày, giờ, thời lượng, nơi. Lịch lặp thì chỉ đổi buổi này. */
    function editEvent(id) {
        const e = events.find(x => x.id === id); if (!e) return showToast('Lịch này không còn nữa ạ.', 'info');
        if (e.gext) return showToast('Lịch này nằm trên Google Calendar chính, em chỉ đọc được. Sếp sửa bên đó, em tự cập nhật.', 'info', e.gext.link ? { label: 'Mở Google', fn: () => window.open(e.gext.link, '_blank') } : null);
        const u = U(), box = u.sheet('Sửa lịch'), field = (label, html) => `<label style="display:block;font-size:13px;margin-top:10px">${label}${html}</label>`, len = e.duration || 60;
        box.insertAdjacentHTML('beforeend', field('Tên', '<input id="sc-n">') + '<label style="display:flex;align-items:center;gap:8px;font-size:13px;margin-top:10px"><input id="sc-a" type="checkbox" style="width:auto;margin:0"> Cả ngày</label>' + field('Ngày', '<input id="sc-d" type="date">') + field('Đến hết ngày', '<input id="sc-e" type="date">') + field('Giờ', '<input id="sc-t" type="time">')
            + field('Thời lượng', `<select id="sc-m">${[...new Set([15, 30, 45, 60, 90, 120, 180, 240, len])].sort((a, b) => a - b).map(m => `<option value="${m}">${durationLabel(m)}</option>`).join('')}</select>`) + field('Địa điểm', '<input id="sc-l">') + field('Nhắc trước', '<select id="sc-r"></select>') + field('Đường đi mất', '<select id="sc-v"></select>')
            + (e.repeat || e.repeatShown ? '<p style="font-size:13px;margin-top:10px">Lịch này lặp lại. Em chỉ sửa buổi này, các buổi khác giữ nguyên.</p>' : '') + '<div class="pl-warn" id="sc-w" role="status" hidden></div>');
        const [n, d, t, m, l, w, a, z] = ['n', 'd', 't', 'm', 'l', 'w', 'a', 'e'].map(q => box.querySelector('#sc-' + q)), hm = e.time ? String(e.time).padStart(5, '0') : ''; n.value = e.title; d.value = e.date; t.value = hm || '09:00'; a.checked = !!e.allDay; z.value = Core.lastDay(e); m.value = len; l.value = e.location || '';
        const span = () => { [t, m].forEach(x => { x.parentNode.style.display = a.checked ? 'none' : 'block'; }); z.parentNode.style.display = a.checked ? 'block' : 'none'; if (z.value < d.value) z.value = d.value; };
        const clash = () => { span(); const o = !a.checked && d.value && t.value && meetings().find(x => x.id !== id && x.date === d.value && /^\d/.test(x.time || '') && mins(x.time) < mins(t.value) + +m.value && mins(t.value) < mins(x.time) + (x.duration || 60)); w.hidden = !o; w.textContent = o ? `Trùng giờ với ${evName(o)} lúc ${o.time}.` : ''; };
        const Rm = root.ThuKyRemind, own = JSON.stringify(Rm.clean(e.remind)), go0 = Rm.trip(e.travel), rm = box.querySelector('#sc-r'), tv = box.querySelector('#sc-v');
        const fill = () => {   // lịch cả ngày chỉ nhắc theo ngày
            const keep = rm.value || own, opts = [['null', a.checked ? 'Từ 20:00 tối hôm trước' : `Theo mức chung (${Rm.span(settings.gcalReminderMin || 15)})`], ...(a.checked ? [1440, 2880, 4320, 10080] : [5, 10, 15, 30, 60, 120, 180, 'eve', 1440]).map(x => [JSON.stringify([x]), Rm.words({ remind: [x], time: '09:00', allDay: a.checked }).replace(/^nhắc (trước )?/, '')])];
            if (own !== 'null' && !opts.some(o => o[0] === own)) opts.push([own, Rm.words({ remind: e.remind, time: '09:00' }).replace(/^nhắc (trước )?/, '')]);
            rm.innerHTML = opts.map(([v, x]) => `<option value='${v}'>${x.charAt(0).toUpperCase() + x.slice(1)}</option>`).join(''); rm.value = opts.some(o => o[0] === keep) ? keep : 'null';
        };
        tv.innerHTML = [...new Set([0, 15, 20, 30, 40, 45, 60, 90, 120, go0])].sort((x, y) => x - y).map(x => `<option value="${x}">${x ? Rm.span(x) : 'Không cần nhắc giờ đi'}</option>`).join(''); tv.value = go0; fill();
        a.addEventListener('change', () => { fill(); tv.parentNode.style.display = a.checked ? 'none' : 'block'; }); if (a.checked) tv.parentNode.style.display = 'none';
        [d, t, m, a, z].forEach(x => { x.oninput = x.onchange = clash; }); clash();
        u.acts(box, u.btn('Lưu', () => {
            if (!n.value.trim() || !d.value || !a.checked && !t.value) return showToast('Sếp điền đủ tên, ngày và giờ giúp em.', 'info');
            const day = a.checked, next = { title: n.value.trim(), date: d.value, time: day ? '' : t.value, duration: day ? len : +m.value, location: l.value.trim(), allDay: day, to: day ? z.value : '', remind: rm.value, travel: day ? 0 : +tv.value }, old = { title: e.title, date: e.date, time: hm, duration: len, location: e.location || '', allDay: !!e.allDay, to: e.allDay ? Core.lastDay(e) : '', remind: own, travel: e.allDay ? 0 : go0 };
            P().closeSheet(); if (Object.keys(next).every(k => next[k] === old[k])) return;
            const r = u.change(() => {
                const cur = events.find(x => x.id === id); if (!cur) return ['Lịch này không còn nữa'];
                if (cur.repeat && next.date !== cur.date) {   // buổi giữ quy tắc lặp: giao quy tắc cho buổi kế, để dời buổi này không kéo cả chuỗi
                    const day = cur.repeatDay || +cur.date.slice(8), nd = P().nextDate(cur.date, cur.repeat, day), k = nd && { ...cur, id: uid('e'), date: nd, ...(cur.allDay ? { to: P().addDays(nd, Math.round((new Date(Core.lastDay(cur)) - new Date(cur.date)) / 864e5)) } : {}), seriesId: cur.seriesId || cur.id, repeatDay: day };
                    if (k) { ['gcal', 'gcalPending', 'gcalError', 'modifiedAt', 'createdAt'].forEach(x => delete k[x]); cur.seriesId = k.seriesId; cur.repeatShown = k.repeatShown = cur.repeat; delete cur.repeat; events.push(k); }
                }
                Object.assign(cur, next, { remind: JSON.parse(next.remind) }); if (!day) { delete cur.allDay; delete cur.to; } if (!cur.remind) delete cur.remind; if (!cur.travel) delete cur.travel; sortEvents();
                const say = x => x.allDay ? `cả ngày ${fmtDateVN(x.date)}${x.to > x.date ? ` đến ${fmtDateVN(x.to)}` : ''}` : `${x.time} ${fmtDateVN(x.date)}, ${durationLabel(x.duration)}`, a = say(old), b = say(next);
                return [`✅ "${next.title}": ${a === b ? b : `${a} → ${b}`}${next.location !== old.location && next.location ? `, ở ${next.location}` : ''}${(next.remind !== old.remind || next.travel !== old.travel) ? `, ${Rm.words(cur) || 'nhắc theo mức chung'}` : ''}`];
            }, 'Dạ em sửa rồi ạ.');
            showToast('Đã sửa lịch.', 'success', { label: 'Hoàn tác', fn: () => { if (ThuKyCommands.undo(r.txId)) showToast('Đã trả lại như cũ.', 'success'); } });
        }, 'p'), u.btn('Thôi', P().closeSheet));
    }
    const ACT = {
        quiet: x => ['Soạn tin hỏi', () => P().chase(x.who)], load: () => ['Xem lịch', () => tab('schedule')], promise: () => ['Xem việc', () => tab('tasks')], stale: () => ['Xem việc', () => tab('tasks')], moon: () => null
    };
    /** Lịch nào sửa được thì sửa lịch đó; cả hai đều từ Google chính thì mở Google */
    const target = x => { const l = x.ids.map(i => events.find(e => e.id === i)).filter(Boolean); return l.find(e => !e.gext) || l[0]; };
    const action = x => (ACT[x.kind] || (() => { const e = target(x), link = e?.gext?.link; return link ? ['Mở Google', () => window.open(link, '_blank')] : ['Sửa', () => editEvent(e?.id || x.ids[0])]; }))(x);
    const dismiss = x => { put(s => { s.skip[x.key] = Date.now(); }); P().renderCard(); };
    /** Các dòng trong thẻ Hôm nay */
    function rows(bd, list, again) {
        const u = U(); list.forEach(x => { const a = action(x); u.row(bd, '👀 ' + x.text, '', ...(a ? [u.btn(a[0], a[1])] : []), u.btn('Bỏ qua', () => { dismiss(x); again?.(); })); });
    }
    function card(bd) { if (!isOn()) return; const l = found(), n = 2; rows(bd, l.slice(0, n)); if (l.length > n) U().acts(bd, U().btn(`Xem thêm ${l.length - n} điều em thấy`, sheet)); }
    function sheet() { const box = U().sheet('Em thấy nên để mắt'), l = found(); l.length ? rows(box, l, sheet) : U().row(box, 'Mọi thứ ổn ạ, em chưa thấy gì lạ.'); }
    const listText = () => { const l = found(); return l.length ? `Em thấy ${l.length} điều nên để mắt:\n${l.slice(0, 6).map(x => '- ' + x.text).join('\n')}` : 'Dạ em soi rồi, lịch và việc hai tuần tới chưa thấy gì lạ ạ.'; };
    const ask = l => { const o = l.map(x => ({ x, a: action(x) })).filter(y => y.a).slice(0, 3).map(({ x, a }) => ({ label: `${a[0]}: ${cut(x.who || (e => e && !e.isConfidential && e.title)(target(x)) || KINDS[x.kind][0])}`, run: a[1] })); return o.length ? { voice: true, say: '', options: o } : null; };

    // ---------- Nhắn trước ----------
    const idle = () => !document.hidden && !root.ThuKyVoice.active && !document.getElementById('chat-send-btn')?.disabled && !document.getElementById('chat-input')?.value.trim() && !document.getElementById('pl-sheet');
    function speakFirst() {
        if (!isOn() || !idle()) return; const s = load(), hm = nowHM(), h = +hm.slice(0, 2), any = events.length + tasks.length + delegations.length; if (!any) return;
        const l = found(), fresh = l.filter(x => x.level === 3 && x.kind !== 'clash' && !s.told[x.key]);   // trùng giờ đã được báo ngay lúc đặt lịch
        const mark = (list, more) => put(z => { list.forEach(x => { z.told[x.key] = Date.now(); }); more?.(z); });
        if (h >= 5 && h < 11 && s.morning !== todayISO && !muted('morning')) {
            const b = O().briefNow(), top = l.filter(x => x.level > 1).slice(0, 2); mark(top, z => { z.morning = todayISO; });
            return post([b.text, ...top.map(x => '👀 ' + x.text)].join('\n'), { ask: b.ask || ask(top) });
        }
        const at = mins(hm), next = !muted('meeting') && meetings().find(e => e.date === todayISO && mins(e.time) > at && mins(e.time) - at <= 30 && !s.told[`meet|${e.id}|${e.date}|${e.time}`]);
        if (next) {
            const m = O().meetingBrief(next, { events: meetings(), tasks, delegations, notes, contacts, date: todayISO }); put(z => { z.told[`meet|${next.id}|${next.date}|${next.time}`] = Date.now(); });
            if (!m.empty) return post(`Còn ${mins(next.time) - at} phút nữa là họp, em chuẩn bị sẵn:\n${O().meetingText(next, m, todayISO)}`, { ask: { voice: true, say: '', options: [{ label: 'Mở phiếu chuẩn bị', run: () => O().prep(next) }] } });
        }
        if (h >= 17 && h < 23 && s.evening !== todayISO && settings.lastShutdown !== todayISO && !muted('evening')) {
            const text = eveningText({ whole: root.ThuKyDayCal?.line(P().addDays(todayISO, 1)), events: meetings(), tasks, delegations, date: todayISO, you: settings.userTitle || 'Sếp', found: l, jobs: s.jobs.filter(j => j.ok && new Date(j.done).toDateString() === new Date().toDateString()) });
            mark(l.filter(x => x.level > 1).slice(0, 2), z => { z.evening = todayISO; });
            if (text) return post(text, { ask: { voice: true, say: '', options: [{ label: 'Khép ngày', run: () => P().evening() }] } });
        }
        if (fresh.length) { const x = fresh[0]; mark([x]); post('👀 ' + x.text, { ask: ask([x]) }); }
    }

    // ---------- Làm ngầm ----------
    let busy = false;
    const canWeb = () => settings.webSearch !== 'off' && hasGeminiAccess(), NOT_WEB = 'Lần này em chưa tra được mạng, đây là hiểu biết sẵn có của em.';
    async function work() {
        const s = load(), j = s.jobs.find(x => !x.done && (x.next || 0) <= Date.now()); if (busy || !j || !idle() || navigator.onLine === false || !hasAIAccess()) return;
        busy = true; let text = '', err = null, web = null; const wanted = canWeb() && needsWeb(j.text);
        try {
            if (wanted) try { web = await webSearchAnswer(j.text, '', { report: true }); } catch (e) { if (!/HTTP (?:400|403|404|429)/.test(e.message) && (j.tries || 0) < 2) throw e; }   // lỗi tạm thời: lát nữa tra lại; key không được tra: làm bằng hiểu biết sẵn có
            if (web?.text) text = web.text;
            else { const res = await callGeminiAPI({
                systemInstruction: { parts: [{ text: `Bạn là Orion, thư ký riêng của ${settings.userTitle || 'Sếp'}. Làm trọn việc được giao bằng tiếng Việt, gọn, dùng được ngay: ý chính trước, rồi chi tiết có gạch đầu dòng. Bạn KHÔNG tra được internet: số liệu thay đổi theo thời gian (giá, lãi suất, quy định mới) thì nói rõ cần kiểm tra lại, tuyệt đối không bịa số hay nguồn. Thời điểm hiện tại: ${new Date().toLocaleString('vi-VN')}.` }] },
                contents: [{ role: 'user', parts: [{ text: j.text }] }]
            }, 1, { quiet: true });
            text = getAIText(res) || ''; }
        } catch (e) { err = e; }
        busy = false; let gone = false;
        put(z => { const k = z.jobs.find(x => x.id === j.id); if (!k) { gone = true; return; } if (text) { k.done = Date.now(); k.ok = true; } else { k.tries = (k.tries || 0) + 1; k.next = Date.now() + 60000 * 2 ** k.tries; if (k.tries >= 4) { k.done = Date.now(); k.ok = false; } } });
        if (gone) return;
        if (text) {
            const title = cut(j.text.charAt(0).toUpperCase() + j.text.slice(1)); const ok = !!web?.searched, blind = needsWeb(j.text) && !ok, sources = ok ? web.sources : [];
            text = text.replace(/\*\*/g, '').replace(/^#+\s*/gm, '').trim();
            addNoteItem({ title, content: (blind ? `⚠️ ${NOT_WEB} Sếp kiểm tra lại số liệu trước khi dùng.\n\n` : '') + text, tags: 'Orion làm', sources }); const id = notes[0].id, say = `Em làm xong "${title}"${ok ? `, có tra Google, ${sources.length} nguồn` : ''}, để trong Sổ tay rồi ạ.${blind ? ' ' + NOT_WEB : ''}`;
            if (root.ThuKyVoice.active) root.ThuKyVoice.remind(say); else { post(say, { sources, searchHtml: ok ? web.searchHtml : '', ask: { voice: true, say: '', options: [{ label: 'Mở xem', run: () => { switchWorkspaceTab('notes'); openNoteEditorById(id); } }] } }); showToast('✅ ' + say, 'success'); }
            if (document.hidden && settings.meetingNotify) root.ThuKyRemind.notify('Orion làm xong', say, j.id);
        } else if (load().jobs.find(x => x.id === j.id)?.done) post(`Em thử mấy lần mà chưa làm được "${cut(j.text)}" (${err?.message || 'AI không trả lời'}). Sếp giao lại giúp em sau nhé.`);
    }

    function handleLocal(f, text) {
        const c = command(text);
        if (c) {
            const k = c.kind && KINDS[c.kind][0], cf = conf(); if (c.do === 'list') { const l = found(); return { reply: listText(), ask: ask(l) }; }
            if (c.do === 'mute') cf.mute = [...new Set([...(cf.mute || []), c.kind])]; if (c.do === 'unmute') cf.mute = (cf.mute || []).filter(x => x !== c.kind); if (c.do === 'off') cf.off = true; if (c.do === 'on') cf.off = false;
            saveAllData(); P().renderCard();
            return { reply: { mute: `Dạ, em thôi báo ${k}. Khi cần Sếp nói "báo lại ${k}".`, unmute: `Dạ, em sẽ báo lại ${k}.`, off: 'Dạ, em thôi tự nhắn trước. Khi cần Sếp nói "tự báo lại đi".', on: 'Dạ, có gì đáng để mắt em sẽ báo trước.' }[c.do] };
        }
        const job = jobIn(text); if (!job || !hasAIAccess() || (askFirst() && Core.isSensitive(text))) return null;   // có thông tin nhạy cảm: đi đường thường để được hỏi trước khi gửi AI
        put(z => { z.jobs.push({ id: uid('j'), text: job, at: Date.now() }); }); setTimeout(work, 1500);
        return { reply: `Dạ em nhận rồi${needsWeb(job) ? canWeb() ? ', em sẽ tra Google' : '. Hiện em không tra mạng được nên chỉ làm bằng hiểu biết sẵn có' : ''}. Sếp cứ làm việc khác, xong em báo và để trong Sổ tay ạ. Sếp giữ app mở giúp em, đóng app thì lần mở sau em làm tiếp.` };
    }
    const tick = () => { try { speakFirst(); } catch (e) { console.warn('scout', e); } work(); };
    function init() { setTimeout(tick, 3000); setInterval(tick, 60000); document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(tick, 1500); }); }
    /** Số điều đáng chú ý của một ngày, cho tin 7h45 trên Google Calendar (chỉ con số) */
    const countFor = date => { if (!isOn()) return 0; const l = meetings(), ids = new Set(l.filter(e => e.date === date).map(e => e.id)); return scan({ events: l, tasks: [], delegations: [], date, mute: conf().mute, skip: load().skip }).filter(x => x.level > 1 && x.ids.some(i => ids.has(i))).length; };
    root.ThuKyScout = { ...calc, found, editEvent, card, sheet, handleLocal, init, tick, countFor, isOn, knows: t => !!command(t) || !!jobIn(t) };
})(typeof window !== 'undefined' ? window : globalThis);
