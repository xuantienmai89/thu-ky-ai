/*!
 * Thư Ký — Nhắc tới khi xong (v8.7)
 *  - "10 phút nữa nhắc lại", "để chiều nhắc lại": giữ nguyên hạn, chỉ thêm một lần nhắc (rec.snooze = 'YYYY-MM-DDTHH:MM').
 *  - "mỗi 30 phút nhắc anh ký hồ sơ tới khi xong": rec.loop = số phút. "Thôi nhắc việc này": rec.quiet = true.
 *  - "thứ sáu nhắc Lan nộp báo cáo": hẹn ngày hỏi lại việc đã giao, chưa giao thì ghi thành việc "Nhắc Lan…".
 *  - Tới giờ thì để lại một tin có nút trong khung chat. Mở app sau lúc vắng thì kể các việc đã tới giờ mà chưa xong.
 *  Mốc nhắc tính ở js/remind.js; Google Calendar nhắc hộ khi app đóng (js/gcal-sync.js).
 */
(function (root) {
    'use strict';
    const node = typeof module !== 'undefined' && module.exports, Core = node ? require('./core.js') : root.ThuKyCore, Local = node ? require('./local.js') : root.ThuKyLocal, Rem = node ? require('./remind.js') : root.ThuKyRemind;
    const fold = t => Core.fold(String(t ?? '')).replace(/[^a-z0-9]+/g, ' ').trim(), nfc = t => String(t ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
    const two = n => String(n).padStart(2, '0'), mins = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; }, hhmm = m => `${two(Math.floor(m / 60) % 24)}:${two(m % 60)}`;
    const B = '(?<![\\p{L}\\p{N}])', E = '(?![\\p{L}\\p{N}])', rx = (s, f = 'iu') => new RegExp(s, f), ME = '(?:anh|tôi|mình|sếp)', up = s => s.charAt(0).toUpperCase() + s.slice(1);
    const plus = (ctx, n) => { const t = mins(ctx.now) + n; return { date: Local.addDays(ctx.today, Math.floor(t / 1440)), time: hhmm(t % 1440) }; };
    const CALL = rx(`^(?:(?:em|orion|thư ký)(?: ơi)?,? )+`), END = rx(`(?:,? (?:nhé|nha|đi|giúp ${ME}|cho ${ME}|em|với|ạ|nữa))+$`);
    const THIS = /^(?:(?:cai |viec |cuoc |lich )?(?:nay|do|day|ay)|no|di|viec|lai|sau|anh|toi|minh|sep|cho anh|nua| )*$/;
    const PART = { sáng: '08:30', trưa: '12:00', chiều: '14:00', tối: '20:00' };

    /** Lúc nhắc lại, từ phần câu còn lại. {date, time, rest}; null = không hiểu */
    function moment(s, ctx) {
        let t = nfc(s), m = t.match(rx(`(?:^| )(?:để |vào |buổi )*(sáng|trưa|chiều|tối)(?: nay)?${E}`)); const q = Local.when(t, ctx); if (q.bad) return null;
        if (!q.date && !q.time && m) {   // "để chiều nhắc lại"
            const p = m[1].toLowerCase(), at = PART[p]; if (p === 'sáng') return { date: Local.addDays(ctx.today, 1), time: at, rest: t.replace(m[0], ' ') }; if (at <= ctx.now) return null; return { date: ctx.today, time: at, rest: t.replace(m[0], ' ') };
        }
        if (!q.date && !q.time) return { date: '', time: '', rest: q.rest };
        const time = q.time || PART[q.part] || (q.date === ctx.today ? '' : '08:30'), date = q.date || (time > ctx.now ? ctx.today : Local.addDays(ctx.today, 1)); if (!time) return null;
        return date < ctx.today || date === ctx.today && time <= ctx.now ? null : { date, time, rest: q.rest };
    }
    const clean = s => nfc(s).replace(/^(?:để|thì|là|về|cho|việc|vụ|chuyện|cái|vào|lúc|,|hãy|nhớ)+ /iu, '').replace(rx(`^(?:cho )?${ME} `), '').replace(rx(`^(?:để|thì|là|về|việc|vụ|chuyện|cái|phải) `), '').replace(END, '').replace(/^[ ,]+|[ ,]+$/g, '').trim();
    /** ctx.recent: vừa có lời nhắc, nên "10 phút nữa" hay "để chiều" là trả lời cho lời nhắc đó */
    function snoozeAsk(text, ctx) {
        let s = Local.digits(nfc(text)).replace(CALL, '').replace(/[.!]+$/, '').replace(rx(`^(?:để )?(?:lát|tí|chút|xíu)(?: nữa)?(?=,? (?:thì )?(?:nhắc|báo|gọi))`), 'lát nữa').replace(rx(`(?:,? (?:nhé|nha|ạ|giúp ${ME}|em))+$`), ''), m = s.match(rx(`^(?:(.+?),? )?(?:nhắc|báo|kêu|gọi)(?: ${ME})? lại(?: (?:cho )?${ME})?(?: (.+))?$`)), sure = !!m;
        if (m) s = `${m[1] || ''} ${m[2] || ''}`; else if (ctx.recent && (m = s.match(rx(`^(?:nhắc(?: ${ME})? sau|để (?:sau|lát|tí|chút)(?: nữa)?|lát nữa|chưa|bận rồi|đang bận)(?: (?:đi|nhé|em|ạ))*$`)))) return { do: 'snooze', ...plus(ctx, 10), what: '' };
        else if (ctx.recent && (m = s.match(rx(`^(?:hoãn|lùi|để|thêm)(?: lại)?(?: (?:đến|tới|sang))? (.+)$`)) || ctx.recent && rx(`^\\d{1,3} (?:phút|tiếng)(?: rưỡi)?(?: nữa)?$`).test(s))) s = Array.isArray(m) ? m[1] : s; else return null;
        s = nfc(s).replace(rx(`(\\d{1,3} (?:phút|tiếng)(?: rưỡi)?)(?: sau)?(?! nữa)${E}`), '$1 nữa').replace(/sau (\d)/iu, '$1'); const w = moment(s, ctx); if (!w) return null;
        const what = clean(w.rest.replace(END, '')); if (!w.date && what && !ctx.recent) return null;
        const at = w.date ? w : plus(ctx, 10); if (!sure && fold(what) && !THIS.test(fold(what) + ' ')) return null;
        return { do: 'snooze', date: at.date, time: at.time, what: THIS.test(fold(what) + ' ') ? '' : what };
    }
    const EACH = rx(`${B}(?:cứ |mỗi |cách )(?:(\\d{1,3}) )?(phút|tiếng|giờ)( rưỡi)?(?: (?:một|1) lần| lại)?${E}|${B}(\\d{1,3}) (phút|tiếng)( rưỡi)? (?:nhắc(?: ${ME})? )?(?:một|1) lần${E}`), TILL = rx(`,? ?${B}(?:cho )?(?:đến|tới) (?:khi|lúc)(?: nào)?(?: ${ME})?(?: (?:làm|đã|báo))* (?:xong|hoàn thành|làm)${E}`);
    function loopAsk(text, ctx) {
        let s = Local.digits(nfc(text).replace(rx(`${B}nửa (?:tiếng|giờ)${E}`, 'giu'), '30 phút')).replace(CALL, '').replace(/[.!]+$/, ''); if (!rx(`${B}nhắc${E}`).test(s)) return null; const m = s.match(EACH); if (!m) return null;
        const unit = (m[2] || m[5]).toLowerCase(), n = +(m[1] || m[4] || 1), every = unit === 'phút' ? n : n * 60 + (m[3] || m[6] ? 30 : 0); if (every < 5 || every > 720) return null; const till = TILL.test(s);
        s = nfc(s.replace(TILL, ' ').replace(rx(`${B}(?:cho )?(?:đến|tới) (?:khi|lúc)(?: ${ME})? (.+?) xong${E}`), ' $1 ').replace(rx(`(?<!\\d (?:phút|tiếng|giờ|rưỡi) )${B}(?:một|1) lần${E}`), ' ').replace(EACH, x => /nhắc/iu.test(x) ? ' nhắc ' : ' ')).replace(rx(`${B}(?:thì |lại |hãy )*nhắc(?: (?:việc|lại))?(?: ${ME})?${E}`), ' | ');
        const w = Local.when(nfc(s.replace('|', ' ')), ctx); if (w.bad) return null; const what = clean(w.rest);
        return { do: 'loop', every, what: THIS.test(fold(what) + ' ') ? '' : what, date: w.date || (w.time ? w.time > ctx.now ? ctx.today : Local.addDays(ctx.today, 1) : ''), time: w.time, till };
    }
    function stopAsk(text) {
        const s = nfc(text).replace(CALL, '').replace(/[.!]+$/, ''), m = s.match(rx(`^(?:thôi|đừng|khỏi|dừng|ngừng|ngưng|tắt|không cần|khỏi cần)(?: (?:không|cần))* nhắc(?: ${ME})?(?: lại)?(?: ${ME})?(?: (.+))?$`)); if (!m) return null;
        const what = clean(m[1] || ''); return { do: 'stop', what: THIS.test(fold(what) + ' ') ? '' : what };
    }
    /** Tên đủ trong danh bạ, hoặc tên gọi trùng đúng một người ("Lan" → "Nguyễn Thị Lan") */
    function whoAt(s, people) {
        const p = Local.personAt(s, people); if (p) return p; const t = nfc(s).replace(rx(`^@?(?:(?:anh|chị|em|cô|chú|bác|bạn|ông|bà) )?`), '').split(' ');
        for (const n of [2, 1]) { const w = fold(t.slice(0, n).join(' ')), own = nfc(t.slice(0, n).join(' ')).toLowerCase(), hit = people.filter(q => nfc(q).toLowerCase().endsWith(' ' + own)); if (w && t.length > n && hit.length === 1) return { name: hit[0], rest: t.slice(n).join(' ') }; } return null;
    }
    /** "thứ sáu nhắc Lan nộp báo cáo": ngày hẹn hỏi lại người khác */
    function followAsk(text, ctx) {
        const s = nfc(text).replace(CALL, '').replace(/[.!?]+$/, ''), m = s.match(rx(`^(?:(.+?),? )?(?:em )?(?:nhớ )?(?:nhắc (?:${ME} (?:nhắc|hỏi(?: lại)?|giục) )?|hỏi lại )((?!${ME} )\\S.*)$`)); if (!m) return null;
        const p = whoAt(m[2], ctx.people || []); if (!p || !p.rest) return null; if (rx(`^(?:tuổi|số|quê|địa chỉ|rồi|chưa)${E}`).test(p.rest)) return null;
        const w = Local.when(`${m[1] || ''} ${p.rest}`, ctx); if (w.bad || !w.date && !w.time || m[1] && Local.when(m[1], ctx).rest || w.dur) return null; const what = clean(w.rest); if (fold(what).split(' ').length < 2) return null;
        const time = w.time || PART[w.part] || '08:30', date = w.date || (time > ctx.now ? ctx.today : Local.addDays(ctx.today, 1)); return date === ctx.today && time <= ctx.now ? null : { do: 'follow', who: p.name, what, date, time };
    }
    /** "xong rồi" ngay sau lời nhắc */
    const doneAsk = (text, ctx) => ctx.recent && /^(?:da |roi |ok |u |vang |anh |toi )*(?:lam |da )*(?:xong|lam|goi|nop|gui|ky|uong|roi)(?: (?:roi|xong|em|nhe|a|do|day))*$/.test(fold(text)) && fold(text) !== 'lam' ? { do: 'done' } : null;
    /** "việc nào sắp đến hạn", "tuần này có hạn gì", "mai có gì gấp" */
    function dueAsk(text, ctx) {
        const f = ` ${fold(text)} `, hot = / (?:gap|khan|can ke|(?:can|dang) (?:chu y|de y|luu y)|quan trong)(?: nhat| nhut)? /.test(f), han = / (?:den|toi|sap|gan|het) han | han (?:chot |cuoi )?(?:gi|nao|la gi) | (?:co|nhung|cac) han | viec (?:gi|nao)(?: con)?(?: chua (?:xong|lam)| con lai) | con (?:nhung )?viec (?:gi|nao) (?:hom nay|phai lam) | viec (?:gi|nao) (?:phai|can) (?:xong|nop|hoan thanh) /.test(f); if (!hot && !han || !/ (?:nao|gi|khong|nhung|cac|xem|liet ke) /.test(f) || / qua han | hop | (?:nhac|dat|ghi|them|giao|khach|vay|no(?! viec)|hop dong|thu tuc|tin|tin tuc|bao|thi truong|bien ban|tai lieu|file) /.test(f)) return null;
        const wd = new Date(ctx.today + 'T12:00:00').getDay() || 7, A = Local.addDays; let from = ctx.today, to = A(ctx.today, 7), name = '7 ngày tới';
        if (/ tuan nay /.test(f)) { to = A(ctx.today, 7 - wd); name = 'tuần này'; } else if (/ tuan (?:sau|toi) /.test(f)) { from = A(ctx.today, 8 - wd); to = A(ctx.today, 14 - wd); name = 'tuần sau'; }
        else { const w = Local.when(nfc(text).replace(/[?.!]+$/, '').replace(/(?:khi|lúc|hôm|ngày) nào/giu, ' '), ctx); if (w.bad || w.time) return null; if (w.date) { from = to = w.date; name = ''; } else if (hot) { to = A(ctx.today, 2); name = 'mấy ngày tới'; } }
        return { do: 'due', from, to, name, hot };
    }
    /** "nhắc anh trước hạn 3 ngày việc nộp báo cáo" */
    function beforeAsk(text) {
        const s = Local.digits(nfc(text)).replace(CALL, '').replace(/[.!]+$/, ''); if (!rx(`${B}nhắc${E}`).test(s)) return null;
        const m = s.match(rx(`${B}trước(?: khi (?:đến|tới))?(?: hạn)? (\\d{1,2}) (ngày|tiếng|giờ|phút|tuần)${E}`)) || s.match(rx(`${B}trước(?: khi (?:đến|tới))? hạn(?=.*?(\\d{1,2}) (ngày|tiếng|giờ|phút|tuần)${E})`)); if (!m || !rx(`${B}hạn${E}`).test(s)) return null;
        const u = m[2].toLowerCase(), n = +m[1] * { ngày: 1440, tuần: 10080, tiếng: 60, giờ: 60, phút: 1 }[u]; if (!n || n > 43200) return null;
        const what = clean(s.replace(m[0], ' ').replace(rx(`${B}(\\d{1,2}) (ngày|tiếng|giờ|phút|tuần)${E}`), ' ').replace(rx(`${B}(?:nhắc(?: (?:cho )?${ME})?|hạn(?: chót)?|của)${E}`, 'giu'), ' ')); return { do: 'before', lead: n, what: THIS.test(fold(what) + ' ') ? '' : what };
    }
    /** "nhắc Lan nộp báo cáo" (không hẹn giờ): soạn tin ngay. "báo anh khi Lan nộp báo cáo": app không tự biết được */
    function askOther(text, ctx) {
        const s = nfc(text).replace(CALL, '').replace(/[.!?]+$/, '').replace(END, ''), w = s.match(rx(`^(?:nhắc|báo|nói)(?: (?:cho )?${ME})? (?:khi|lúc|nếu)(?: nào)? (.+)$`)); let p;
        if (w) { p = whoAt(w[1], ctx.people || []); return p?.rest && !Local.when(p.rest, ctx).time ? { do: 'watch', who: p.name, what: clean(p.rest.replace(rx(`^(?:(?:đã|mà|đến|có) )+`), '').replace(/ (?:xong|rồi|xong rồi)$/iu, '')) } : null; }
        const m = s.match(rx(`^(?:em )?(?:nhắc|giục|đôn đốc) (?!${ME} )(\\S.*)$`)); if (!m || !(p = whoAt(m[1], ctx.people || [])) || !p.rest) return null; const q = Local.when(p.rest, ctx);
        return q.bad || q.date || q.time || rx(`^(?:tuổi|số|quê|địa chỉ|rồi|chưa|lại|về)${E}`).test(p.rest) || fold(p.rest).split(' ').length < 2 ? null : { do: 'urge', who: p.name, what: clean(p.rest) };
    }
    const listAsk = (text, ctx) => {
        const f = ` ${fold(text)} `; if (!/ nhac (?:anh |toi |minh |sep )?(?:nhung |cac )?(?:gi|viec gi|cai gi|viec nao|luc nao|may gio|nhung gi) | (?:co|con) (?:gi |nhung )?(?:loi )?nhac (?:nao|gi|khong) /.test(f) || / (?:da|vua|lai) nhac | nhac lai /.test(f)) return null;
        const w = Local.when(nfc(text).replace(/[?.!]+$/, '').replace(rx(`${B}(?:khi|lúc|hôm) nào${E}`, 'giu'), ' '), ctx); return w.bad || w.time ? null : { do: 'list', date: w.date || ctx.today };
    };
    const understand = (text, ctx) => nfc(text).split(' ').length > 26 ? null : loopAsk(text, ctx) || stopAsk(text) || beforeAsk(text) || snoozeAsk(text, ctx) || doneAsk(text, ctx) || followAsk(text, ctx) || askOther(text, ctx) || listAsk(text, ctx) || dueAsk(text, ctx);
    const SKIP = new Set('viec cuoc lich buoi cai vu chuyen cho anh toi minh sep nay do ay nhe em di va'.split(' '));
    /** Các mục khớp mọi chữ trong lời nói */
    function match(what, { tasks = [], delegations = [], events = [], now }) {
        const ws = fold(what).split(' ').filter(w => w && !SKIP.has(w)); if (!ws.length) return []; const has = r => { const h = ` ${fold(`${r.title} ${r.assignee || ''} ${r.promisedTo || ''}`)} `; return ws.every(w => h.includes(` ${w} `)); };
        return [...tasks.filter(t => t.status !== 'done' && has(t)).map(r => ({ k: 'T', r })), ...delegations.filter(d => d.status !== 'done' && has(d)).map(r => ({ k: 'D', r })), ...events.filter(e => !e.gext && !e.allDay && e.time && `${e.date}T${e.time}` > now && has(e)).map(r => ({ k: 'E', r }))];
    }
    const calc = { snoozeAsk, loopAsk, stopAsk, followAsk, doneAsk, dueAsk, listAsk, beforeAsk, askOther, understand, match, moment };
    if (node) { module.exports = calc; return; }

    // ---------- Từ đây dùng dữ liệu và giao diện của app ----------
    const LS = 'thuky_nudge', C = () => root.ThuKyCommands, nowHM = () => new Date().toTimeString().slice(0, 5), P = () => root.ThuKyPlanner;
    const load = () => { try { return { seen: 0, told: {}, ...JSON.parse(localStorage.getItem(LS) || '{}') }; } catch (e) { return { seen: 0, told: {} }; } };
    const store = s => { const old = Date.now() - 3 * 864e5; for (const k in s.told) if (s.told[k] < old) delete s.told[k]; try { localStorage.setItem(LS, JSON.stringify(s)); } catch (e) { /* đầy bộ nhớ */ } };
    let last = null;   // mục vừa được nhắc: {k, id, at}
    const recent = () => last && Date.now() - last.at < 30 * 60e3 ? last : null, LIST = { T: () => tasks, D: () => delegations, E: () => events }, find = x => x && LIST[x.k]().find(r => r.id === x.id);
    const ctxNow = () => ({ today: todayISO, now: nowHM(), recent: !!recent(), people: [...new Set([...contacts.map(c => c.name), ...delegations.map(d => d.assignee)])].filter(Boolean) });
    const title = r => r.isConfidential ? 'một mục Mật' : r.title, day = d => d === todayISO ? 'hôm nay' : d === Local.addDays(todayISO, 1) ? 'ngày mai' : `${['Chủ nhật', 'thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy'][new Date(d + 'T12:00:00').getDay()]} ${+d.slice(8)}/${+d.slice(5, 7)}`;
    const post = (t, x = {}) => appendChatMessage('ai', t, x.badges || [], true, null, { local: true, ...x });
    /** App đóng thì có nhắc được không: nói thật, một câu ngắn */
    const far = () => { if (settings.gcalPush || root.ThuKyBell?.state === 'on') return ''; const s = load(); if (s.far === todayISO) return ''; s.far = todayISO; store(s); return ' App đóng thì em chưa nhắc được, Sếp vào Cài đặt bật Chuông nhắc giúp em.'; };   // mỗi ngày nói một lần
    const does = (fn, reply) => { const r = C().transact(fn); P().renderCard(); return { reply, badges: r.badges, txId: r.txId }; };

    function snooze(x, at) {
        const r = find(x); if (!r) return { reply: 'Dạ, mục này không còn nữa ạ.' }; const when = `${at.time}${at.date === todayISO ? '' : ' ' + day(at.date)}`, w = `${r.isConfidential ? title(r) : `"${r.title}"`}`;
        if (x.k === 'E') {
            const start = Date.parse(`${r.date}T${r.time}:00`), lead = Math.round((start - Date.parse(`${at.date}T${at.time}:00`)) / 6e4); if (start <= Date.now()) return { reply: `Dạ, ${w} tới giờ rồi ạ.` }; if (lead <= 0) return { reply: `Dạ, ${w} bắt đầu lúc ${r.time}, em nhắc Sếp đúng giờ đó ạ.` };
            const own = Rem.leads(r, settings.gcalReminderMin || 15).filter(m => m > 0 && start - m * 6e4 > Date.now()); return does(() => { r.remind = Rem.clean([lead, ...own]) || [lead]; return [`🔔 "${title(r)}": nhắc lúc ${when}`]; }, `Dạ, ${when} em nhắc lại ${w} ạ.${far()}`);
        }
        return does(() => { if (x.k === 'T' && !r.dueDate) { r.dueDate = at.date; r.deadline = at.time; } else r.snooze = `${at.date}T${at.time}`; delete r.quiet; return [`🔔 "${title(r)}": nhắc lại ${when}${r.dueDate && r.snooze ? `, hạn vẫn ${fmtDateVN(r.dueDate)}` : ''}`]; }, `Dạ, ${when} em nhắc lại ${w} ạ.${far()}`);
    }
    /** Mục Sếp đang nói tới: theo tên, không thì mục vừa nhắc, vừa ghi. Nhiều mục thì hỏi */
    function pick(what, kinds, run, ask) {
        const chosen = x => { last = { k: x.k, id: x.r.id, at: Date.now() }; return run({ k: x.k, id: x.r.id }); };
        let l = what ? match(what, { tasks, delegations, events, now: `${todayISO}T${nowHM()}` }).filter(x => kinds.includes(x.k)) : [];
        if (!what) { const r = recent() || C().last.find(x => kinds.includes(x.k)); if (r && kinds.includes(r.k) && find(r)) return run({ k: r.k, id: r.id }); l = tasks.filter(t => t.status !== 'done' && t.dueDate && t.dueDate <= todayISO).slice(0, 4).map(r => ({ k: 'T', r })); if (!l.length) return null; }
        if (!l.length) return null; if (l.length === 1 && what) return chosen(l[0]); l = l.slice(0, 5);
        return { reply: `${ask} việc nào ạ?\n${l.map((x, i) => `${i + 1}. ${title(x.r)}`).join('\n')}`, ask: { voice: true, say: '', options: l.map((x, i) => ({ label: `${i + 1}. ${title(x.r)}`, run: () => { const r = chosen(x); if (r) post(r.reply, r); } })) } };
    }
    function loop(a) {
        const say = Rem.span(a.every), set = r => { r.loop = a.every; delete r.quiet; delete r.snooze; if (!r.dueDate || !Core.timeInText(r.deadline) || `${r.dueDate}T${Core.timeInText(r.deadline)}` < `${todayISO}T${nowHM()}`) { const s = a.time ? { date: a.date, time: a.time } : plus(ctxNow(), a.every); if (!r.dueDate || r.dueDate <= s.date) { r.dueDate = s.date; r.deadline = s.time; } } };
        const tell = r => `Dạ, em nhắc "${title(r)}" mỗi ${say}, lần đầu ${Core.timeInText(r.deadline)}${r.dueDate === todayISO ? '' : ' ' + day(r.dueDate)}, tới khi Sếp báo xong hoặc tới 22:00 ạ.${settings.gcalPush && root.ThuKyBell?.state !== 'on' ? ' App đóng thì Google Calendar nhắc hộ lần đầu và 5 lần sau.' : far()}`;
        const old = a.what ? match(a.what, { tasks, now: '' }) : []; if (!a.what || old.length) return pick(a.what, ['T'], x => { const r = find(x); let m = ''; const o = does(() => { set(r); m = tell(r); return [`🔁 "${title(r)}": nhắc mỗi ${say}`]; }, ''); return { ...o, reply: m }; }, 'Sếp muốn em nhắc lặp lại');
        let t; const o = does(() => { t = { id: uid('t'), title: up(a.what), category: 'Cá nhân', priority: 'medium', status: 'todo', deadline: '', dueDate: '', subtasks: [], createdAt: new Date().toISOString(), rescheduleCount: 0, isConfidential: false }; set(t); tasks.unshift(t); return [`🔁 Đã ghi việc "${t.title}", nhắc mỗi ${say}`]; }, ''); last = { k: 'T', id: t.id, at: Date.now() }; return { ...o, reply: tell(t) };
    }
    const stop = a => pick(a.what, ['T', 'D'], x => { const r = find(x); return { ...does(() => { delete r.loop; delete r.snooze; r.quiet = true; return [`🔕 "${title(r)}": thôi nhắc lại`]; }, `Dạ, em thôi nhắc lại "${title(r)}" ạ. Việc vẫn còn trong danh sách.`) }; }, 'Sếp muốn em thôi nhắc');
    function done(x) {
        const r = find(x); if (!r || x.k === 'E' || r.status === 'done') return null; last = null;
        return does(() => { r.status = 'done'; r.completedAt = new Date().toISOString(); const n = x.k === 'T' && P().onTaskDone(r); return [`✅ Đã xong: "${title(r)}"${n ? `, kỳ sau ${fmtDateVN(n.dueDate)}` : ''}`]; }, 'Dạ, em đánh dấu xong rồi ạ.');
    }
    function follow(a) {
        const ws = fold(nfc(a.what).replace(rx(`^(?:(?:nộp|gửi|làm|hoàn thành|hoàn thiện|trình|trả|soạn|gọi|xong|cho|${ME}|lại) )+`), '')).split(' ').filter(Boolean), mine = delegations.filter(d => d.status !== 'done' && d.assignee === a.who), hit = mine.filter(d => ws.length && ws.every(w => ` ${fold(d.title)} `.includes(` ${w} `))), d = hit.length === 1 ? hit[0] : null, when = `${a.time}${a.date === todayISO ? '' : ' ' + day(a.date)}`;
        const now = { label: `Soạn tin nhắc ${a.who} ngay`, run: () => { root.ThuKyVoice.end(); P().chase(a.who); } };
        if (d) return { ...does(() => { d.snooze = `${a.date}T${a.time}`; return [`🔔 ${when}: hỏi lại @${d.assignee} "${title(d)}"`]; }, `Dạ, ${when} em nhắc Sếp hỏi ${a.who} về "${title(d)}" ạ.${far()}`), tools: [now] };
        const r = C().apply([{ type: 'create_task', title: `Nhắc ${a.who} ${a.what}`, dueDate: a.date, deadline: a.time, category: 'Nội bộ', priority: 'medium' }], '', {}); return { reply: `Dạ, ${when} em nhắc Sếp để nhắc ${a.who} ${a.what} ạ.${far()}`, badges: r.badges, txId: r.txId };
    }
    /** Việc đang chờ người này, khớp lời nói */
    const waiting = (who, what) => { const ws = fold(nfc(what).replace(rx(`^(?:(?:nộp|gửi|làm|hoàn thành|hoàn thiện|trình|trả|soạn|gọi|xong|cho|${ME}|lại) )+`), '')).split(' ').filter(Boolean), l = delegations.filter(d => d.status !== 'done' && d.assignee === who && ws.length && ws.every(w => ` ${fold(d.title)} `.includes(` ${w} `))); return l.length === 1 ? l[0] : null; };
    function urge(a) {
        if (waiting(a.who, a.what)) { root.ThuKyVoice.end(); P().chase(a.who); return { opened: true }; } const c = contacts.find(x => x.name === a.who) || {}, you = c.callAs || a.who, me = c.callMe || 'mình';
        root.ThuKySched.letter(`Nhắc ${a.who}`, `Chào ${you}, ${me} nhắc ${you} ${a.what} nhé. Khi nào xong ${you} báo ${me} một tiếng.`, c.phone); return { opened: true };
    }
    function watch(a) {
        const d = waiting(a.who, a.what), at = d && d.dueDate > todayISO ? { date: d.dueDate, time: '08:30' } : nowHM() < '16:00' ? { date: todayISO, time: '16:30' } : { date: Local.addDays(todayISO, 1), time: '08:30' }, when = `${at.time} ${day(at.date)}`;
        return { reply: `Dạ, em không tự biết lúc ${a.who} ${a.what}${d ? '' : ', và em cũng chưa thấy việc này trong sổ giao việc'}. Em nhắc Sếp hỏi ${a.who} lúc ${when} nhé?`, ask: { voice: true, say: '', options: [{ label: `Nhắc lúc ${when}`, yes: true, run: () => { const r = follow({ ...a, ...at }); post(r.reply, r); } }, { label: `Soạn tin hỏi ${a.who} ngay`, run: () => urge(a) }] } };
    }
    function before(x, lead) {
        const r = find(x), t = Core.timeInText(r.deadline || ''), day1 = lead % 1440 === 0; if (!r.dueDate) return { reply: `Dạ, "${title(r)}" chưa có hạn. Sếp nói hạn ngày nào để em nhắc trước ạ?` };
        const d = new Date(Date.parse(`${r.dueDate}T${day1 ? '08:30' : t || '17:00'}:00`) - lead * 6e4), at = { date: `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, time: `${two(d.getHours())}:${two(d.getMinutes())}` };
        if (d <= Date.now()) return { reply: `Dạ, "${title(r)}" hạn ${day(r.dueDate)}, mốc nhắc trước đó đã qua rồi. Sếp muốn em nhắc lúc nào ạ?` }; return snooze(x, at);
    }
    function due(a) {
        const open = r => r.status !== 'done' && r.dueDate, inIt = r => r.dueDate >= a.from && r.dueDate <= a.to || a.from === todayISO && r.dueDate < todayISO || a.hot && r.priority === 'high' && r.dueDate <= Local.addDays(a.to, 3), by = (x, y) => x.dueDate.localeCompare(y.dueDate), t = tasks.filter(r => open(r) && inIt(r)).sort(by), d = delegations.filter(r => open(r) && inIt(r)).sort(by), name = a.name || day(a.from);
        const line = r => `${r.dueDate < todayISO ? `quá hạn từ ${fmtDateVN(r.dueDate)}` : `hạn ${day(r.dueDate)}`}${Core.timeInText(r.deadline || '') ? ' ' + Core.timeInText(r.deadline) : ''}`; if (!t.length && !d.length) return { reply: `Dạ ${name} không có việc nào ${a.hot ? 'gấp' : 'đến hạn'} ạ.` };
        const all = [...t.map(r => `- ${title(r)}${r.promisedTo ? ` (hứa với ${r.promisedTo})` : ''}: ${line(r)}`), ...d.map(r => `- ${r.assignee}: ${title(r)}, ${line(r)}`)]; return { reply: `${up(name)} có ${all.length} việc ${a.hot ? 'gấp' : 'đến hạn'}:\n${all.slice(0, 12).join('\n')}${all.length > 12 ? `\n- và ${all.length - 12} việc nữa` : ''}` };
    }
    function list(a) {
        const from = a.date === todayISO ? Date.now() : Date.parse(a.date + 'T00:00:00'), l = Rem.upcoming({ events: meetings(), tasks, delegations, from, to: Date.parse(a.date + 'T23:59:59'), lead: settings.gcalReminderMin || 15, taskLead: settings.gcalTaskLeadMin || 60, nag: Rem.nagAfter(settings.nagMin) });
        if (!l.length) return { reply: `Dạ ${day(a.date)} em không còn lời nhắc nào ạ.` }; return { reply: `${up(day(a.date))} em sẽ nhắc Sếp:\n${l.slice(0, 14).map(x => `- ${x.time} ${x.text}`).join('\n')}${l.length > 14 ? `\n- và ${l.length - 14} lần nữa` : ''}` };
    }
    const run = a => a && ({ snooze: () => pick(a.what, ['T', 'D', 'E'], x => snooze(x, a), 'Sếp muốn em nhắc lại'), loop: () => loop(a), stop: () => stop(a), done: () => done(recent()), follow: () => follow(a), due: () => due(a), urge: () => urge(a), watch: () => watch(a), before: () => pick(a.what, ['T', 'D'], x => before(x, a.lead), 'Sếp muốn em nhắc trước hạn'), list: () => list(a) })[a.do]();
    const handleLocal = (f, text) => run(understand(text, ctxNow()));
    /** AI hiểu câu và gọi tool */
    function fromAI(t) {
        const d = v => Core.validISODate(String(v || '').slice(0, 10)) ? String(v).slice(0, 10) : '', n = Math.round(+t.minutes) || 0, time = Core.parseTime(t.time) || '', what = nfc(t.title), ctx = ctxNow();
        if (t.do === 'snooze') { const at = n > 0 ? plus(ctx, n) : d(t.from) || time ? { date: d(t.from) || todayISO, time: time || '08:30' } : plus(ctx, 10); return `${at.date}T${at.time}` <= `${todayISO}T${nowHM()}` ? null : run({ do: 'snooze', ...at, what }); }
        if (t.do === 'repeat' && n >= 5 && n <= 720) return loop({ every: n, what, date: d(t.from) || todayISO, time: time > ctx.now || d(t.from) > todayISO ? time : '' });
        if (t.do === 'due') return due({ from: d(t.from) || todayISO, to: d(t.to) || d(t.from) || Local.addDays(todayISO, 7), name: d(t.to) || !d(t.from) ? 'khoảng này' : '' });
        return null;
    }

    // ---------- Tới giờ và lúc mở lại app ----------
    const buttons = x => { const go = fn => () => { const r = fn(); if (r) post(r.reply, r); }, r = find(x), d = x.k === 'D', later = n => go(() => snooze(x, plus(ctxNow(), n)));
        return [{ label: d ? 'Họ xong rồi' : 'Xong rồi', run: go(() => done(x)) }, ...(d ? [{ label: `Soạn tin hỏi ${r.assignee}`, run: () => P().chase(r.assignee) }] : []), { label: 'Nhắc lại sau 10 phút', run: later(10) }, { label: 'Nhắc lại sau 1 tiếng', run: later(60) }, { label: 'Sáng mai nhắc lại', run: go(() => snooze(x, { date: Local.addDays(todayISO, 1), time: '08:30' })) }]; };
    /** Một lời nhắc vừa phát ra. Việc tới giờ thì để lại tin có nút, vì thông báo nổi tự tắt sau vài giây */
    function fired(x) {
        last = { k: x.kind, id: x.rec.id, at: Date.now() }; if (x.kind === 'E' || !x.now || root.ThuKyVoice.active) return; const s = load(), key = `${x.kind}|${x.rec.id}`; if (s.told[x.key]) return; s.told[x.key] = s.told[key] = Date.now(); store(s);
        P().collapse(); post('🔔 ' + x.text, { ask: { voice: true, say: '', options: buttons(last) } });
    }
    /** Nút trên khung nhắc (js/bell.js): có số phút thì nhắc lại sau, không thì đánh dấu xong */
    function quick(x, n) { const r = n ? snooze(x, plus(ctxNow(), n)) : done(x); if (r) post(r.reply, r); return !!r; }
    /** Gọi mỗi phút khi app đang mở. Vắng hơn 10 phút thì kể các việc đã tới giờ mà chưa xong */
    function beat() {
        const s = load(), now = Date.now(), from = Math.max(s.seen, now - 864e5), gap = s.seen && now - s.seen > 11 * 6e4; if (document.hidden) return; s.seen = now; store(s); if (!gap || root.ThuKyVoice.active) return;
        const l = Rem.missed({ tasks, delegations, from, to: now - 10 * 6e4 }).filter(x => !s.told[x.key]); if (!l.length) return; l.forEach(x => { s.told[x.key] = now; }); store(s);
        const line = x => `${x.day === todayISO ? '' : day(x.day) + ' '}${x.time} ${x.kind === 'D' ? `hỏi ${x.rec.assignee}: ` : ''}${title(x.rec)}`; P().collapse();
        if (l.length === 1) { last = { k: l[0].kind, id: l[0].rec.id, at: now }; return post(`🔔 Lúc Sếp chưa mở app, có việc đã tới giờ: ${line(l[0])}. Sếp làm xong chưa ạ?`, { ask: { voice: true, say: '', options: buttons(last) } }); }
        const again = () => { const at = plus(ctxNow(), 60), r = C().transact(() => l.map(x => find({ k: x.kind, id: x.rec.id })).filter(r => r && r.status !== 'done').map(r => { r.snooze = `${at.date}T${at.time}`; return `🔔 "${title(r)}": nhắc lại ${at.time}`; })); post(`Dạ, ${at.time} em nhắc lại ạ.`, r); };
        post(`🔔 Lúc Sếp chưa mở app, có ${l.length} việc đã tới giờ mà chưa báo xong:\n${l.slice(0, 8).map(x => '- ' + line(x)).join('\n')}`, { ask: { voice: true, say: '', options: [...l.slice(0, 4).map(x => ({ label: `Xong: ${title(x.rec)}`, run: () => { const r = done({ k: x.kind, id: x.rec.id }); if (r) post(r.reply, r); } })), { label: 'Nhắc lại tất cả sau 1 tiếng', run: again }] } });
    }
    /** Dòng nhỏ dưới tên việc */
    const words = r => [r.loop && !r.quiet && `nhắc mỗi ${Rem.span(r.loop)} tới khi xong`, r.snooze > `${todayISO}T${nowHM()}` && `nhắc lại ${r.snooze.slice(11)}${r.snooze.slice(0, 10) === todayISO ? '' : ' ' + day(r.snooze.slice(0, 10))}`].filter(Boolean).join('; ');
    document.addEventListener('visibilitychange', () => { if (!document.hidden && root.ThuKyCommands) setTimeout(beat, 1500); });
    root.ThuKyNudge = { ...calc, handleLocal, fromAI, fired, beat, quick, words, knows: t => !!understand(t, ctxNow()) };
})(typeof window !== 'undefined' ? window : globalThis);
