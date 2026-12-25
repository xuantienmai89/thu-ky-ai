/*!
 * Thư Ký — Sổ họp (v8.7): ghi nhanh trong họp, lập biên bản không cần AI, xuất Word đúng thể thức, gửi kết quả họp, hỏi lại cuộc họp cũ.
 *  - Ghi nhanh nằm trong một ghi chú có note.jot, gắn với cuộc họp (note.meeting). Lập biên bản xong thì ghi nhanh thành bản gốc của biên bản đó.
 *  - Chia mục trên máy theo chữ mở đầu dòng: "chốt…", "giao Lan…", "còn treo…". AI chỉ là lựa chọn thêm.
 *  - Bản Word theo khung biên bản của Nghị định 30/2020 (quốc hiệu, thời gian, địa điểm, thành phần, chủ trì, thư ký, nội dung, kết luận, ký tên), tự đóng gói ngay trên máy.
 *  - Phần chỉ tính toán (calc) kiểm thử được bằng Node.
 */
(function (root) {
    'use strict';
    const node = typeof module !== 'undefined' && module.exports, Core = node ? require('./core.js') : root.ThuKyCore, Local = node ? require('./local.js') : root.ThuKyLocal, Office = () => node ? require('./office.js') : root.ThuKyOffice;
    const nfc = t => String(t ?? '').normalize('NFC'), fold = t => Core.fold(nfc(t)).replace(/[^a-z0-9]+/g, ' ').trim(), up = s => s.charAt(0).toUpperCase() + s.slice(1), one = t => nfc(t).replace(/\s+/g, ' ').trim();
    const B = '(?<![\\p{L}\\p{N}])', E = '(?![\\p{L}\\p{N}])', rx = (s, f = 'iu') => new RegExp(s, f), ME = '(?:anh|tôi|mình|sếp)', dmy = d => d ? d.split('-').reverse().join('/') : '', dm = d => d ? `${+d.slice(8)}/${+d.slice(5, 7)}` : '';

    // ---------- Đọc biên bản dạng chữ thành các mục ----------
    const HEADS = [['decisions', /^(?:các )?(?:kết luận|đã chốt|quyết định|thống nhất)/iu], ['work', /^(?:các )?(?:việc giao|việc cần làm|công việc|phân công|việc sau họp)/iu], ['open', /^(?:các )?(?:vấn đề|còn (?:mở|treo)|nội dung còn)/iu], ['points', /^(?:các )?(?:nội dung|diễn biến|ý chính|thảo luận)/iu]];
    const bare = l => l.replace(/\*\*|^#+\s*/g, '').replace(/^(?:[-•*+]|\d{1,2}[.)]|[IVX]+\.)\s+/u, '').trim();
    function split(content) {
        const out = { decisions: [], points: [], work: [], open: [], people: [] }; let cur = 'points';
        for (const line of nfc(content).split('\n').map(x => x.trim()).filter(Boolean)) {
            const b = bare(line), p = b.match(/^(?:người nói|thành phần|người dự|tham dự)\s*:\s*(.+)$/iu); if (p) { out.people.push(...p[1].split(/[,;]/).map(x => x.trim()).filter(Boolean)); continue; }
            const bullet = /^(?:[-•*+]|\d{1,2}[.)])\s/.test(line) && !/^\d{1,2}[.)]\s*\*\*/.test(line), h = !bullet && b.length < 60 && HEADS.find(([, re]) => re.test(b)); if (h) { const rest = b.match(/^[^:]{3,40}:\s*(.+)$/); if (/:\s*$/.test(b) || !/[:.]/.test(b)) { cur = h[0]; continue; } if (rest) { cur = h[0]; out[cur].push(rest[1]); continue; } }
            if (b) out[cur].push(b.replace(/^\[\d{1,2}:\d\d\]\s*/, ''));
        }
        return out;
    }

    // ---------- Chia mục không cần AI ----------
    const STAMP = /^(?:[-•*+]\s*)?(?:\[?(\d{1,2}[:h]\d\d)\]?\s*[-:]?\s+)?/u, TAG = rx(`^(chốt(?: lại)?|kết luận|quyết định|thống nhất|nhất trí|đồng ý|việc(?: cần làm| giao)?|giao việc|còn (?:treo|mở|vướng)|chưa chốt|để ngỏ|ý chính|nội dung)\\s*(?:là|rằng)?\\s*:\\s*`), TREO = rx(`^(?:còn (?:treo|mở|vướng|phải bàn)|chưa (?:chốt|rõ|thống nhất|quyết)|để ngỏ|để (?:lần|buổi) sau|vướng|xem lại|cần (?:hỏi|xem|làm rõ|bàn) (?:lại|thêm)?)${E}`), CHOT = rx(`^(?:chốt(?: lại)?|kết luận|quyết định|thống nhất|nhất trí|đồng ý|thông qua|phê duyệt)${E}`), NEXT = rx(`^(?:họp (?:tiếp|lại|lần sau)|hẹn (?:họp )?(?:lại|tiếp)|(?:buổi|cuộc)(?: họp)? (?:sau|tới|tiếp theo))${E}`);
    // "Minh nói cần thêm người", "Lan báo cáo doanh số đạt 92%": lời phát biểu, không phải việc được giao
    const SPOKE = rx(`^(?!(?:giao|phân công|nhờ|việc)${E})(?:\\p{L}+ ){1,4}?(?:nói|cho (?:biết|rằng|hay)|đề (?:nghị|xuất)|kiến nghị|hỏi|phản ánh|phàn nàn|trình bày|phát biểu|góp ý|có ý kiến|băn khoăn|lo ngại|giải thích|khẳng định|(?:báo cáo|trình)(?=.*(?:đạt|tăng|giảm|đã|đang|được)))${E}`);
    /** Một dòng là việc của ai? → mục như phần "Việc cần làm" của app, hoặc null */
    function workOf(line, ctx) {
        const s = one(line).replace(/[.;]+$/, ''), add = r => r && (r.do === 'add' || r.do === 'who') ? r.act : null; let a; if (SPOKE.test(s)) return null;
        if (NEXT.test(s)) { a = add(Local.understand('đặt lịch ' + s.replace(NEXT, 'họp tiếp'), ctx)); if (a?.type === 'create_event' && a.date) return { type: 'event', title: a.title, date: a.date, time: a.time || '' }; }
        const mine = s.match(rx(`^(?:sếp|anh|tôi|mình) (?:sẽ |phải |cần |nhận |lo )*(.+)$`));
        if (mine && !rx(`^(?:${ME}) (?:nói|hỏi|bảo|đồng ý|thấy|nghĩ|đề nghị|yêu cầu|nhắc)`).test(s)) { a = add(Local.understand('nhắc anh ' + mine[1], ctx)); if (a?.type === 'create_task') return { type: 'task', title: a.title, date: a.dueDate || '', time: a.deadline || '' }; }
        const colon = s.match(/^([\p{Lu}][\p{L} ]{1,30}):\s+(.+)$/u); a = add(Local.understand(rx(`^(?:giao|phân công|nhờ)${E}`).test(s) ? s : 'giao ' + (colon ? `${colon[1]} ${colon[2].charAt(0).toLowerCase()}${colon[2].slice(1)}` : s), ctx));
        return a?.type === 'create_delegation' ? { type: 'delegation', title: a.title, assignee: a.assignee, date: a.dueDate || '', time: '' } : null;
    }
    /** Lời ghi hoặc lời đọc → {decisions, points, open, items}. Không đoán thêm, dòng nào không rõ loại thì vào Nội dung chính */
    function structure(text, ctx) {
        const out = { decisions: [], points: [], open: [], items: [] }, clean = s => up(one(s).replace(/^[,:;-]+\s*/, ''));
        const lines = nfc(text).split(/\n+/).flatMap(l => l.split(/(?<=[.;!?])\s+(?=\p{Lu})/u)).map(l => l.replace(STAMP, '').trim()).filter(Boolean);
        for (let l of lines) {
            const tag = l.match(TAG), k = tag && fold(tag[1]); if (tag) l = l.slice(tag[0].length).trim(); if (!l) continue; const ask = /\?$/.test(l);
            const decide = k ? /^(?:chot|ket luan|quyet dinh|thong nhat|nhat tri|dong y)/.test(k) : CHOT.test(l), hang = k ? /^(?:con|chua|de ngo)/.test(k) : TREO.test(l) || ask, job = k ? /^(?:viec|giao)/.test(k) : false, say = k && /^(?:y chinh|noi dung)/.test(k);
            if (hang) { out.open.push(clean(l)); continue; }
            if (decide) {   // "chốt giao Lan làm tờ trình thứ sáu": vừa là kết luận, vừa là việc
                const body = l.replace(rx(`^(?:chốt(?: lại)?|kết luận)(?: là| rằng)?\\s*`), ''), w = rx(`^(?:giao|phân công)${E}`).test(body) && workOf(body, ctx); if (w) out.items.push(w); out.decisions.push(clean(k ? l : body || l)); continue;
            }
            const w = say ? null : workOf(l, ctx); if (w) out.items.push(w); else if (job) out.items.push({ type: 'task', title: clean(l), date: '', time: '' }); else out.points.push(clean(l));
        }
        return out;
    }
    const jobLine = x => `${x.assignee ? x.assignee + ': ' : ''}${x.title}${x.date ? `, ${x.type === 'event' ? 'ngày' : 'hạn'} ${dm(x.date)}${x.time ? ' ' + x.time : ''}` : ''}`;
    const toText = p => [['Kết luận', p.decisions], ['Nội dung chính', p.points], ['Việc giao', (p.items || []).map(jobLine)], ['Vấn đề còn mở', p.open]].filter(([, l]) => l?.length).map(([h, l]) => `${h}\n${l.map(x => '- ' + x).join('\n')}`).join('\n\n');

    // ---------- Biên bản đúng thể thức ----------
    const jobsOf = (note, tasks, delegations) => [...delegations.filter(d => d.sourceId === note.id).map(d => ({ who: d.assignee, text: d.title, due: d.dueDate || '', done: d.status === 'done' })), ...tasks.filter(t => t.sourceId === note.id).map(t => ({ who: '', text: t.title.replace(/^\(chưa rõ ai làm\) /, ''), due: t.dueDate || '', done: t.status === 'done' }))];
    const endOf = (time, n) => { if (!Core.parseTime(time)) return ''; const [h, m] = time.split(':').map(Number), t = Math.min(1439, h * 60 + m + (n || 60)); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
    /** Gom mọi thứ đã biết thành một biểu mẫu để Sếp soát. keep = điều Sếp đã điền lần trước cho cả app */
    function formOf(note, { tasks = [], delegations = [], contacts = [], event = null, prev = null, keep = {}, people = [] } = {}) {
        const p = split(note.content), jobs = jobsOf(note, tasks, delegations), old = note.form || {}, role = n => contacts.find(c => fold(c.name) === fold(n))?.role || '', name = n => { const r = role(n); return r && !/nhân sự \/ đối tác/iu.test(r) ? `${n}, ${r}` : n; };
        const back = prev ? jobsOf(prev, tasks, delegations) : [], who = [...new Set([...p.people, ...people, ...jobs.map(j => j.who)].filter(x => x && !/^(?:sếp|người [A-Z]\d*)$/iu.test(x)))];
        return {
            parent: keep.parent || '', unit: keep.unit || '', no: '', title: note.meeting?.title || note.title, date: note.meeting?.date || '', from: event?.time || note.meeting?.from || '', to: event ? endOf(event.time, event.duration) : note.meeting?.to || '', place: (event?.location || '').trim() || keep.place || '', chair: keep.chair || '', clerk: keep.clerk || '', present: who.map(name), absent: '', copies: keep.copies || '',
            ...old, points: p.points, decisions: p.decisions, open: p.open, jobs: jobs.length ? jobs : p.work.map(readJob), back
        };
    }
    /** "Lan: Nộp báo cáo, hạn 25/12" → {who, text, due} */
    function readJob(l) { const m = l.match(/^(?:([^:,]{2,40}):\s+)?(.+?)(?:,\s*(?:hạn|ngày)\s+(.+))?$/iu); return m ? { who: m[1] || '', text: up(m[2]), due: '', dueText: m[3] || '', done: false } : { who: '', text: l, due: '', done: false }; }
    const DOTS = '……………………', day = d => { const [y, m, n] = String(d || '').split('-'); return y && n ? `ngày ${n} tháng ${m} năm ${y}` : 'ngày …… tháng …… năm ………'; }, hour = t => Core.parseTime(t) ? `${t.split(':')[0]} giờ ${t.split(':')[1]}` : '…… giờ ……', dueOf = j => dmy(j.due) || j.dueText || '';
    /** Danh sách đoạn văn của biên bản, dùng chung cho bản chữ và bản Word */
    function blocks(f) {
        const out = [], t = (text, o = {}) => out.push({ text, ...o }), list = l => l.forEach(x => t(x.replace(/[;.]?$/, x.match(/[?!…]$/) ? '' : '.'), { item: true })), H = x => t(x, { h: true });
        let n = 0; const no = x => `${++n}. ${x}`;
        t(`Thời gian bắt đầu: ${hour(f.from)}, ${day(f.date)}`); t(`Địa điểm: ${f.place || DOTS}`); t(`Chủ trì: ${f.chair || DOTS}`); t(`Thư ký (người ghi biên bản): ${f.clerk || DOTS}`);
        if (f.present.length) { t('Thành phần tham dự:'); f.present.forEach(x => t(x, { item: true })); } else t(`Thành phần tham dự: ${DOTS}`); if (f.absent) t(`Vắng mặt: ${f.absent}`);
        if (f.back.length) { H(no('Rà soát việc cuộc họp trước')); f.back.forEach(j => t(`${j.who ? j.who + ': ' : ''}${j.text}${dueOf(j) ? `, hạn ${dueOf(j)}` : ''}: ${j.done ? 'đã xong' : 'chưa xong'}.`, { item: true })); }
        H(no('Nội dung cuộc họp')); f.points.length ? list(f.points) : t(DOTS); H(no('Kết luận')); f.decisions.length ? list(f.decisions) : t(DOTS);
        if (f.jobs.length) { H(no('Phân công thực hiện')); out.push({ table: [['STT', 'Nội dung công việc', 'Người thực hiện', 'Thời hạn'], ...f.jobs.map((j, i) => [String(i + 1), j.text, j.who || f.chair.replace(/,.*$/, ''), dueOf(j)])] }); }
        if (f.open.length) { H(no('Vấn đề còn để ngỏ')); list(f.open); }
        t(`Cuộc họp kết thúc vào ${hour(f.to)}, ${day(f.date)}./.`, { gap: true }); return out;
    }
    function plain(f) {
        const body = blocks(f).map(b => b.table ? b.table.slice(1).map(r => `${r[0]}. ${r[1]}${r[2] ? ` (${r[2]}${r[3] ? ', hạn ' + r[3] : ''})` : r[3] ? ` (hạn ${r[3]})` : ''}`).join('\n') : b.h ? '\n' + b.text.toUpperCase() : (b.item ? '- ' : b.gap ? '\n' : '') + b.text).join('\n');
        return `${[f.parent, f.unit].filter(Boolean).join('\n').toUpperCase()}${f.parent || f.unit ? '\n\n' : ''}BIÊN BẢN\n${up(f.title)}\n\n${body}\n\nTHƯ KÝ: ${f.clerk || DOTS}\nCHỦ TRÌ: ${f.chair || DOTS}${f.copies ? `\n\nNơi nhận: ${f.copies}` : ''}`;
    }

    // ---------- Đóng gói Word (.docx là file zip chứa XML) ----------
    const TABLE = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; } return t; })();
    const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
    /** [[tên, chữ]] → Uint8Array của một file zip không nén */
    function zip(files) {
        const enc = new TextEncoder(), parts = [], dir = []; let at = 0; const put = b => { parts.push(b); at += b.length; }, head = (n, f) => { const b = new Uint8Array(n), v = new DataView(b.buffer); f(v); return b; };
        for (const [name, text] of files) {
            const n = enc.encode(name), d = enc.encode(text), c = crc32(d), start = at, common = (v, o) => { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 8, 0x21, true); v.setUint32(o + 10, c, true); v.setUint32(o + 14, d.length, true); v.setUint32(o + 18, d.length, true); v.setUint16(o + 22, n.length, true); };
            put(head(30, v => { v.setUint32(0, 0x04034b50, true); common(v, 4); })); put(n); put(d); dir.push([head(46, v => { v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); common(v, 6); v.setUint32(42, start, true); }), n]);
        }
        const from = at; dir.forEach(([h, n]) => { put(h); put(n); }); const size = at - from; put(head(22, v => { v.setUint32(0, 0x06054b50, true); v.setUint16(8, dir.length, true); v.setUint16(10, dir.length, true); v.setUint32(12, size, true); v.setUint32(16, from, true); }));
        const out = new Uint8Array(at); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out;
    }
    // eslint-disable-next-line no-control-regex
    const xml = s => nfc(s).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PKG = 'http://schemas.openxmlformats.org/package/2006', HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    const run = (t, o = {}) => `<w:r><w:rPr>${o.b ? '<w:b/>' : ''}${o.i ? '<w:i/>' : ''}${o.u ? '<w:u w:val="single"/>' : ''}${o.size ? `<w:sz w:val="${o.size}"/><w:szCs w:val="${o.size}"/>` : ''}</w:rPr><w:t xml:space="preserve">${xml(t)}</w:t></w:r>`;
    const para = (t, o = {}) => `<w:p><w:pPr>${o.next ? '<w:keepNext/>' : ''}<w:spacing w:before="${o.before ?? 60}" w:after="${o.after ?? 60}" w:line="${o.line || 288}" w:lineRule="auto"/>${o.item ? '<w:ind w:left="851" w:hanging="284"/>' : o.first ? '<w:ind w:firstLine="567"/>' : ''}<w:jc w:val="${o.align || 'both'}"/></w:pPr>${o.item ? run('-  ') : ''}${t === '' ? '' : run(t, o)}</w:p>`;
    const cell = (w, body, line) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/><w:vAlign w:val="${line ? 'center' : 'top'}"/></w:tcPr>${body}</w:tc>`, row = (cells, head) => `<w:tr><w:trPr><w:cantSplit/>${head ? '<w:tblHeader/>' : ''}</w:trPr>${cells}</w:tr>`;
    const table = (widths, rows, line) => `<w:tbl><w:tblPr><w:tblW w:w="${widths.reduce((a, b) => a + b, 0)}" w:type="dxa"/>${line ? `<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`).join('')}</w:tblBorders>` : ''}<w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${widths.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${rows}</w:tbl>`;
    /** Khổ A4, lề trái 30 mm, phải 15 mm, trên dưới 20 mm, chữ Times New Roman cỡ 13 */
    function docx(f) {
        const c = (t, o = {}) => para(t, { align: 'center', before: 0, after: 0, line: 264, ...o }), L = 3900, R = 5454;
        const top = table([L, R], row(cell(L, (f.parent ? c(f.parent.toUpperCase(), { size: 24 }) : '') + c((f.unit || DOTS).toUpperCase(), { b: true, size: 24 }) + c('———————', { size: 16 }) + c(`Số: ${f.no || '……'}/BB`, { size: 26 })) + cell(R, c('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', { b: true, size: 24 }) + c('Độc lập - Tự do - Hạnh phúc', { b: true, size: 26 }) + c('————————————', { size: 16 }))));
        const cols = [700, 4750, 2200, 1704], body = blocks(f).map(b => b.table ? table(cols, b.table.map((r, i) => row(r.map((x, k) => cell(cols[k], para(x, { align: !i || k !== 1 ? 'center' : 'left', b: !i, before: 40, after: 40, line: 252, size: 25 }), true)).join(''), !i)).join(''), true) : para(b.text, b.h ? { b: true, before: 160, next: true, first: true } : b.item ? { item: true } : { first: true, before: b.gap ? 160 : 60 })).join('');
        const sign = table([4677, 4677], row(cell(4677, c('THƯ KÝ', { b: true }) + c('(Chữ ký)', { i: true }) + c('').repeat(4) + c(f.clerk || '', { b: true })) + cell(4677, c('CHỦ TRÌ', { b: true }) + c('(Chữ ký)', { i: true }) + c('').repeat(4) + c(f.chair.replace(/,.*$/, '') || '', { b: true }))));
        const doc = `${HEAD}<w:document ${W}><w:body>${top}${c('BIÊN BẢN', { b: true, size: 28, before: 320 })}${c(up(f.title), { b: true, size: 28, after: 200 })}${body}${para('', { before: 0, after: 0 })}${sign}${f.copies ? para('Nơi nhận:', { b: true, i: true, size: 24, before: 240, after: 0 }) + f.copies.split(/[;\n]/).map(x => x.trim()).filter(Boolean).map((x, i, l) => para(`- ${x}${i < l.length - 1 ? ';' : '.'}`, { size: 22, before: 0, after: 0 })).join('') : para('', { before: 0, after: 0 })}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="851" w:bottom="1134" w:left="1701" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`;
        const styles = `${HEAD}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="26"/><w:szCs w:val="26"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`;
        const type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
        return zip([['[Content_Types].xml', `${HEAD}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${type}document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${type}styles+xml"/></Types>`],
            ['_rels/.rels', `${HEAD}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/></Relationships>`], ['word/_rels/document.xml.rels', `${HEAD}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/styles" Target="styles.xml"/></Relationships>`], ['word/document.xml', doc], ['word/styles.xml', styles]]);
    }

    // ---------- Tin gửi sau họp ----------
    /** who trống = tin cho cả nhóm */
    function recap(f, { who = '', you = '', me = 'mình' } = {}) {
        const at = `"${f.title}"${f.date ? ` ngày ${dm(f.date)}` : ''}`, jobs = f.jobs.filter(j => !j.done), line = j => `${j.text}${dueOf(j) ? `, hạn ${j.due ? dm(j.due) : j.dueText}` : ''}`;
        if (who) { const l = jobs.filter(j => fold(j.who) === fold(who)); return `Chào ${you || who}, sau cuộc họp ${at}, ${me} gửi ${you || who} phần việc:\n${l.map((j, i) => `${i + 1}. ${line(j)}`).join('\n')}${f.decisions.length ? `\nCuộc họp đã chốt:\n${f.decisions.slice(0, 4).map(x => '- ' + x).join('\n')}` : ''}\n${up(you || who)} xem giúp ${me}, có gì vướng thì báo sớm nhé.`; }
        const by = new Map(); jobs.forEach(j => { const k = j.who || f.chair.replace(/,.*$/, '') || 'Chủ trì'; by.set(k, [...(by.get(k) || []), line(j)]); });
        return [`Kết quả cuộc họp ${at}`, f.decisions.length && `Đã chốt:\n${f.decisions.map(x => '- ' + x).join('\n')}`, by.size && `Phân công:\n${[...by].map(([k, l]) => l.length === 1 ? `- ${k}: ${l[0]}` : `- ${k}:\n${l.map(x => '  + ' + x).join('\n')}`).join('\n')}`, f.open.length && `Còn để ngỏ:\n${f.open.map(x => '- ' + x).join('\n')}`, 'Mọi người xem lại phần của mình, có gì chưa đúng thì báo ngay nhé.'].filter(Boolean).join('\n\n');
    }

    const WD = ['Chủ nhật', 'thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy'], longDay = d => `${WD[new Date(d + 'T12:00:00').getDay()]}, ngày ${dmy(d)}`;
    /** Lời mời họp, gửi Zalo hoặc email */
    function inviteMeet(ev, { you = '', me = 'mình' } = {}) {
        const what = nfc(ev.title).replace(/^(?:họp|cuộc họp|buổi họp)\s*/iu, '').replace(rx(`^(?:với|cùng)(?: .+?)?(?= về |$)`), '').replace(/^\s*(?:về|bàn về)?\s*/iu, '').trim();
        return `${you ? `Chào ${you}, ${me} mời ${you}` : 'Kính mời anh/chị'} dự ${/^(?:hội nghị|gặp)/iu.test(what) ? what.charAt(0).toLowerCase() + what.slice(1) : /^giao ban/iu.test(what) ? 'cuộc họp ' + what.charAt(0).toLowerCase() + what.slice(1) : 'cuộc họp'}:\n${what && !/^(?:giao ban|hội nghị|gặp)/iu.test(what) ? `- Nội dung: ${what}\n` : ''}- Thời gian: ${hour(ev.time)}, ${longDay(ev.date)}${ev.duration ? `, khoảng ${ev.duration % 60 ? ev.duration + ' phút' : ev.duration / 60 + ' tiếng'}` : ''}\n- Địa điểm: ${ev.location?.trim() || '……'}\n${you ? `${up(you)} xác nhận giúp ${me} nhé. Cảm ơn ${you}!` : 'Anh/chị vui lòng xác nhận tham dự. Trân trọng!'}`;
    }
    /** Chương trình họp: rà việc kỳ trước, việc đang chờ, vấn đề còn ngỏ, nội dung mới, kết luận */
    function agendaText(ev, { left = [], owe = [], open = [], prev = '', today = '' } = {}) {
        const line = r => `   - ${r.assignee ? r.assignee + ': ' : ''}${r.title}${r.dueDate ? `, hạn ${dm(r.dueDate)}${r.dueDate < today ? ' (trễ)' : ''}` : ''}`, out = []; let n = 0; const H = t => out.push(`${++n}. ${t}`);
        if (left.length) { H(`Rà soát việc từ cuộc họp ${prev ? 'ngày ' + dm(prev) : 'trước'}`); out.push(...left.slice(0, 10).map(line)); } if (owe.length) { H('Tiến độ việc đang chờ'); out.push(...owe.slice(0, 8).map(line)); } if (open.length) { H('Vấn đề còn để ngỏ lần trước'); out.push(...open.slice(0, 6).map(x => '   - ' + x)); }
        H('Nội dung mới'); out.push('   - ……', '   - ……'); H('Kết luận và phân công'); return `CHƯƠNG TRÌNH HỌP\n${up(ev.title)}\nThời gian: ${hour(ev.time)}, ${longDay(ev.date)}${ev.location?.trim() ? `\nĐịa điểm: ${ev.location.trim()}` : ''}\n\n${out.join('\n')}`;
    }

    // ---------- Hỏi lại cuộc họp ----------
    const STOPW = new Set('co khong gi nao sao the nhi vay a em anh oi nhe ve den toi trong cuoc buoi hop hom qua nay truoc tuan thu hai ba tu nam sau bay ngay la da thi ma va cua noi nhac lai bai viec van de chuyen nguoi duoc giao ban sang chieu toi xem tim cho giup minh sep'.split(' '));
    const topicWords = t => [...new Set(fold(t).split(' ').filter(w => w.length > 1 && !STOPW.has(w)))];
    /** Chọn các lượt nói khớp nhất. recs: [{id, title, date, turns, names}] → [{rec, turn, who, s}] theo thứ tự cuộc họp mới trước */
    function searchTurns(recs, { who = '', topic = '', max = 5 } = {}) {
        const ws = topicWords(topic), raw = nfc(topic).toLowerCase(), hits = [], nameIs = n => n && who && (fold(n) === fold(who) || fold(n).endsWith(' ' + fold(who)) || fold(who).endsWith(' ' + fold(n)));
        for (const rec of recs) for (const turn of rec.turns || []) {
            const n = rec.names?.[turn.s] || ''; if (who && !nameIs(n)) continue; const f = ` ${fold(turn.x)} `, got = ws.filter(w => f.includes(` ${w} `)).length; if (ws.length && got < Math.ceil(ws.length * (ws.length > 2 ? .67 : 1))) continue; if (!ws.length && !who) continue;
            hits.push({ rec, turn, who: n, s: ws.length ? got / ws.length + (raw && nfc(turn.x).toLowerCase().includes(raw) ? 1 : 0) : Math.min(1, turn.x.length / 200) + (/\d/.test(turn.x) ? .5 : 0) });
        }
        const best = hits.sort((a, b) => b.s - a.s || (b.rec.date || '').localeCompare(a.rec.date || '')).slice(0, max); return best.sort((a, b) => (b.rec.date || '').localeCompare(a.rec.date || '') || a.turn.t - b.turn.t);
    }
    const MEET = '(?:(?:cuộc |buổi )?(?:họp|giao ban|hội nghị)|cuộc|buổi|biên bản|ghi âm)', CALL = rx(`^(?:(?:em|orion|thư ký)(?: ơi)?,? )+`), TAIL = rx(`(?:,? (?:nhé|nha|đi|giúp ${ME}|cho ${ME}|em|với|ạ|vậy|thế|nhỉ))+$`);
    const ALL = /^(?:tất cả )?(?:mọi người|cả (?:nhóm|phòng|đội|tổ)|anh em|các (?:phòng|bạn|anh chị|em)|toàn thể(?: .+)?)?$/iu;
    const LATEST = / (?:gan nhat|moi nhat|vua roi|vua xong|vua hop|lan truoc|hom truoc) /;
    /** Khoảng ngày của cuộc họp được hỏi: một ngày, tuần này, tuần trước, tháng này… */
    function range(text, today) {
        const f = ` ${fold(text)} `, A = Local.addDays, wd = new Date(today + 'T12:00:00').getDay() || 7; if (/ tuan nay /.test(f)) return { from: A(today, 1 - wd), to: today, name: 'tuần này' }; if (/ tuan truoc | tuan roi | tuan vua (?:roi|qua) /.test(f) && !/ (?:thu (?:hai|ba|tu|nam|sau|bay|\d)|chu nhat) /.test(f)) return { from: A(today, -6 - wd), to: A(today, -wd), name: 'tuần trước' };
        if (/ thang nay /.test(f)) return { from: today.slice(0, 8) + '01', to: today, name: 'tháng này' }; if (/ thang truoc /.test(f)) { const d = A(today.slice(0, 8) + '01', -1); return { from: d.slice(0, 8) + '01', to: d, name: 'tháng trước' }; }
        const d = Office().pastDate(text, today); return d ? { from: d, to: d, name: d === today ? 'hôm nay' : `ngày ${dm(d)}` } : LATEST.test(f) ? { last: true, name: 'gần nhất' } : null;
    }
    /** Người được nhắc tên trong câu. So cả dấu, để "lần trước" không thành Lan */
    const named = (s, people) => people.find(p => rx(`${B}${nfc(p).replace(/[^\p{L}\p{N} ]/gu, '.')}${E}`).test(s)) || people.find(p => { const l = nfc(p).split(' ').at(-1); return l !== p && people.filter(q => nfc(q).split(' ').at(-1) === l).length === 1 && rx(`${B}${l}${E}`, 'u').test(s); }) || '';
    function understand(text, { today, people = [] } = {}) {
        const s = one(text).replace(CALL, '').replace(/[?.!]+$/, '').replace(TAIL, ''), f = ` ${fold(s)} `; let m; if (s.split(' ').length > 40) return null;
        if ((m = s.match(rx(`^(?:thêm|ghi|lưu|note|chép)(?: (?:lại|thêm|nhanh|giúp ${ME}))*(?: vào| cho)? (?:biên bản|cuộc họp|sổ họp|họp)(?: (?:này|là|rằng))*(\\s*[:,]\\s*|\\s+)(.+)$`)))) {
            const into = rx(`^(?:thêm|ghi|lưu|note|chép).{0,20} (?:vào|cho) `).test(s) || /:/.test(m[1]) || /^(?:note|thêm)/iu.test(s); if (into && m[2].split(' ').length > 1 && !rx(`^(?:họp|hôm|ngày|tuần|cuộc|của|với|gần|mới|từ|bằng)${E}`).test(m[2])) return { do: 'jot', text: m[2] };
        }
        if (/^ (?:mo |vao )?(?:ghi nhanh(?: (?:cuoc )?hop)?|so hop|ghi chep (?:cuoc )?hop|ghi (?:cuoc )?hop(?: nay)?|bat dau ghi (?:cuoc )?hop|bat dau (?:cuoc )?hop|(?:em )?bat dau ghi bien ban) $/.test(f) || /^ (?:anh |toi )?dang (?:trong |o )?(?:cuoc )?hop /.test(f) && / ghi /.test(f)) return { do: 'desk' };
        if ((m = s.match(rx(`^(?:soạn|lập|làm|viết|lên|chuẩn bị)(?: (?:giúp|cho) ${ME})? (?:chương trình|nội dung|nghị trình|agenda)(?: cho)? (?:(?:cuộc|buổi) )?(họp|giao ban|gặp|hội nghị)(.*)$`)))) return { do: 'agenda', q: one(`${m[1]}${m[2]}`) };
        // "soạn thư mời họp thứ sáu 9 giờ": chỉ soạn. "mời Lan và Minh họp 9 giờ sáng mai": đặt lịch rồi soạn
        if ((m = s.match(rx(`^(?:soạn|viết|làm|lập|gửi)(?: (?:giúp|cho) ${ME})? (?:thư|giấy|tin|lời) mời (.*?)(?:dự |tham dự |tham gia )?((?:họp|giao ban|gặp|hội nghị)${E}.*)$`)))) return { do: 'invite', who: one(m[1]), q: one(m[2]) };
        if ((m = s.match(rx(`^mời (.+?) (?:đến |tới |dự |tham dự |tham gia |vào )*((?:họp|giao ban|gặp)${E}.*)$`))) && (ALL.test(m[1]) || people.some(p => ` ${fold(m[1])} `.includes(` ${fold(p)} `) || fold(p).endsWith(' ' + fold(m[1]))))) return { do: 'invite', who: one(m[1]), q: one(m[2]), book: true };
        const when = range(s, today); if (s.split(' ').length > 26) return null;
        if (/ bien ban | ket qua hop | hop /.test(f)) {
            if (/ (?:word|docx|dung (?:mau|the thuc|chuan)|chinh thuc|theo mau|ky ten|the thuc) /.test(f) && / (?:xuat|lam|tao|lap|in|soan|viet|chuyen|tai|cho|dua) /.test(f) && / bien ban /.test(f)) return { do: 'word', when, q: s };
            if (/^ (?:soan (?:tin |thu )?|gui |nhan |bao |thong bao )/.test(f) && / (?:bien ban|ket qua (?:cuoc )?hop|ket luan (?:cuoc )?hop|viec (?:\S+ )*sau (?:cuoc |buoi )?hop|noi dung (?:cuoc )?hop) /.test(f)) { const who = named(s, people); return { do: 'send', when, who, q: s }; }
            if (when && / bien ban /.test(f) && /^ (?:em )?(?:mo|xem|doc|cho|tim|lay)? ?(?:lai |anh |toi |xem |giup )*bien ban /.test(f) && !/ (?:ve|chot|noi) /.test(f)) return { do: 'open', when, q: s };
            if (/ (?:tom tat|tom luoc|noi lai|nhac lai|diem lai) /.test(f) && / (?:cuoc|buoi|hop|bien ban) /.test(f) && (when && (!when.from || when.from === when.to) || !when && / (?:cuoc|buoi|bien ban) /.test(f)) && !/ (?:file|ghi am|tai lieu|cac|nhung) /.test(f)) return { do: 'sum', when, q: s };
            if ((/ hop (?:voi|cung) /.test(f) || when && when.from === when.to && / (?:hop|giao ban)(?: hom qua| hom nay| sang nay| chieu qua)? (?:da )?(?:ban|noi|trao doi) /.test(f)) && / (?:noi|ban|trao doi)(?: duoc| ve| nhung)* (?:gi|the nao|viec gi|chuyen gi) $/.test(f) && (when || / lan (?:truoc|gan nhat) /.test(f))) return { do: 'sum', when: when || { last: true, name: 'gần nhất' }, q: s };
            if (when && when.from === when.to && / (?:doc|nhac|xem) lai (?:phan )?ket luan /.test(f)) return { do: 'sum', when, q: s };
            if (when && when.from !== when.to && / (?:chot|ket luan|hop) /.test(f) && / (?:chot|ket luan|quyet|quyet dinh|thong nhat|hop) (?:duoc )?(?:nhung )?(?:gi|the nao|viec gi) | tong hop | tom tat | liet ke (?:\S+ ){0,2}(?:quyet dinh|ket luan) /.test(f) && !/ (?:lich|bao nhieu|may) /.test(f)) return { do: 'digest', ...when, q: s };
            if ((when || / (?:cuoc|buoi|tu|sau) hop /.test(f)) && (/ (?:ai|nhung ai) (?:duoc giao|phai lam|chua (?:lam|xong)|con no|lam gi) | giao (?:viec )?(?:gi |nhung gi |viec gi |cho ai |ai )| giao (?:\S+ ){1,4}(?:viec )?(?:gi|nhung gi) $| viec (?:nao |gi )?(?:sau|sinh ra|tu) (?:\S+ ){0,2}hop /.test(f))) return { do: 'jobs', when, open: / chua | con no /.test(f), who: / giao (?:cho )?(?!ban )/.test(f) ? named(s, people) : '', q: s };
        }
        // "Lan nói gì về hạn mức trong cuộc họp hôm qua", "cuộc họp nào bàn về nợ xấu", "ai nói về lãi suất"
        if (rx(`${B}(?:nói|phát biểu|nhắc|đề cập|bàn|ý kiến|trao đổi|hứa)${E}`).test(s) && / (?:gi|sao|the nao|ai|nao|khong|luc nao|doan nao|bao nhieu) /.test(f) && !/^ (?:em |orion |nhac )/.test(f)) {
            const meet = rx(`${B}${MEET}${E}`).test(s), t = s.match(rx(`${B}(?:về|đến|tới)(?: (?:việc|chuyện|vấn đề|vụ))? (.+)$`)), w = s.match(rx(`(?:^|${MEET}[^,]*?,? )((?:\\p{L}+ ){1,4}?)(?:có |đã |sẽ )*(?:nói|phát biểu|nhắc|đề cập|bàn|ý kiến|trao đổi|hứa)${E}`)); let topic = t ? t[1] : '';
            topic = topic.replace(rx(`(?:^| )(?:trong|ở|tại|hồi|của)? ?${MEET}(?: .*)?$`), '').replace(rx(`${B}(?:hôm (?:qua|nay|kia|trước)|sáng nay|chiều nay|(?:tuần|tháng) (?:này|trước|rồi)|thứ (?:hai|ba|tư|năm|sáu|bảy|[2-7])|ngày \\d{1,2}(?:/\\d{1,2})?|gì|không|thế nào|ra sao|như thế nào)${E}`, 'giu'), ' ').replace(rx(`(?: (?:trong|ở|tại|hồi))+\\s*$`), ''); topic = one(topic).replace(/^(?:cái|những|các|điều|nội dung|việc|chuyện)$/iu, '');
            if (!topic && t && meet && when && (when.last || when.from === when.to) && /(?:họp|giao ban|gần nhất|vừa rồi|hôm qua|hôm nay|sáng nay) (?:đã )?(?:nói|bàn|trao đổi)/iu.test(s)) return { do: 'sum', when, q: s };   // "cuộc họp gần nhất nói về cái gì"
            const cand = w ? one(w[1]).replace(rx(`^(?:trong|ở|tại|hôm|qua|nay|sáng|chiều|cuộc|buổi|họp|giao ban) `, 'giu'), '') : '', tail = cand.split(' ').map((_, i, a) => a.slice(i).join(' ')), who = tail.map(x => people.find(p => fold(p) === fold(x)) || (x && people.filter(p => fold(p).endsWith(' ' + fold(x))).length === 1 && x)).find(Boolean) || '';
            if ((meet || who && topic) && (topic || who) && (meet || when)) return { do: 'said', who, topic, when, q: s };
        }
        return null;
    }
    const calc = { split, structure, toText, workOf, formOf, blocks, plain, docx, zip, crc32, recap, searchTurns, topicWords, range, understand, readJob, inviteMeet, agendaText };
    if (node) { module.exports = calc; return; }

    // ---------- Từ đây dùng dữ liệu và giao diện của app ----------
    const P = () => root.ThuKyPlanner, U = () => P().ui, C = () => root.ThuKyCommands, O = () => root.ThuKyOffice, esc = escapeHTML, nowHM = () => new Date().toTimeString().slice(0, 5), mins = t => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + m; };
    const short = (t, n) => { t = one(t); if (t.length <= n) return t; const i = t.lastIndexOf(' ', n); return t.slice(0, i > n / 2 ? i : n) + '…'; };
    const label = () => new Date().toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }), leave = fn => { root.ThuKyVoice.end(); fn(); return { opened: true }; }, title = n => n.isConfidential ? 'cuộc họp Mật' : n.meeting?.title || n.title.replace(/^Ghi nhanh: /, '');
    const names = () => [...new Set([...contacts.map(c => c.name), ...delegations.map(d => d.assignee), ...tasks.map(t => t.promisedTo)].filter(Boolean))], ctxNow = date => ({ today: date || todayISO, now: date && date !== todayISO ? '00:00' : nowHM(), people: names() });
    const isMinutes = n => !!n.meeting || /biên bản/iu.test(nfc(n.tags)), metOn = n => n.meeting?.date || '', eventOf = n => meetings().find(e => e.id === n.meeting?.eventId) || meetings().find(e => e.date === metOn(n) && fold(e.title) === fold(n.meeting?.title || '')) || null;
    /** Cuộc họp đang diễn ra, sắp bắt đầu trong 10 phút, hoặc vừa xong chưa quá 90 phút */
    const current = () => { const now = mins(nowHM()); return meetings().filter(e => e.date === todayISO && !e.allDay && !e.work && e.time && mins(e.time) - 10 <= now && now <= mins(e.time) + (+e.duration || 60) + 90).sort((a, b) => b.time.localeCompare(a.time))[0] || null; };
    const jotOf = ev => notes.find(n => n.jot && (ev ? n.meeting?.eventId === ev.id || !n.meeting?.eventId && n.meeting?.date === ev.date && fold(n.meeting?.title) === fold(ev.title) : !n.meeting?.eventId && Date.now() - n.jot < 3 * 36e5));
    const met = (ev, name) => ({ title: ev ? ev.title : name, date: ev?.date || todayISO, ...(ev?.id ? { eventId: ev.id } : {}), ...(ev?.seriesId ? { seriesId: ev.seriesId } : {}) });
    const guarded = t => askFirst() && Core.needsConfirmSpoken(t);
    /** Thêm một dòng vào ghi nhanh. Chạy trong transact để hoàn tác được */
    function put(ev, text, name) {
        let n = jotOf(ev); const line = `- [${nowHM()}] ${up(one(text))}`, secret = guarded(text);
        if (n) { n.content = `${n.content}\n${line}`; if (secret) n.isConfidential = true; n.updatedAt = label(); } else { const m = met(ev, name || `Cuộc họp ${nowHM()} ngày ${dm(todayISO)}`); n = { id: uid('n'), title: `Ghi nhanh: ${m.title}`, tags: 'Biên bản', content: line, pinned: false, isConfidential: secret, meeting: m, jot: Date.now(), updatedAt: label() }; notes.unshift(n); }
        return n;
    }
    function jot(a) { const ev = current(); let n; const r = C().transact(() => { n = put(ev, a.text); return [`📝 ${title(n)}: đã ghi thêm`]; }); return { reply: `Dạ, em ghi vào ${n.isConfidential ? 'cuộc họp này' : `"${title(n)}"`} rồi ạ.`, badges: r.badges, txId: r.txId, tools: [{ label: 'Xem ghi nhanh', run: () => leave(() => desk(ev)) }] }; }

    const KINDS = [['', 'Ý chính'], ['Chốt: ', 'Chốt'], ['Việc: ', 'Giao việc'], ['Còn treo: ', 'Còn treo']], HINT = { '': 'Ý chính vừa nói', 'Chốt: ': 'Điều vừa chốt', 'Việc: ': 'Lan làm báo cáo, thứ sáu nộp', 'Còn treo: ': 'Điều chưa quyết được' };
    /** Sổ họp: gõ hoặc đọc từng dòng trong lúc họp */
    function desk(ev) {
        root.ThuKyVoice.end(); if (!ev?.title) ev = current(); const u = U(), box = u.sheet(ev ? `Ghi nhanh: ${ev.title}` : 'Ghi nhanh cuộc họp'); let kind = '', name = '';
        box.insertAdjacentHTML('beforeend', `${ev ? `<p>${esc(ev.time)}${ev.location?.trim() ? ', ' + esc(ev.location) : ''}. Mỗi ý một dòng, có giờ kèm theo. Họp xong em chia mục và lập biên bản, không cần mạng.</p>` : '<input id="mn-name" aria-label="Tên cuộc họp" placeholder="Tên cuộc họp"><p style="margin-top:8px">Mỗi ý một dòng, có giờ kèm theo. Họp xong em chia mục và lập biên bản, không cần mạng.</p>'}`);
        const nameIn = box.querySelector('#mn-name'), old = jotOf(ev); if (nameIn) { nameIn.value = old ? title(old) : ''; nameIn.onchange = () => { name = nameIn.value.trim(); const n = jotOf(ev); if (n && name) C().transact(() => { n.meeting.title = name; n.title = `Ghi nhanh: ${name}`; return []; }); }; }
        const tabs = u.acts(box, ...KINDS.map(([k, l]) => { const b = u.btn(l, () => { kind = k; [...tabs.children].forEach((x, i) => x.classList.toggle('on', KINDS[i][0] === k)); inp.placeholder = HINT[k]; inp.focus(); }, k === kind ? 'on' : ''); return b; }));
        const line = document.createElement('div'), inp = document.createElement('input'), host = document.createElement('div'); line.style.cssText = 'display:flex;gap:8px;margin-top:10px'; inp.placeholder = HINT['']; inp.setAttribute('aria-label', 'Nội dung ghi nhanh'); inp.enterKeyHint = 'done';
        const add = () => { const t = inp.value.trim(); if (!t) return inp.focus(); C().transact(() => { put(ev, kind + t, name); return []; }); inp.value = ''; inp.focus(); draw(); }; inp.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(); } }; line.append(inp, u.btn('Ghi', add, 'p')); box.append(line, host);
        const draw = () => {
            host.innerHTML = ''; const n = jotOf(ev), l = n ? n.content.split('\n').filter(Boolean) : []; if (!l.length) return; u.head(host, `Đã ghi ${l.length} ý`);
            l.map((x, i) => [x, i]).reverse().forEach(([x, i]) => { const m = x.match(/^- \[(\d\d:\d\d)\] (.*)$/) || ['', '', x.replace(/^- /, '')]; u.row(host, m[2], m[1], u.btn('Bỏ', () => { C().transact(() => { const k = n.content.split('\n').filter(Boolean); k.splice(i, 1); if (k.length) n.content = k.join('\n'); else notes.splice(notes.indexOf(n), 1); return []; }); draw(); })); });
            u.acts(host, u.btn('Lập biên bản', () => finish(n), 'p'), u.btn('🎙 Đọc thêm bằng giọng', () => P().minutes(ev || { ...n.meeting, title: n.meeting.title })));
        };
        draw(); inp.focus({ preventScroll: true });
    }
    /** Ghi nhanh → bản nháp đã chia mục, Sếp soát rồi lưu */
    function finish(n) { const raw = n.content.replace(/^- /gm, ''); local(title(n), raw, { ...n.meeting }, n.isConfidential); }
    function local(name, raw, meeting, secret) { const p = structure(raw, ctxNow(meeting.date)); P().review(name, raw, toText({ ...p, items: [] }), p.items, meeting, { secret: secret ?? guarded(`${name} ${raw}`) }); }
    /** Chạy ngay trong lúc lưu biên bản: ghi nhanh của cùng cuộc họp đã nằm trong biên bản thì bỏ */
    function absorb(note) { const i = notes.findIndex(n => n.jot && n !== note && (n.meeting?.eventId ? n.meeting.eventId === note.meeting?.eventId : n.meeting?.date === note.meeting?.date && fold(n.meeting?.title) === fold(note.meeting?.title))); if (i < 0) return; if (!note.originalContent) note.originalContent = notes[i].content; else if (!nfc(note.originalContent).includes(nfc(notes[i].content).split('\n')[0].replace(/^- \[\d\d:\d\d\] /, ''))) note.originalContent += `\n\nGhi nhanh trong họp:\n${notes[i].content}`; notes.splice(i, 1); }
    /** Chương trình họp gợi ý từ việc còn treo của kỳ trước. Mục Mật không ghi */
    function agendaNow(a) {
        const over = e => notes.some(n => !n.jot && n.meeting?.eventId === e.id && metOn(n) === e.date);   // cuộc đã có biên bản thì soạn cho kỳ sau
        const l = meetings().filter(e => !e.work && !e.isConfidential && !over(e) && (e.date > todayISO || e.date === todayISO && mins(e.time) + (+e.duration || 60) > mins(nowHM()))).sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time)), w = Local.when(a.q, ctxNow()), ks = tokens(w.bad ? a.q : w.rest || ''), day_ = w.bad ? '' : w.date;
        const pool = l.filter(e => !day_ || e.date === day_), ev = ks.length ? pool.find(e => ks.every(k => ` ${fold(e.title)} `.includes(` ${k} `))) || pool.find(e => { const hit = ks.filter(k => ` ${fold(e.title)} `.includes(` ${k} `)); return hit.length * 2 >= ks.length || hit.some(k => names().some(n => fold(n).split(' ').at(-1) === k)); }) : pool[0]; if (!ev && ks.length && !day_) return null; if (!ev) return { reply: `Dạ, em chưa thấy cuộc họp nào ${day_ || ks.length ? 'khớp ' : ''}sắp tới trong lịch ạ. Sếp đặt lịch họp trước, em soạn chương trình theo cuộc đó.` };
        const b = O().meetingBrief(ev, { events: meetings(), tasks, delegations, notes: notes.filter(n => !n.jot), contacts, date: todayISO }), text = agendaText(ev, { left: b.left.map(x => x.r).filter(r => !r.isConfidential), owe: b.owe.filter(r => !r.isConfidential), open: b.prev && !b.prev.isConfidential ? split(b.prev.content).open : [], prev: b.prev ? metOn(b.prev) : '', today: todayISO });
        return leave(() => root.ThuKySched.letter('Chương trình họp', text));
    }
    function invite(a) {
        const p = Local.understand('đặt lịch ' + a.q + (a.book && !ALL.test(a.who) ? ` với ${a.who}` : ''), ctxNow()), act = p?.do === 'add' && p.act?.type === 'create_event' ? p.act : null, w = act ? { date: act.date, time: act.time } : Local.when(a.q, ctxNow()), who = ALL.test(a.who) ? '' : a.who;
        const ks = tokens(w.rest || a.q), ev = meetings().filter(e => !e.work && !e.isConfidential && e.date >= todayISO && (!w.date || e.date === w.date) && (!w.time || e.time === w.time)).sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time)).find(e => w.time || ks.length && ks.every(k => ` ${fold(e.title)} `.includes(` ${k} `)) || !ks.length && w.date);
        const card = contacts.find(c => who && fold(c.name) === fold(who)) || {}, open_ = e => root.ThuKySched.letter(who ? `Mời ${who} họp` : 'Thư mời họp', inviteMeet(e, { you: card.callAs || who, me: card.callMe || 'mình' }), card.phone);
        if (ev && !a.book) return leave(() => open_(ev)); if (!act) return w.date && !w.time ? { reply: `Dạ, mời họp ${dayWord(w.date)} lúc mấy giờ ạ?${root.ThuKySched.hint(w.date, w.part || '')} Sếp nói lại cả câu kèm giờ giúp em.` } : null; if (!a.book) return leave(() => open_({ location: '', ...act }));
        const same = ev && ev.time === act.time && who && a.who.split(/,| và | với /u).every(x => ` ${fold(ev.title)} `.includes(` ${fold(x)} `)); if (same) return leave(() => open_(ev));
        const r = C().apply([act], '', {}), at = { location: '', ...act }; return { reply: `Dạ, em đặt "${act.title}" lúc ${act.time} ${dayWord(act.date)} ạ. Sếp bấm để em soạn lời mời.`, badges: r.badges, txId: r.txId, ask: r.ask, tools: [{ label: `Soạn lời mời ${a.who}`, run: () => leave(() => open_(at)) }] };
    }
    const dayWord = d => d === todayISO ? 'hôm nay' : d === Local.addDays(todayISO, 1) ? 'ngày mai' : `${WD[new Date(d + 'T12:00:00').getDay()]} ${dm(d)}`;
    const jotText = ev => { const n = jotOf(ev); return n ? n.content.replace(/^- /gm, '') : ''; };
    /** Phần ngữ cảnh gửi kèm cho AI viết biên bản: ghi nhanh của Sếp và việc còn treo từ lần trước. Mục Mật không gửi */
    function context(m) {
        const ev = m?.eventId ? meetings().find(e => e.id === m.eventId) || m : m, n = m && notes.find(x => x.jot && !x.isConfidential && (m.eventId ? x.meeting?.eventId === m.eventId : x.meeting?.date === m.date && fold(x.meeting?.title) === fold(m.title))), out = []; if (n) out.push(`Sếp ghi nhanh trong họp, tin cậy hơn bản chép về tên riêng và con số:\n${n.content}`);
        const prev = ev?.title && O().meetingBrief({ location: '', time: '00:00', ...ev }, { events: meetings(), tasks, delegations, notes, contacts, date: todayISO }), left = prev ? prev.left.filter(x => !x.r.isConfidential) : []; if (left.length) out.push(`Việc còn treo từ cuộc họp trước, đã có trong sổ (đừng ghi lại thành việc mới, trừ khi được giao hạn mới):\n${left.slice(0, 12).map(x => `- ${x.r.assignee ? aiSafeText(x.r.assignee) + ': ' : ''}${aiSafeTitle(x.r)}`).join('\n')}`);
        return out.length ? out.join('\n') + '\n' : '';
    }

    // ---------- Biên bản Word ----------
    const keepForm = () => settings.minutesForm || {}, prevOf = n => { const ev = eventOf(n) || { ...n.meeting, id: n.meeting?.eventId || n.id, time: '00:00' }; return O().meetingBrief(ev, { events: meetings(), tasks, delegations, notes: notes.filter(x => x.id !== n.id && !x.jot), contacts, date: metOn(n) || todayISO }).prev; };
    const formFor = n => { const ev = eventOf(n), where = ` ${fold(`${n.title} ${ev?.title || ''}`)} `; return formOf(n, { tasks, delegations, contacts, event: ev, prev: metOn(n) ? prevOf(n) : null, keep: keepForm(), people: names().filter(x => fold(x).length > 1 && where.includes(` ${fold(x)} `)) }); };
    async function deliver(bytes, name) {
        const type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', blob = new Blob([bytes], { type }), file = /iPhone|iPad|iPod/.test(navigator.userAgent) && root.File ? new File([blob], name, { type }) : null;
        if (file && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); showToast('Đã gửi file Word ra bảng Chia sẻ.', 'success'); } catch (e) { showToast(e.name === 'AbortError' ? 'Sếp đã đóng bảng Chia sẻ, file chưa lưu.' : 'Chưa mở được bảng Chia sẻ, Sếp bấm lại giúp em.', 'info'); } return; }
        const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); showToast('Đã tải file Word về máy.', 'success');
    }
    function formal(id) {
        const n = notes.find(x => x.id === id); if (!n) return showToast('Biên bản này không còn nữa ạ.', 'info'); const u = U(), box = u.sheet('Biên bản đúng thể thức'), f = formFor(n);
        box.insertAdjacentHTML('beforeend', '<p>Em điền sẵn những gì đã biết. Chỗ nào để trống, trong file Word là dòng chấm để điền tay. Tên đơn vị, chủ trì, thư ký em nhớ cho lần sau.</p>'); const fields = {};
        const field = (k, name, o = {}) => { const w = document.createElement('label'), i = document.createElement(o.rows ? 'textarea' : 'input'); w.style.cssText = `display:block;font-size:13px;flex:1 1 ${o.w || '100%'};min-width:0`; w.textContent = name; if (o.rows) i.rows = o.rows; else i.type = o.type || 'text'; i.value = Array.isArray(f[k]) ? f[k].join('\n') : f[k] || ''; if (o.hint) i.placeholder = o.hint; w.appendChild(i); fields[k] = i; return w; }, line = (...l) => { const d = document.createElement('div'); d.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-top:8px'; d.append(...l); box.appendChild(d); };
        line(field('parent', 'Đơn vị cấp trên', { w: '45%' }), field('unit', 'Đơn vị', { w: '45%' })); line(field('title', 'Tên cuộc họp'), field('no', 'Số', { w: '20%' }), field('date', 'Ngày', { type: 'date', w: '40%' })); line(field('from', 'Bắt đầu', { type: 'time', w: '40%' }), field('to', 'Kết thúc', { type: 'time', w: '40%' })); line(field('place', 'Địa điểm')); line(field('chair', 'Chủ trì', { w: '45%', hint: 'Họ tên, chức vụ' }), field('clerk', 'Thư ký', { w: '45%' }));
        line(field('present', 'Thành phần dự, mỗi người một dòng', { rows: Math.min(8, Math.max(3, f.present.length + 1)) })); line(field('absent', 'Vắng mặt')); line(field('decisions', 'Kết luận, mỗi ý một dòng', { rows: Math.max(3, f.decisions.length + 1) })); line(field('points', 'Nội dung cuộc họp', { rows: Math.min(12, Math.max(3, f.points.length + 2)) })); line(field('open', 'Còn để ngỏ', { rows: 2 })); line(field('copies', 'Nơi nhận', { hint: 'Như thành phần dự; Lưu: Văn thư' }));
        if (f.jobs.length) { u.head(box, `Phân công: ${f.jobs.length} việc, em lấy từ sổ`); f.jobs.forEach(j => u.row(box, j.text, [j.who || 'Chủ trì', dueOf(j) && 'hạn ' + dueOf(j)].filter(Boolean).join(', '))); }
        const read = () => { for (const k in fields) { const v = fields[k].value; f[k] = ['present', 'decisions', 'points', 'open'].includes(k) ? v.split('\n').map(x => x.trim()).filter(Boolean) : v.trim(); } return f; };
        const remember = () => { read(); const { parent, unit, no, title: t, date, from, to, place, chair, clerk, present, absent, copies } = f; n.form = { parent, unit, no, title: t, date, from, to, place, chair, clerk, present, absent, copies }; n.form.date = Core.validISODate(date) ? date : ''; settings.minutesForm = { parent, unit, chair, clerk, copies, place: keepForm().place || '' }; saveAllData(); };
        u.acts(box, u.btn('📄 Xuất Word', () => { remember(); deliver(docx(f), `Bien-ban-${fold(f.title).split(' ').slice(0, 8).join('-') || 'hop'}-${f.date || todayISO}.docx`); }, 'p'), u.btn('Chép chữ', async () => { remember(); try { await navigator.clipboard.writeText(plain(f)); showToast('Đã chép biên bản.', 'success'); } catch (e) { showToast('Chưa chép được, Sếp thử lại giúp em.', 'error'); } }), u.btn('📨 Gửi kết quả họp', () => { remember(); send(id); }));
    }
    /** Tin cho cả nhóm, và tin riêng cho từng người được giao */
    function send(id, who) {
        const n = notes.find(x => x.id === id); if (!n) return; const f = { ...formFor(n) }, card = x => contacts.find(c => fold(c.name) === fold(x)) || {}, S = root.ThuKySched, to = x => { const c = card(x); S.letter(`Gửi ${x}`, recap(f, { who: x, you: c.callAs || x, me: c.callMe || 'mình' }), c.phone); }, l = [...new Set(f.jobs.filter(j => !j.done && j.who).map(j => j.who))];
        if (who && l.some(x => fold(x) === fold(who))) return to(who); const u = U(), box = u.sheet('Gửi kết quả họp'); box.insertAdjacentHTML('beforeend', '<p>Em soạn sẵn, Sếp xem lại rồi tự gửi.</p>');
        u.row(box, 'Cả nhóm', [`${f.decisions.length} điều đã chốt`, `${f.jobs.length} việc`].join(', '), u.btn('Soạn tin', () => S.letter('Gửi cả nhóm', recap(f)), 'p')); l.forEach(x => u.row(box, x, `${f.jobs.filter(j => !j.done && j.who === x).length} việc`, u.btn('Soạn tin', () => to(x)))); if (!l.length) u.row(box, 'Cuộc họp này chưa giao việc cho ai');
    }
    const after = id => [{ label: '📄 Xuất Word', run: () => leave(() => formal(id)) }, { label: '📨 Gửi kết quả họp', run: () => leave(() => send(id)) }];

    // ---------- Trả lời câu hỏi về cuộc họp ----------
    const byDate = (a, b) => metOn(b).localeCompare(metOn(a)) || (b.jot ? 0 : 1) - (a.jot ? 0 : 1), KEYLESS = new Set('bien ban hop cuoc buoi word docx dung mau the thuc chuan chinh thuc xuat lam tao lap in soan viet chuyen tai cho dua ra theo ky ten file gui tin ket qua luan noi dung moi nguoi nhom ca xem mo doc lai giup anh toi sep minh hom qua nay kia truoc tuan thang gan nhat moi vua roi xong lan thu hai ba tu nam sau bay chu nhat ngay ai duoc giao phai lam gi chua con no viec nhung nao da den voi cung ve noi ban tom tat luoc nhac diem trao doi viec chuyen gio thu moi chuong trinh ay sinh cac quyet chot tong thong dinh liet ke nhanh ngan gon y chinh het tat duoc bao nhieu hien phan thanh cai con nhe nha em voi vay day the do khi luc thi ma la bi tung moi dang se can nen muon rat qua xin sang chieu trong o tai va co cua'.split(' '));
    /** Chữ có nghĩa trong tên cuộc họp. "Lan" là tên người thì giữ, "lần" thì bỏ */
    const tokens = t => { const own = new Set(names().map(n => nfc(n).toLowerCase().split(' ').at(-1))); return nfc(t).toLowerCase().split(/[^\p{L}\p{N}]+/u).map(w => [w, fold(w)]).filter(([w, x]) => x.length > 1 && !/^\d+$/.test(x) && (own.has(w) || !KEYLESS.has(x))).map(([, x]) => x).concat(/(?<!\p{L})giao ban(?!\p{L})/u.test(nfc(t).toLowerCase()) ? ['giao ban'] : []); };   // từng chữ "giao", "ban" quá chung, cả cụm mới là tên cuộc họp
    /** Câu nhắc một tên không có trong sổ họp, lịch hay danh bạ: "họp Fed tuần này". Chuyện bên ngoài, để AI trả lời */
    const outside = (q, skip = '') => { const known = new Set(fold([...names(), skip].join(' ')).split(' ')), ks = tokens(q).filter(k => !known.has(k)), in_ = [...notes.filter(isMinutes).map(n => `${n.title} ${n.meeting?.title || ''}`), ...recs.map(r => r.title), ...events.map(e => e.title)].map(t => ` ${fold(t)} `); return ks.length > 0 && !ks.some(k => in_.some(t => t.includes(` ${k} `))); };
    /** Các biên bản khớp thời gian và tên cuộc họp */
    function which(a, l = notes.filter(n => isMinutes(n) && metOn(n) && metOn(n) <= todayISO).sort(byDate)) {
        const w = a.when; if (w?.from) l = l.filter(n => metOn(n) >= w.from && metOn(n) <= w.to); const people = new Set(fold(a.who || '').split(' ')), ks = tokens(a.q || '').filter(x => !people.has(x));
        if (ks.length) { const s = l.map(n => ({ n, s: ks.filter(k => ` ${fold(`${n.title} ${n.meeting?.title || ''}`)} `.includes(` ${k} `)).length })), top = Math.max(0, ...s.map(x => x.s)); if (top) l = s.filter(x => x.s === top).map(x => x.n); else if (!w) return []; }
        return w?.last || !w ? l.slice(0, 1) : l;
    }
    function choose(a, run) {
        if (outside(a.q || '', a.who)) return null; const l = which(a).slice(0, 5); if (!l.length) return a.when ? { reply: `Dạ, em chưa có biên bản nào ${a.when.last ? 'cả' : a.when.name} ạ.` } : null; if (l.length === 1) return run(l[0]);
        return { reply: `Có ${l.length} cuộc họp ${a.when?.name || ''}: Sếp chọn cuộc nào ạ?\n${l.map((n, i) => `${i + 1}. ${title(n)}, ${dm(metOn(n))}`).join('\n')}`, ask: { voice: true, say: '', options: l.map((n, i) => ({ label: `${i + 1}. ${title(n)}, ${dm(metOn(n))}`, run: () => { const r = run(n); if (r && !r.opened) appendChatMessage('ai', r.reply, [], true, null, { local: true, ...r }); } })) } };
    }
    function jobs(a, n) {
        const p = O().progress(n, tasks, delegations, todayISO), l = (a.open ? p.left : p.items).filter(x => !a.who || x.k === 'D' && fold(x.r.assignee) === fold(a.who)), head = `${up(title(n))}, ngày ${dm(metOn(n))}`; if (!p.total) { const w = split(n.content).work; return { reply: n.isConfidential || !w.length ? `${head}: em chưa thấy việc nào gắn với cuộc họp này ạ.` : `${head} có ghi:\n${w.map(x => '- ' + x).join('\n')}`, priv: true }; }
        if (!l.length) return { reply: a.who ? `${head}: em không thấy việc nào giao cho ${a.who} ạ.` : `${head}: ${p.total} việc đều đã xong ạ.` }; const nm = r => r.isConfidential ? 'một việc Mật' : r.title;
        return { reply: `${head}: ${a.open ? `còn ${l.length}/${p.total} việc chưa xong` : `giao ${p.total} việc, xong ${p.done}`}:\n${l.map(x => `- ${x.k === 'D' ? x.r.assignee : 'Sếp'}: ${nm(x.r)}${x.r.dueDate ? `, hạn ${dm(x.r.dueDate)}` : ''}${x.r.status === 'done' ? ' (xong)' : p.late.includes(x) ? ' (trễ)' : ''}`).join('\n')}`, tools: after(n.id).slice(1) };
    }
    /** "tóm tắt cuộc họp vừa rồi", "lần trước họp với Minh nói gì" */
    function sum(a, n) {
        if (n.isConfidential) return leave(() => O().minutesSheet(n.id)); const p = split(n.content), g = O().progress(n, tasks, delegations, todayISO), part = (h, l, k) => l.length ? `\n${h}:\n${l.slice(0, k).map(x => '- ' + short(x, 160)).join('\n')}${l.length > k ? `\n- và ${l.length - k} ý nữa` : ''}` : '';
        return { reply: `${up(title(n))}, ngày ${dm(metOn(n))}.${part('Đã chốt', p.decisions, 5)}${part('Nội dung chính', p.points, 5)}${part('Còn để ngỏ', p.open, 3)}${g.total ? `\nViệc sau họp: xong ${g.done}/${g.total}${g.late.length ? `, trễ ${g.late.length}` : ''}.` : ''}`, priv: true, tools: [{ label: 'Mở biên bản', run: () => leave(() => O().minutesSheet(n.id)) }, after(n.id)[0]] };
    }
    function digest(a) {
        if (outside(a.q)) return null; const l = which({ when: a, q: a.q }).filter(n => !n.jot).reverse(); if (!l.length) return { reply: `Dạ, ${a.name} em chưa có biên bản nào ạ.` };
        const one_ = n => { const p = O().progress(n, tasks, delegations, todayISO), c = n.isConfidential ? ['biên bản đánh dấu Mật'] : split(n.content).decisions.slice(0, 3); return `${title(n)}, ${dm(metOn(n))}:\n${(c.length ? c : ['chưa có phần kết luận']).map(x => '- ' + short(x, 140)).join('\n')}${p.total ? `\n- Việc: xong ${p.done}/${p.total}${p.late.length ? `, trễ ${p.late.length}` : ''}` : ''}`; };
        return { reply: `${up(a.name)} có ${l.length} cuộc họp có biên bản.\n\n${l.slice(0, 8).map(one_).join('\n\n')}`, priv: true };
    }
    let recs = [];   // chữ chép của các bản ghi âm, nạp sẵn để trả lời ngay
    async function refresh() { try { recs = (await root.ThuKyMeet.texts()).slice(0, 40).map(r => ({ id: r.id, title: r.title, date: r.date, turns: r.turns, names: r.doc?.names || {} })); } catch (e) { recs = []; } }
    function said(a) {
        const inTime = d => !a.when?.from || d >= a.when.from && d <= a.when.to, bank = recs.filter(r => inTime(r.date)).sort((x, y) => y.date.localeCompare(x.date)), hits = searchTurns(a.when?.last ? bank.slice(0, 1) : bank, { who: a.who, topic: a.topic }), cut = x => short(x, 220), about = a.topic ? ` về ${a.topic}` : '';
        if (hits.length) {
            const by = new Map(); hits.forEach(h => by.set(h.rec, [...(by.get(h.rec) || []), h]));
            return { reply: [...by].map(([r, l]) => `Trong "${r.title}" ngày ${dm(r.date)}${a.who ? `, ${a.who} nói${about}` : ''}:\n${l.map(h => `- [${root.ThuKyMeet.clock(h.turn.t)}] ${a.who ? '' : (h.who || 'Người ' + String.fromCharCode(65 + h.turn.s)) + ': '}“${cut(h.turn.x)}”`).join('\n')}`).join('\n\n'), priv: true, tools: hits.slice(0, 3).map(h => ({ label: `▶ Nghe ${root.ThuKyMeet.clock(h.turn.t)}`, run: () => leave(() => root.ThuKyMeet.openRec(h.rec.id, null, h.turn.t)) })) };
        }
        const ws = topicWords(a.topic), lines = notes.filter(n => isMinutes(n) && !n.isConfidential && metOn(n) && inTime(metOn(n))).sort(byDate).flatMap(n => nfc(n.content).split('\n').map(bare).filter(x => { const f = ` ${fold(x)} `; return x.length > 8 && (ws.length || a.who) && ws.every(w => f.includes(` ${w} `)) && (!a.who || f.includes(` ${fold(a.who)} `)); }).slice(0, 3).map(x => ({ n, x }))).slice(0, 6);
        if (lines.length) return { reply: `Biên bản có ghi${about}:\n${lines.map(l => `- ${title(l.n)}, ${dm(metOn(l.n))}: ${cut(l.x)}`).join('\n')}`, priv: true };
        if (outside(a.q, `${a.who} ${a.topic}`)) return null; if (!recs.length && !notes.some(isMinutes)) return { reply: 'Dạ, em chưa có biên bản hay bản ghi âm cuộc họp nào để tra ạ.' };
        return { reply: `Dạ, trong ${a.when ? `các cuộc họp ${a.when.name}` : 'các biên bản và bản ghi âm trên máy'} em không thấy chỗ nào ${a.who ? a.who + ' ' : ''}nói${about} ạ.` };
    }
    const run_ = a => a && ({ jot: () => jot(a), desk: () => leave(() => desk()), word: () => choose(a, n => leave(() => formal(n.id))), send: () => choose(a, n => leave(() => send(n.id, a.who))), open: () => choose(a, n => leave(() => O().minutesSheet(n.id))), jobs: () => choose(a, n => jobs(a, n)), sum: () => choose(a, n => sum(a, n)), agenda: () => agendaNow(a), invite: () => invite(a), digest: () => digest(a), said: () => said(a) })[a.do]();
    const ask = t => understand(t, { today: todayISO, people: [...new Set([...names(), ...recs.flatMap(r => Object.values(r.names))])] });
    async function init() { await refresh(); }
    root.ThuKyMinutes = { ...calc, handleLocal: (f, text) => run_(ask(text)), knows: t => !!ask(t), desk, formal, send, after, local, absorb, context, jotText, current, init, refresh };
})(typeof window !== 'undefined' ? window : globalThis);
