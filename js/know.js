/*!
 * Orion — Kho tri thức trên máy (v8.4). Hỏi trong phạm vi kho thì lấy nguyên văn đoạn đó ra, có nguồn, không cần mạng, không gọi AI.
 *  - Nạp: dán chữ, file Word (.docx), PDF có chữ, .txt; "nhớ giúp anh…". Đọc file ngay trên máy, không gửi đi đâu.
 *  - Tìm theo chữ, cộng với bảng cách nói khác (v8.5). Vẫn không thấy thì AI chỉ gợi ý chữ hay dùng trong văn bản, máy tự tìm lại; AI không thấy tài liệu. Chắc thì trả lời luôn; lưng chừng thì đưa đoạn gần nhất kèm nút Hỏi AI; không khớp thì để AI lo.
 *  - Nội dung trong kho không gửi cho AI, trừ tài liệu Sếp tự bật "Cho AI đọc" (js/doctalk.js). Đoạn đã hiện trong khung chat cũng được đánh dấu để các câu sau không kèm theo.
 */
(function (root) {
    'use strict';
    const node = typeof module !== 'undefined' && module.exports, Core = node ? require('./core.js') : root.ThuKyCore;
    const nfc = t => String(t ?? '').normalize('NFC'), low = t => nfc(t).toLowerCase().replace(/%/g, ' phần trăm ');
    const flat = t => ' ' + Core.fold(low(t)).replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
    const rx = (s, f = 'iu') => new RegExp(s, f), B = '(?<![\\p{L}\\p{N}])', E = '(?![\\p{L}\\p{N}])';

    // ---------- Cắt tài liệu thành đoạn ----------
    const SIZE = 700, MAX = 1100;
    const HEAD = /^(?:(?:chương|mục|phần|phụ lục)\s+(?:[ivxlc]+|\d+)|điều\s+\d+[a-zđ]?|[ivx]+\s*[.)]|\d+(?:\.\d+){0,3}\s*[.)]?\s+\p{Lu})/iu;
    const isHead = l => l.length < 160 && (/^#{1,4}\s/.test(l) || /^(?:chương|mục|phần|phụ lục|điều)\s+[\divxlc]+/iu.test(l) || l.length < 90 && HEAD.test(l) && !/[.;,:]$/.test(l) || l.length < 90 && l === l.toUpperCase() && /\p{Lu}{2}/u.test(l));
    /** pages: [chữ của từng trang] hoặc một chuỗi. Trả [{ t: chữ, h: đề mục, p: trang }] */
    function chunk(pages) {
        const many = Array.isArray(pages), out = []; let cur = null, h = '';
        const flush = () => { if (cur && cur.t.trim()) out.push({ t: cur.t.trim(), ...(cur.h ? { h: cur.h } : {}), ...(cur.p ? { p: cur.p } : {}) }); cur = null; };
        (many ? pages : [pages]).forEach((txt, i) => nfc(txt).replace(/\r/g, '').split('\n').forEach(raw => {
            const l = raw.replace(/[ \t\u00a0]+/g, ' ').trim(); if (!l) return;
            if (isHead(l)) { if (cur && cur.t !== cur.h) flush(); h = l.replace(/^#+\s*/, '').slice(0, 160); if (cur) cur.t += '\n' + h; else cur = { t: h, h, p: many ? i + 1 : 0 }; cur.h = h; return; }
            for (const s of l.length > MAX ? l.match(/[^.;!?]{1,900}(?:[.;!?]+(?=\s|$)|$)|.{1,900}/gu) : [l]) {
                if (cur && cur.t.length + s.length > (cur.t.length > SIZE ? SIZE : MAX)) flush();
                cur = cur || { t: '', h, p: many ? i + 1 : 0 }; cur.t += (cur.t ? (s === l ? '\n' : ' ') : '') + s.trim();
            }
        }));
        flush(); return out;
    }

    // ---------- Tìm ----------
    // Chữ chỉ để hỏi hoặc nối câu: không tính khi so khớp
    const STOP = new Set(('là thì mà và của cho với các những một này đó kia thế nào gì ở được bị làm sao khi như về trong ra vào em anh tôi sếp mình ạ nhé nhỉ vậy à ơi đi có không phải cần muốn hay hoặc bao nhiêu mấy ai đâu vì tại theo từ đến để cũng đã đang sẽ rồi còn nữa chỉ trên dưới bằng do nên nếu người ta hãy giúp hỏi biết xem thử tra tìm kho nói điều cái việc sự lại cách hơn nhất rất quá lúc đây đấy nó họ chúng loại nhiều ít bởi giữa sau trước cùng').split(' '));
    // Câu gõ không dấu: bỏ những chữ trùng với chữ có nghĩa (vậy/vay, nó/nợ, thế/thẻ, lại/lãi…)
    const STOP0 = new Set([...STOP].map(x => Core.fold(x)).filter(x => !/^(?:vay|no|tra|lai|the|bao|hoi|can|ban|tim|loai|nhat|gi[au]|mot)$/.test(x)));
    function terms(q) {
        const w = low(q).split(/[^\p{L}\p{N}]+/u).filter(Boolean), f = w.map(x => Core.fold(x)), bare = w.every((x, i) => x === f[i]), keep = w.map(x => !(bare ? STOP0 : STOP).has(x)), uni = new Map(), bi = new Set();
        w.forEach((x, i) => { if (keep[i]) { if (!uni.has(f[i])) uni.set(f[i], x); if (i && keep[i - 1]) bi.add(f[i - 1] + ' ' + f[i]); } });
        return { uni, bi, marked: w.some((x, i) => x !== f[i]) };
    }
    const count = (s, w) => { let n = 0, i = -1; const k = ' ' + w + ' '; while ((i = s.indexOf(k, i + 1)) >= 0) n++; return n; };
    /** items: [{ t, f, ... }] với f = flat(đề mục + chữ). Trả tối đa n đoạn tốt nhất, kèm cov (0 đến 1): phần câu hỏi có mặt trong đoạn */
    function search(items, q, n = 5) {
        const T = terms(q); if (!T.uni.size || !items.length) return [];
        const us = [...T.uni.keys()], bs = [...T.bi], N = Math.max(items.length, 60), df = new Map(), avg = items.reduce((a, x) => a + x.f.length, 0) / items.length;
        const hit = items.map(x => { const u = us.map(w => count(x.f, w)); if (!u.some(Boolean)) return null; const b = bs.map(w => count(x.f, w)); us.forEach((w, i) => u[i] && df.set(w, (df.get(w) || 0) + 1)); bs.forEach((w, i) => b[i] && df.set(w, (df.get(w) || 0) + 1)); return { x, u, b }; }).filter(Boolean);
        const idf = w => Math.log(1 + (N - Math.min(df.get(w) || 0, N) + .5) / ((df.get(w) || 0) + .5)), iu = us.map(idf), ib = bs.map(idf), sum = iu.reduce((a, b) => a + b, 0), sumB = ib.reduce((a, b) => a + b, 0);
        for (const h of hit) {
            const len = 1.2 * (.3 + .7 * h.x.f.length / avg), tf = c => c * 2.2 / (c + len);
            h.s = h.u.reduce((a, c, i) => a + iu[i] * tf(c), 0) + h.b.reduce((a, c, i) => a + ib[i] * tf(c), 0);
        }
        hit.sort((a, b) => b.s - a.s);
        const top = hit.slice(0, Math.max(n, 12)).map(h => {
            // Bỏ dấu thì "bảo đảm" giống "báo đám": chữ khớp sai dấu chỉ tính một phần
            const l = T.marked ? ` ${low((h.x.h || '') + ' ' + h.x.t).replace(/[^\p{L}\p{N}]+/gu, ' ')} ` : '', w = us.map((u, i) => !h.u[i] ? 0 : !T.marked || l.includes(` ${T.uni.get(u)} `) ? 1 : .25);
            const cov = w.reduce((a, x, i) => a + x * iu[i], 0) / sum, pair = sumB ? h.b.reduce((a, c, i) => a + (c ? ib[i] : 0), 0) / sumB : cov;
            const hd = flat(h.x.h || '');
            return { ...h.x, cov, pair, n: us.length, head: us.every(u => hd.includes(` ${u} `)), s: h.s * (.4 + .6 * cov) };
        });
        return top.sort((a, b) => b.s - a.s).slice(0, n);
    }

    // ---------- Nói khác chữ mà cùng ý ----------
    // Chữ của văn bản đứng trước (tối đa hai cách, ngăn bằng /), các cách nói thường ngày đứng sau
    const SAME = `ký quỹ/tiền ký quỹ|đặt cọc|tiền cọc|để lại (?:bao nhiêu )?tiền|giữ lại (?:bao nhiêu )?tiền|bỏ ra (?:bao nhiêu )?tiền
tài sản bảo đảm/tài sản thế chấp|tài sản đảm bảo|tsbđ|tsđb|đồ thế chấp|vật thế chấp|thế chấp (?:cái )?gì|cầm cố (?:cái )?gì
không có tài sản bảo đảm/tín chấp|không (?:cần )?thế chấp|vay tín chấp
thời hạn/kỳ hạn|(?:trong|được) bao lâu|bao lâu|mấy ngày|mấy tháng|mấy năm|bao nhiêu ngày|bao nhiêu tháng|đến khi nào|đến bao giờ
hiệu lực/ngày có hiệu lực|áp dụng từ (?:khi nào|ngày nào|bao giờ)|bắt đầu áp dụng
phí/biểu phí|tốn bao nhiêu(?: tiền)?|mất bao nhiêu(?: tiền)?|tốn tiền|mất tiền|tiền công|cước
miễn phí/miễn giảm phí|không mất (?:tiền|phí)|không tốn (?:tiền|phí)|khỏi trả phí
lãi suất/mức lãi suất|tiền lãi|lãi (?:bao nhiêu|mấy|thế nào|ra sao)|phần trăm lãi
hồ sơ/danh mục hồ sơ|giấy tờ|cần (?:nộp|mang|chuẩn bị)(?: (?:những )?(?:giấy tờ )?gì)?|chứng từ gì
điều kiện/tiêu chuẩn|ai được|ai thì được|những ai|đối tượng nào|cần đáp ứng gì|yêu cầu gì
trình tự/quy trình|các bước|làm (?:như )?thế nào|làm sao|cách làm|thủ tục|làm kiểu gì
thẩm quyền/thẩm quyền phê duyệt|ai duyệt|ai ký|ai quyết(?: định)?|ai có quyền|cấp nào duyệt|trình ai
hạn mức/mức tối đa|tối đa bao nhiêu|được bao nhiêu tiền|nhiều nhất (?:là )?bao nhiêu|trần bao nhiêu
tối thiểu/mức tối thiểu|ít nhất|thấp nhất
tối đa/mức tối đa|nhiều nhất|cao nhất|lâu nhất|không quá
trả nợ trước hạn/tất toán trước hạn|trả (?:nợ )?sớm|tất toán sớm|trả hết sớm
quá hạn/chậm trả|trễ hạn|trả (?:nợ )?chậm|trả (?:nợ )?muộn|trả trễ|không trả đúng hạn
cơ cấu lại thời hạn trả nợ/gia hạn nợ|giãn nợ|hoãn trả nợ|khất nợ
giải ngân/rút vốn|nhận tiền vay|tiền (?:vay )?về tài khoản|lấy tiền vay
trả thay/thực hiện nghĩa vụ bảo lãnh|trả hộ|trả giùm|đứng ra trả
chấm dứt/thanh lý hợp đồng|kết thúc hợp đồng|hủy hợp đồng|cắt hợp đồng
xử lý vi phạm/chế tài|bị phạt|phạt (?:bao nhiêu|thế nào|ra sao|gì)|sai thì sao|vi phạm thì sao
phạm vi điều chỉnh/đối tượng áp dụng|áp dụng cho ai|dùng cho ai
trách nhiệm/nghĩa vụ|phải làm (?:những )?gì|việc của ai|ai lo
bảo mật thông tin/giữ bí mật|lộ thông tin|tiết lộ
nghỉ phép/ngày nghỉ hằng năm|xin nghỉ|nghỉ mấy ngày
thử việc/thời gian thử việc|làm thử
lương/tiền lương|thu nhập|được trả bao nhiêu
công tác phí/phụ cấp công tác|tiền đi công tác|đi công tác được (?:trả )?bao nhiêu
khách hàng cá nhân/cá nhân|khcn|người dân
khách hàng doanh nghiệp/doanh nghiệp|khdn|công ty|pháp nhân
tổ chức tín dụng/ngân hàng|tctd|nhà băng
giấy chứng nhận quyền sử dụng đất/quyền sử dụng đất|sổ đỏ|sổ hồng
căn cước công dân/giấy tờ tùy thân|cccd|cmnd|chứng minh thư|chứng minh nhân dân
chuyển tiền/chuyển khoản|gửi tiền cho|bắn tiền|ck
khóa thẻ/ngừng sử dụng thẻ|mất thẻ|rơi thẻ|bị nuốt thẻ
khôi phục/chuyển dữ liệu|đổi (?:điện thoại|máy)(?: mới)?
hoàn tác/lấy lại|lỡ tay|bấm nhầm|xóa nhầm`.split('\n').map(l => { const [a, ...b] = l.split('|'), to = a.split('/'); const src = [...to, ...b]; return { to, r: rx(`${B}(?:${src.slice().sort((x, y) => y.length - x.length).join('|')})${E}`), f: rx(`${B}(?:${src.map(x => Core.fold(x)).sort((x, y) => y.length - x.length).join('|')})${E}`) }; });
    /** Các cách nói khác của một câu, gần văn bản hơn. Câu gõ không dấu thì so bản không dấu */
    function variants(q) {
        const t = low(q).replace(/\d+(?:[.,]\d+)* ?(?:tỷ|tỉ|triệu|nghìn|ngàn|đồng|ty|trieu|nghin|ngan|dong)(?!\p{L})/gu, ' ').trim(), bare = Core.fold(t) === t, out = [], hit = [];
        for (const g of SAME) { const m = t.match(bare ? g.f : g.r); if (m) hit.push([new RegExp((bare ? g.f : g.r).source, 'giu'), g.to.map(x => bare ? Core.fold(x) : x).filter(x => x !== m[0])]); }
        const pickTo = ([, to], i) => to[Math.min(i, to.length - 1)], add = (l, i) => { let s = t; const need = []; for (const h of l) { const x = pickTo(h, i); if (x) { let k = 0; s = s.replace(h[0], () => k++ ? ' ' : ` ${x} `); need.push(flat(x)); } } s = s.replace(/\s+/g, ' ').trim(); if (s !== t && !out.some(o => o.q === s)) out.push({ q: s, need }); };
        if (hit.length > 1) for (const i of [0, 1]) add(hit, i);
        for (const h of hit.slice(0, 3)) for (const i of [0, 1]) add([h], i);
        return out.slice(0, 7);
    }
    const RANK = { sure: 2, near: 1, '': 0 };
    /** Tìm bằng câu gốc, chưa chắc thì thử thêm các cách nói khác. extra: cụm đã học từ lần trước */
    function find(items, q, n = 5, extra = []) {
        const first = search(items, q, n); if (level(first[0]) === 'sure') return first;
        const best = new Map(), put = (l, k) => l.forEach(r => { const x = { ...r, s: r.s * k, w: RANK[level(r)] }, o = best.get(r.i ?? r.t); if (!o || x.w > o.w || x.w === o.w && x.s > o.s) best.set(r.i ?? r.t, x); });
        put(first, 1); extra.forEach(v => put(search(items, v, n), .95)); variants(q).forEach(v => put(search(items, v.q, n).filter(r => v.need.some(x => r.f.includes(x))), .85));   // đoạn phải có đúng chữ vừa thay vào
        return [...best.values()].sort((a, b) => b.w - a.w || b.s - a.s).slice(0, n);
    }
    /** AI gợi ý các cụm chữ văn bản hay dùng; máy tự tìm từng cụm. Đoạn được nhiều cụm trỏ tới, cụm đứng trước nặng hơn, thì đứng đầu */
    function byPhrases(items, list) {
        const by = new Map(); (Array.isArray(list) ? list : []).map(x => nfc(x).trim()).filter(x => x.length > 3 && x.length < 90).slice(0, 5).forEach((p, i) => search(items, p, 4).forEach((r, k) => {
            const w = level(r) === 'sure' ? 1 : r.n === 2 && r.cov === 1 && r.pair === 1 ? .7 : level(r) ? .5 : 0; if (!w) return;
            const o = by.get(r.i) || { r, v: 0, p }; o.v += w * (1 - i * .1) * (1 - k * .15); by.set(r.i, o);
        }));
        return [...by.values()].sort((a, b) => b.v - a.v).map(o => ({ ...o.r, v: o.v, p: o.r.p, mean: o.p }));
    }

    // ---------- Câu nào thì tra kho ----------
    const LIVE = rx(`${B}(?:hôm nay|bây giờ|hiện nay|hiện tại|lúc này|mới nhất|thời tiết|nhiệt độ|tỷ giá|tỉ giá|giá vàng|giá cổ phiếu|vn-?index|tin tức|kết quả bóng đá)${E}`);
    const MAKE = rx(`^(?:(?:em|orion|thư ký)(?: ơi)?,? )?(?:hãy |giúp (?:anh|tôi|mình|sếp) |nhờ em )?(?:soạn|viết|dịch|tóm tắt|phân tích|so sánh|lập|làm|tạo|vẽ|gợi ý|tư vấn|đề xuất|kể|đặt|giao|thêm|nhắc|dời|hủy|xóa|gửi|gọi|nhắn)${E}`);
    const ASKS = rx(`\\?|${B}(?:gì|nào|bao nhiêu|bao lâu|bao giờ|mấy|đâu|ai|sao|không|chưa|cách|điều kiện|quy định|quy trình|thủ tục|hồ sơ|định nghĩa|khái niệm|mức|thời hạn|công thức|điều \\d+)${E}`);
    const MINE = rx(`${B}(?:ngày mai|ngày mốt|tuần (?:này|sau|tới)|cuối tuần|lịch (?:của|họp|hẹn)|việc của (?:anh|tôi|mình|sếp)|(?:anh|tôi|mình|sếp) (?:có (?:lịch|hẹn|việc|họp)|đã (?:giao|hứa)))${E}`);   // hỏi lịch, việc của Sếp chứ không hỏi tài liệu
    const asksLibrary = t => { t = nfc(t).trim(); return t.length <= 300 && !LIVE.test(t) && !MINE.test(t) && !MAKE.test(t); };
    /** Ngưỡng đo trên 1.190 câu hỏi tiếng Việt của bộ XQuAD: "chắc" thì đúng 98%, nhận nhầm 1,5% câu ngoài kho */
    function level(r) {
        if (!r || r.n < 2) return '';
        if (r.n === 2) return r.cov === 1 && r.pair === 1 ? terms(r.h || '').uni.size && r.head ? 'sure' : 'near' : '';   // "lãi suất là gì": hai chữ thì chỉ chắc khi đó là đề mục
        return r.cov >= .65 && r.pair >= .4 ? 'sure' : r.cov >= .5 && r.pair >= .25 ? 'near' : '';
    }
    /** "Điều 12 nói gì": tìm thẳng theo số điều. Nhiều tài liệu có cùng số thì xếp theo phần còn lại của câu */
    function article(items, q) {
        const m = low(q).match(rx(`${B}điều (\\d+[a-zđ]?)${E}`)); if (!m) return null;
        const at = items.filter(x => rx(`^điều ${m[1]}${E}`).test(x.h || '')); if (!at.length) return null;
        const rest = nfc(q).replace(rx(`điều ${m[1]}`), ' '), order = [...new Set([...search(at, rest, at.length).map(x => x.i), ...at.map(x => x.i)])], by = new Map(at.map(x => [x.i, x]));
        return order.map(i => ({ ...by.get(i), cov: 1, pair: 1, n: 3 }));
    }

    const NOTKHO = '(?! *(?:bạc|hàng|bãi|vận|lạnh|thóc|xưởng|báu|quỹ|của khách)(?![\\p{L}]))', HI = '^(?:(?:em|orion|thư ký)(?: ơi)?,? )?', FOR = '(?: (?:giúp|cho|hộ|giùm)(?: (?:anh|tôi|mình|sếp))?)?';
    const R_OPEN = rx(`${HI}(?:mở |xem |vào )?kho (?:tri thức|tài liệu|kiến thức)(?: (?:đi|em|cho anh|giúp anh|nhé|ra))*[.!]?$`);
    const R_LAST = rx(`${HI}(?:lưu|cất|thêm|cho) (?:cả )?(?:câu |đoạn |phần )?(?:trả lời |thông tin )?(?:này|đó|vừa rồi|trên)(?: vừa rồi)? vào kho(?: tri thức| tài liệu)?(?: (?:đi|em|nhé|giúp anh|cho anh))*[.!]?$`);
    const R_SAVE = rx(`${HI}(?:lưu|thêm|nạp|cất)(?: tài liệu)? vào kho${NOTKHO}(?: tri thức| tài liệu)?[:,]?\\s*([\\s\\S]*)$`);
    const R_FIND = [rx(`${HI}(?:tra|tìm|hỏi|lục|xem|kiểm tra)${FOR} trong kho${NOTKHO}(?: tri thức| tài liệu)?${FOR}(?: xem)?(?: có)?(?: gì)?(?: (?:nói )?về)?[:,]? (.+)$`), rx(`${HI}(?:tra|hỏi) kho${NOTKHO}(?: tri thức| tài liệu)?${FOR}(?: xem)?(?: về)?[:,]? (.+)$`), rx(`${HI}trong kho${NOTKHO}(?: tri thức| tài liệu)?(?: có)?(?: gì)?(?: (?:nói |quy định |ghi )(?:gì )?)?(?: ?về)?[:,]? (.+)$`)];
    /** Lệnh nói thẳng tới kho. Trả { do, text } hoặc null */
    function command(text) {
        const t = nfc(text).trim(); let m;
        if (R_OPEN.test(t)) return { do: 'open' };
        if (R_LAST.test(t)) return { do: 'last' };
        if ((m = t.match(R_SAVE))) return { do: 'save', text: m[1].trim() };
        for (const r of R_FIND) if ((m = t.match(r))) return { do: 'find', text: m[1].trim() };
        return null;
    }

    // "Nhớ giúp anh…": chỉ nhận điều cần nhớ. Việc phải làm hay có hẹn giờ thì để phần việc, lịch lo
    const WHEN = rx(`${B}(?:mốt|ngày mai|sáng mai|chiều mai|tối mai|trưa mai|hôm nay|(?:sáng|trưa|chiều|tối|đêm) nay|(?:tuần|tháng|năm) (?:sau|tới|này)|cuối (?:tuần|tháng)|thứ (?:hai|ba|tư|năm|sáu|bảy)|chủ nhật|\\d+ ?(?:giờ|h)\\d*|ngày \\d+|\\d+[/-]\\d+|(?:phút|tiếng) nữa|lát nữa)${E}`), MAI = /(?<![\p{L}\p{N}])mai(?![\p{L}\p{N}])/u;
    const DUTY = rx(`^(?:phải |cần |là phải |việc )?(?:gọi|mua|nộp|gửi|đặt|làm|mang|đem|trả|ký|in|kiểm tra|hỏi|nhắn|chuẩn bị|đón|đi|họp|liên hệ|xem|hoàn thành|chốt|giao|nhắc|lấy|đưa|viết|soạn|thanh toán|đóng|tắt|bật|uống|ghé|báo|rút|chuyển|gặp)${E}`);
    function fact(text, who = '') {
        const w = who ? '|' + nfc(who).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '', t = nfc(text).trim().replace(/\s+/g, ' ');
        const m = t.match(rx(`${HI}(?:hãy )?(?:nhớ (?:giúp|hộ|giùm|dùm|cho(?= (?:anh|tôi|mình|sếp)))|ghi nhớ(?: (?:giúp|hộ|giùm|dùm))?)(?: (?:cho )?(?:anh|tôi|mình${w}|sếp))?(?: (?:là|rằng))?[:,]? (.+)$`)); if (!m) return '';
        let x = m[1].trim(); if (x.length < 6 || /\?$/.test(x) || WHEN.test(x) || MAI.test(x) || DUTY.test(x) || rx(`^(?:câu|điều|cái|chuyện|việc|đoạn) (?:này|đó|vừa|trên)${E}`).test(x)) return '';
        if (who) x = x.replace(/^(?:anh|tôi|mình) (?=(?:thích|ghét|dị ứng|muốn|không|sinh|hay|thường|uống|ăn|ở|là|có|làm)(?!\p{L}))/iu, who + ' ');
        return x.charAt(0).toUpperCase() + x.slice(1);
    }

    // ---------- Đọc file ----------
    const oops = (msg, code) => Object.assign(new Error(msg), { say: msg, code });
    /** Phông cũ (.VnTime, VNI) hoặc phông PDF không kèm bảng chữ: chữ lấy ra không đọc được */
    function garbled(t) {
        const l = (t.match(/\p{L}/gu) || []).length, odd = (t.match(/[µ¸¶·¹¨»¾¼½Æ©ÇÊÈÉË®ÌÐÎÏÑÕÒÓÔÖ×Ø÷øö]/g) || []).length, good = (t.match(/[\u1EA0-\u1EF9ăđơưĂĐƠƯ]/g) || []).length, junk = (t.match(/[\uE000-\uF8FF\uFFFD\u0000-\u0008]/g) || []).length;
        return t.length > 40 && (junk > t.length * .05 || l < t.replace(/\s/g, '').length * .4 || odd > l * .03 && good < odd * .3);
    }
    /** Ngày ghi trên văn bản: "Hà Nội, ngày 15 tháng 3 năm 2026" */
    function dateOf(t) { const m = nfc(t).slice(0, 2500).match(/ngày\s+(\d{1,2})\s+tháng\s+(\d{1,2})\s+năm\s+(\d{4})/iu); if (!m) return ''; const [d, mo, y] = m.slice(1).map(Number); return d >= 1 && d <= 31 && mo >= 1 && mo <= 12 && y > 1900 && y < 2100 ? `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}` : ''; }
    /** Các mẩu chữ của một trang PDF → dòng { t, y, h } */
    function pdfLines(items) {
        const L = []; let c = null;
        for (const it of items) {
            const [, , , sy, x, y] = it.transform, h = Math.abs(sy) || it.height || 10;
            if (c && Math.abs(y - c.y) > Math.max(2, Math.min(h, c.h) * .5)) { L.push(c); c = null; }
            if (!c) c = { t: '', y, h, x1: x }; else if (it.str && !/\s$/.test(c.t) && !/^\s/.test(it.str) && x - c.x1 > h * .2) c.t += ' ';
            c.t += it.str; c.x1 = x + (it.width || 0); if (it.str.trim()) c.h = Math.max(c.h, h);
            if (it.hasEOL) { L.push(c); c = null; }
        }
        if (c) L.push(c); return L.map(l => ({ ...l, t: nfc(l.t).replace(/\s+/g, ' ').trim() })).filter(l => l.t);
    }
    /** Bỏ số trang và dòng lặp ở đầu, cuối trang; nối các dòng của cùng một câu */
    function pdfPages(pages) {
        const key = t => t.replace(/\d+/g, '#').toLowerCase(), seen = new Map(), edge = p => [...new Set([...p.slice(0, 2), ...p.slice(-2)])];
        pages.forEach(p => new Set(edge(p).map(l => key(l.t))).forEach(k => seen.set(k, (seen.get(k) || 0) + 1)));
        const size = new Map(); pages.flat().forEach(l => { const k = Math.round(l.h); size.set(k, (size.get(k) || 0) + l.t.length); });
        const body = [...size].sort((a, b) => b[1] - a[1])[0]?.[0] || 10, big = l => l.h >= body * 1.18 && l.t.length < 120 && /\p{L}{2}/u.test(l.t);   // chữ to hơn thân bài: đề mục
        const BULLET = /^(?:[-+•–▪*]\s|[a-zđ]\)|\(?\d+(?:\.\d+)*[.)]\s)/iu;
        return pages.map(p => {
            const e = new Set(edge(p)), l = p.filter(x => !/^[-–\s]*(?:trang\s*)?\d+(?:\s*\/\s*\d+)?[-–\s]*$/iu.test(x.t) && !(e.has(x) && pages.length > 2 && seen.get(key(x.t)) >= pages.length * .6)); let out = '';
            l.forEach((x, i) => {
                const a = l[i - 1], far = a && (a.y - x.y > Math.max(a.h, x.h) * 2 || x.y > a.y + 2), go = a && !far && (big(a) ? big(x) : !big(x)) && !BULLET.test(x.t) && !/[.;:!?]$/.test(a.t) && (/^\p{Ll}|^[\d(,"“]/u.test(x.t) || !isHead(a.t) && !isHead(x.t));
                out += (i ? go ? ' ' : '\n' : '') + (big(x) && !(go && big(a)) ? '## ' : '') + x.t;
            });
            return out;
        });
    }

    const calc = { chunk, terms, search, variants, find, byPhrases, flat, isHead, level, article, asksLibrary, command, fact, garbled, dateOf, pdfLines, pdfPages };
    if (node) { module.exports = calc; return; }

    /** Lấy một file trong gói .docx (là file zip) */
    async function unzip(buf, name) {
        const v = new DataView(buf), u8 = new Uint8Array(buf); let e = buf.byteLength - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) return null;
        for (let at = v.getUint32(e + 16, true), n = v.getUint16(e + 10, true); n-- > 0;) {
            const method = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), ln = v.getUint16(at + 28, true), skip = v.getUint16(at + 30, true) + v.getUint16(at + 32, true), off = v.getUint32(at + 42, true);
            if (new TextDecoder().decode(u8.subarray(at + 46, at + 46 + ln)) === name) {
                const from = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true), raw = u8.subarray(from, from + size); if (!method) return new TextDecoder().decode(raw);
                if (!root.DecompressionStream) throw oops('Máy này cần bản iOS hoặc trình duyệt mới hơn để đọc file Word. Sếp mở file, chép chữ rồi dán vào giúp em.');
                return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
            }
            at += 46 + ln + skip;
        }
        return null;
    }
    async function readDocx(buf) {
        const xml = await unzip(buf, 'word/document.xml'); if (!xml) throw oops('Em không mở được file này. File có thể đặt mật khẩu hoặc bị hỏng.');
        const d = new DOMParser().parseFromString(xml, 'application/xml'), W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main', out = [];
        const para = p => { let t = ''; for (const n of p.getElementsByTagNameNS(W, '*')) { if (n.localName === 't') t += n.textContent; else if (n.localName === 'tab') t += n.parentNode.localName === 'r' ? ' ' : ''; else if (n.localName === 'br' || n.localName === 'cr') t += '\n'; } const st = p.getElementsByTagNameNS(W, 'pStyle')[0]?.getAttributeNS(W, 'val') || ''; return /^(?:heading|title|u?\d$)/i.test(st) && t.trim() && t.length < 150 ? '## ' + t.trim() : t; };
        const walk = el => { for (const n of el.children) { if (n.localName === 'p') out.push(para(n)); else if (n.localName === 'tr') out.push([...n.children].filter(c => c.localName === 'tc').map(c => [...c.getElementsByTagNameNS(W, 'p')].map(p => para(p).replace(/^## /, '')).join(' ').trim()).filter(Boolean).join(' | ')); else if (/^(?:tbl|sdt|sdtContent|ins)$/.test(n.localName)) walk(n); } };
        const body = d.getElementsByTagNameNS(W, 'body')[0]; if (!body) throw oops('Em không đọc được nội dung file Word này.'); walk(body); return { pages: out.join('\n') };
    }
    let pdfjs = null;
    async function readPdf(buf, tell) {
        try { pdfjs = pdfjs || await import(new URL('js/vendor/pdf-4.10.38.min.js', document.baseURI).href); } catch (e) { throw oops('Em chưa tải được bộ đọc PDF. Lần đầu cần có mạng, Sếp thử lại giúp em.', 'net'); }
        pdfjs.GlobalWorkerOptions.workerSrc = new URL('js/vendor/pdf-4.10.38.worker.min.js', document.baseURI).href;
        const job = pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true, verbosity: 0 }); let pdf;
        try { pdf = await job.promise; } catch (e) { throw oops(e?.name === 'PasswordException' ? 'File PDF này đặt mật khẩu nên em không mở được.' : 'Em không mở được file PDF này. File có thể bị hỏng.'); }
        try {
            const lines = []; for (let i = 1; i <= Math.min(pdf.numPages, 2000); i++) { const pg = await pdf.getPage(i); lines.push(pdfLines((await pg.getTextContent()).items.filter(x => typeof x.str === 'string'))); pg.cleanup(); if (i % 5 === 0) tell?.(`Đang đọc trang ${i} trên ${pdf.numPages}…`); }
            const blank = lines.filter(l => l.reduce((a, x) => a + x.t.length, 0) < 15).length;
            if (blank > lines.length * .8) throw oops('PDF này là ảnh chụp, không có chữ để tra. Phần đọc ảnh em sẽ làm ở bước sau.', 'scan');
            return { pages: pdfPages(lines), blank };
        } finally { job.destroy(); }
    }
    async function readFile(file, tell) {
        const name = file.name || 'Tài liệu', ext = (name.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase(); if (file.size > 60 * 1048576) throw oops('File nặng quá 60 MB, Sếp tách nhỏ giúp em.');
        const buf = await file.arrayBuffer(), sig = String.fromCharCode(...new Uint8Array(buf.slice(0, 5)));
        const r = sig === '%PDF-' ? await readPdf(buf, tell) : ext === 'docx' ? await readDocx(buf) : /^(?:txt|md|csv)$/.test(ext) || !ext && /^text\//.test(file.type) ? { pages: new TextDecoder().decode(buf) }
            : null; if (!r) throw oops(ext === 'doc' ? 'File .doc đời cũ em chưa đọc được. Sếp mở bằng Word, lưu lại thành .docx giúp em.' : 'Em mới đọc được file Word (.docx), PDF và .txt.');
        const all = Array.isArray(r.pages) ? r.pages.join('\n') : r.pages; if (!all.trim()) throw oops('File này không có chữ nào.');
        if (garbled(all)) throw oops('File dùng phông chữ kiểu cũ nên chữ lấy ra bị sai. Sếp đổi sang phông Unicode (Times New Roman) rồi nạp lại giúp em.');
        return { title: nfc(name).replace(/\.[a-z0-9]+$/i, '').replace(/_+/g, ' ').trim() || 'Tài liệu', pages: r.pages, blank: r.blank || 0 };
    }

    // ---------- Kho trên máy ----------
    const LIMIT = 8e6, U = () => root.ThuKyPlanner.ui, who = () => settings.userTitle || 'Sếp', uidOf = () => 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    let docs = [], dbp = null, items = null;
    const db = () => dbp || (dbp = new Promise((ok, no) => { const r = indexedDB.open('thuky_know', 1); r.onupgradeneeded = () => r.result.createObjectStore('doc', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => { dbp = null; no(r.error); }; }));
    async function tx(mode, fn) { const d = await db(); return new Promise((ok, no) => { const t = d.transaction('doc', mode), q = fn(t.objectStore('doc')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); }); }
    const sizeOf = d => d.chunks.reduce((a, c) => a + c.t.length, 0), total = () => docs.reduce((a, d) => a + d.size, 0);
    const ready = d => { const head = flat(d.kind === 'nho' ? '' : d.title); d.chunks.forEach(c => { c.f = c.f || head + flat((c.h || '') + ' ' + c.t).trim() + ' '; }); d.size = sizeOf(d); return d; };
    const bare = ({ chunks, ...d }) => ({ ...d, chunks: chunks.map(({ f, ...c }) => c) });
    async function put(d) {
        ready(d); const old = docs.find(x => x.id === d.id); if (total() - (old?.size || 0) + d.size > LIMIT) throw oops('Kho đã đầy, khoảng 2.500 trang. Xóa bớt tài liệu cũ rồi nạp lại giúp em.');
        try { await tx('readwrite', s => s.put(d)); } catch (e) { throw oops('Máy hết chỗ trống nên em chưa lưu được vào kho.'); }
        docs = [d, ...docs.filter(x => x.id !== d.id)].sort((a, b) => b.at - a.at); items = null; badge(); return d;
    }
    async function drop(id) { const d = docs.find(x => x.id === id); await tx('readwrite', s => s.delete(id)); docs = docs.filter(x => x.id !== id); items = null; badge(); return d; }
    /** Thêm tài liệu. pages: chuỗi hoặc mảng chữ từng trang */
    function add({ title, pages, kind = 'text' }) { const chunks = chunk(pages); if (!chunks.length) return Promise.reject(oops('Chưa có chữ nào để lưu.')); return put({ id: uidOf(), title: nfc(title).trim().slice(0, 140) || 'Tài liệu', kind, at: Date.now(), date: kind === 'nho' ? '' : dateOf(Array.isArray(pages) ? pages.slice(0, 2).join('\n') : pages), chunks }); }

    const KIND = { nho: 'Điều đã dặn', ai: 'Orion trả lời, chưa kiểm chứng', text: 'Dán chữ', file: 'File' };
    let noteBox = { key: '', items: [] };
    /** wide: tra cả ghi chú và biên bản trong Sổ tay (trừ mục Mật) */
    function pool(wide) {
        if (!items) items = docs.flatMap(d => d.chunks.map((c, i) => ({ ...c, d, k: i, i: d.id + ':' + i })));
        const mem = memories.map(m => ({ t: m.text, f: flat(m.text), m, i: m.id })); if (!wide) return [...items, ...mem];
        const list = notes.filter(n => !n.isConfidential && n.content), key = list.map(n => n.id + n.updatedAt + String(n.content).length).join('|');
        if (key !== noteBox.key) noteBox = { key, items: list.flatMap(n => { const head = flat(n.title); return chunk(String(n.content).replace(/\*\*/g, '')).map((c, i) => ({ ...c, note: n.id, title: n.title, f: head + flat(c.t).trim() + ' ', i: n.id + ':' + i })); }) };
        return [...items, ...mem, ...noteBox.items];
    }
    const vn = iso => iso ? iso.split('-').reverse().join('/') : '', day = ms => vn(isoFromDate(new Date(ms)));
    const from = r => r.m ? 'Trí nhớ của Orion' : r.note ? `Sổ tay: ${r.title}` : r.d.kind === 'nho' ? `Điều đã dặn, ghi ngày ${day(r.d.at)}` : [r.d.title, r.p && `trang ${r.p}`, r.d.date ? `văn bản ngày ${vn(r.d.date)}` : `nạp ngày ${day(r.d.at)}`, r.d.kind === 'ai' && 'câu trả lời cũ của Orion, chưa kiểm chứng'].filter(Boolean).join(' · ');
    // Giữ nguyên số khoản "2." và dấu * của văn bản, không để khung chat hiểu thành định dạng
    const plain = t => t.split('\n').map(l => '\u2060' + l.replace(/\*/g, '∗').replace(/`/g, 'ˋ')).join('\n');
    const near = q => article(pool(false).filter(x => x.d), q);
    const lookup = (q, wide) => near(q) || find(pool(wide), q, 5, learned(q));
    // Cách hỏi đã hiểu đúng một lần thì nhớ trên máy: lần sau hỏi tương tự ra ngay, kể cả mất mạng
    const LS_WAY = 'thuky_know_y', ways = () => { try { const l = JSON.parse(localStorage.getItem(LS_WAY)); return Array.isArray(l) ? l : []; } catch (e) { return []; } }, saveWays = l => { try { localStorage.setItem(LS_WAY, JSON.stringify(l.slice(0, 200))); } catch (e) { /* bộ nhớ bị khóa */ } };
    const keyOf = q => [...terms(q).uni.keys()].sort(), alike = (a, b) => { const n = a.filter(x => b.includes(x)).length; return n && n / (a.length + b.length - n) >= .75; };
    const learned = q => { const k = keyOf(q); return ways().filter(w => alike(w.k, k)).map(w => w.p); };
    const learn = (q, p) => { const k = keyOf(q); if (k.length) saveWays([{ k, p }, ...ways().filter(w => !alike(w.k, k))]); }, unlearn = q => { const k = keyOf(q); saveWays(ways().filter(w => !alike(w.k, k))); };

    const T = () => root.ThuKyDocTalk;
    function show(list, sure, q, named, got) {
        const r = list[0], talk = root.ThuKyVoice?.active, short = talk && r.t.length > 420 ? r.t.slice(0, 420).replace(/\s\S*$/, '') + '…' : r.t, small = r.m || r.d?.kind === 'nho';
        const more = list.slice(1).filter(x => named || level(x)), opts = [];
        const askAI = { label: 'Hỏi AI', re: /^(?:hoi|nho|de) (?:ai|gemini)/, run: () => handleChatSubmit(null, { text: q, noLocal: true }) }, view = r.d && !small ? { label: 'Xem trong tài liệu', run: () => openDoc(r.d.id, r.k) } : r.note ? { label: 'Mở ghi chú', run: () => { switchWorkspaceTab('notes'); openNoteEditorById(r.note); } } : null;
        const next = more.length && { label: 'Đoạn khác trong kho', re: /^(?:doan|cau) khac/, run: () => { const x = show(more, false, q, named); root.ThuKyCommands.expect(x.ask); appendChatMessage('ai', x.reply, [], true, null, { local: true, priv: x.priv, ask: x.ask }); } };
        const ai = got?.ai ? { label: 'Xem AI trả lời', re: /^(?:xem |nghe )?(?:cau )?(?:ai|gemini)(?: tra loi)?/, run: () => { unlearn(q); appendChatMessage('ai', got.ai); } } : hasAIAccess() && askAI; (sure ? [view, next, ai] : [ai, view, next]).forEach(o => o && opts.push(o));
        const read = r.d?.ai && !got?.why && T()?.ready(r.d, q) && { label: 'AI đọc rồi trả lời', re: /^(?:ai |em )?doc (?:roi|va) tra loi/, run: () => T().digest(q, list) }; if (read) opts.unshift(read);
        const head = got?.why ? got.why : got ? `Dạ em hiểu ý ${who()} là "${got.mean}", trong kho có ghi:` : small ? `Dạ, ${who()} từng dặn em:` : sure ? 'Dạ, trong kho có ghi:' : 'Dạ em chưa chắc đúng ý, đoạn gần nhất trong kho là:';
        return { reply: `${head}\n**${from(r).replace(/\*/g, '')}**\n\n${plain(short)}`, priv: !!r.d, ask: opts.length ? { voice: true, say: '', options: opts } : null };
    }
    const online = () => navigator.onLine !== false && hasAIAccess();
    const loose = r => r.n > 1 && r.cov >= .3 && r.pair >= .2;
    /** Hỏi AI thì xin luôn vài cụm chữ để tìm lại trong kho. Trả '' khi không cần */
    const wants = text => docs.length > 0 && !!text && asksLibrary(text) && ASKS.test(nfc(text));
    /** AI đã gợi ý chữ: tìm lại, thấy thì trả đoạn trong kho thay cho lời AI (lời AI vẫn xem được bằng một nút) */
    function meant(text, phrases, ai) {
        if (!wants(text)) return null; const l = byPhrases(pool(false).filter(x => x.d && x.d.kind !== 'nho'), phrases); if (!l.length || l[0].v < .85) return null;
        learn(text, l[0].mean); return Object.assign(show(l, true, text, true, { mean: l[0].mean, ai }), { digest: T()?.ready(l[0].d, text) ? () => T().digest(text, l) : null });
    }
    /** Câu này AI trả lời, nhưng kho có đoạn dính tới: đưa thêm một nút để Sếp đối chiếu */
    function hint(text) {
        if (!docs.length || !text || !asksLibrary(text) || !ASKS.test(nfc(text))) return null;
        const l = lookup(text).filter(r => r.d && loose(r)); if (!l.length) return null;
        return { label: `📚 Kho có đoạn liên quan: ${l[0].d.title.slice(0, 40)}`, run: () => { const x = show(l, false, text, true); const o = (x.ask?.options || []).filter(o => o.label !== 'Hỏi AI'); said(x.reply, { priv: x.priv, ask: o.length ? { ...x.ask, options: o } : null }); } };
    }
    /** Câu hỏi thường: trả lời từ kho nếu khớp. Không có mạng thì tra luôn cả Sổ tay */
    function answer(text) {
        if (!asksLibrary(text)) return null; const off = !online(), ask = askFirst() && root.ThuKyCore.needsConfirm(text), all = lookup(text, off); let l = all.filter(level);
        if (!l.length && (off || ask) && ASKS.test(nfc(text))) l = all.filter(r => r.d && loose(r));   // AI không giúp được ngay: đưa đoạn gần nhất, nói rõ là chưa chắc
        if (!l.length) return null;
        if (!ASKS.test(nfc(text)) && !(text.length < 70 && level(l[0]) === 'sure' && l[0].cov >= .9 && l[0].pair >= .8)) return null;   // không phải câu hỏi: chỉ nhận khi trùng gần hết, như "Phí chuyển tiền ngoài hệ thống"
        const lv = level(l[0]); if (lv === 'near' && !off && !l[0].d) return null;   // trí nhớ chỉ khớp lờ mờ: AI cũng đang có, để AI nói
        const fast = near(text);   // "Điều 12 nói gì": cần nguyên văn
        return Object.assign(show(l, lv === 'sure', text), { digest: !fast && l[0].d && T()?.ready(l[0].d, text) ? () => T().digest(text, l) : null });
    }

    // ---------- Lời nói ----------
    const heardFact = text => { const x = fact(text, settings.userTitle); return x && !root.ThuKyCommands.understand(x) ? x : ''; };
    const later = (work, ok) => { work.then(ok).catch(e => { console.warn('Kho tri thức:', e); showToast(e.say || 'Em chưa lưu được vào kho.', 'error'); }); };
    const said = (reply, x = {}) => appendChatMessage('ai', reply, [], true, null, { local: true, ...x });
    function handleLocal(f, text) {
        const c = command(text), x = !c && heardFact(text);
        if (x) {
            const full = memories.length >= MEM_MAX || x.length > 220 || root.ThuKyCore.isSensitive(x), r = full ? null : addMemory(x, /(?<!\p{L})(?:thích|ghét|luôn|đừng|muốn)(?!\p{L})/iu.test(x) ? 'pref' : 'fact', 'user');
            if (r?.added || r?.updated) return { reply: `Dạ em nhớ rồi ạ: "${x}"` }; if (!full && !r?.blocked) return { reply: 'Dạ điều này em nhớ rồi ạ.' };
            appendChatMessage('user', text, [], true, null, { priv: true }); later(add({ title: x.slice(0, 60), pages: x, kind: 'nho' }), () => said(`Dạ em cất vào kho trên máy này rồi ạ, không gửi cho AI: "${x}"`, { priv: true })); return { opened: true };
        }
        if (!c) return null;
        if (c.do === 'open' || c.do === 'save' && !c.text) { c.do === 'open' ? open() : paste(); return { opened: true }; }
        if (c.do === 'last') {
            const m = [...chatHistory].reverse().find(x => x.role !== 'user' && !x.txId && String(x.text).length > 30), q = m && [...chatHistory].slice(0, chatHistory.indexOf(m)).reverse().find(x => x.role === 'user'); if (!m) return { reply: 'Dạ chưa có câu trả lời nào để lưu ạ.' };
            appendChatMessage('user', text); later(add({ title: String(q?.text || m.text).slice(0, 100), pages: String(m.text).replace(/\*\*|\u2060/g, ''), kind: 'ai' }), d => said(`Dạ em cất vào kho rồi ạ: "${d.title}".`)); return { opened: true };
        }
        if (c.do === 'save') { appendChatMessage('user', text, [], true, null, { priv: true }); later(add({ title: titleOf(c.text), pages: c.text }), d => said(`Dạ em cất vào kho rồi ạ: "${d.title}". Chỉ nằm trên máy này, không gửi cho AI.`, { priv: true })); return { opened: true }; }
        const l = lookup(c.text, true).filter(r => level(r) || r.cov >= .34); if (l.length) return show(l, level(l[0]) === 'sure', c.text, true);
        return { reply: docs.length ? 'Dạ trong kho chưa có đoạn nào về chuyện này ạ.' : `Dạ kho chưa có tài liệu nào ạ. ${who()} bấm 📚 Kho để nạp file Word, PDF hoặc dán chữ.`, ask: { voice: true, say: '', options: [...(hasAIAccess() ? [{ label: 'Hỏi AI', re: /^(?:hoi|nho|de) (?:ai|gemini)/, run: () => handleChatSubmit(null, { text: c.text, noLocal: true }) }] : []), { label: '📚 Mở kho', run: open }] } };
    }
    /** Máy tự lo được câu này thì khỏi hỏi "có gửi cho AI không" */
    const can = text => !!(command(text) || heardFact(text) || answer(text));
    /** Câu sắp đọc thành tiếng có lấy từ kho không: có thì dùng giọng của máy, không gửi cho giọng Gemini */
    const item = (id, k) => { pool(false); return items.find(x => x.d.id === id && x.k === k); };
    /** Đoạn sát câu hỏi trong các tài liệu được phép cho AI đọc. id: chỉ một tài liệu */
    const aiSearch = (q, id, n = 6) => { pool(false); return find(items.filter(x => x.d.ai && (!id || x.d.id === id)), q, n, learned(q)).filter(r => id || level(r) || loose(r)).map(r => ({ id: r.d.id, k: r.k })); };
    const allow = async (id, on) => { const d = docs.find(x => x.id === id); if (d) await put({ ...bare(d), ai: !!on }).catch(e => showToast(e.say, 'error')); };
    const quotes = t => { const l = String(t).split(/[\n.;:!?…]+/).map(x => flat(x).trim()).filter(x => x.length > 15); return docs.some(d => d.chunks.some(c => l.some(x => c.f.includes(x)))); };

    // ---------- Khung Kho tri thức ----------
    const titleOf = t => { const l = nfc(t).split('\n').map(x => x.trim()).filter(Boolean)[0] || ''; return l.length > 80 ? l.slice(0, 80).replace(/\s\S*$/, '') + '…' : l; };
    const p = (box, t, css = '') => { const e = document.createElement('p'); e.textContent = t; e.style.cssText = 'margin:0 0 8px;' + css; box.append(e); return e; }, field = (tag, x) => Object.assign(document.createElement(tag), x);
    const label = (box, t, el) => { const l = document.createElement('label'); l.style.cssText = 'display:block;font-weight:700;font-size:14px;margin:10px 0 0'; l.append(t, el); el.style.marginTop = '4px'; box.append(l); return el; };
    function badge() { const e = document.getElementById('know-count'); if (e) e.textContent = docs.length; }
    function open() {
        root.ThuKyVoice?.end?.(); const u = U(), box = u.sheet('📚 Kho tri thức'), pick = field('input', { type: 'file', id: 'kn-file', multiple: true, accept: '.docx,.pdf,.txt,.md,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document' }); pick.style.display = 'none'; pick.onchange = () => { const l = [...pick.files]; if (l.length) load(l); };
        const q = field('input', { id: 'kn-q', type: 'search', placeholder: 'Tra trong kho…', enterKeyHint: 'search' }); q.setAttribute('aria-label', 'Tra trong kho'); const list = document.createElement('div'); list.id = 'kn-list'; list.style.marginTop = '14px';
        const draw = () => {
            list.replaceChildren(); const t = q.value.trim();
            if (t) { const l = lookup(t, true).filter(r => level(r) || r.cov >= .34); if (!l.length) return void p(list, 'Không có đoạn nào khớp.', 'margin-top:12px'); l.forEach(r => { const b = r.m || r.d?.kind === 'nho' ? [] : [u.btn('Xem', () => { if (r.d) openDoc(r.d.id, r.k); else { root.ThuKyPlanner.closeSheet(); switchWorkspaceTab('notes'); openNoteEditorById(r.note); } })]; u.row(list, r.t.length > 260 ? r.t.slice(0, 260) + '…' : r.t, from(r), ...b); }); return; }
            if (!docs.length) p(list, 'Kho đang trống. Nạp quy định, sản phẩm, hồ sơ mẫu… rồi hỏi như bình thường: khớp thì em lấy đúng đoạn đó ra, không cần mạng.', 'margin-top:12px');
            docs.forEach(d => u.row(list, d.title, [KIND[d.kind], d.kind !== 'nho' && `${d.chunks.length} đoạn`, d.date ? `văn bản ngày ${vn(d.date)}` : `nạp ngày ${day(d.at)}`, d.ai && 'AI được đọc'].filter(Boolean).join(' · '), u.btn('Mở', () => openDoc(d.id))));
        };
        q.oninput = draw; if (docs.length || memories.length || notes.length) box.append(q); u.acts(box, u.btn('Chọn file Word, PDF', () => pick.click(), 'p'), u.btn('Dán chữ', paste)); box.append(pick, list); draw();
        p(box, `Đang dùng ${docs.length ? Math.ceil(total() / 3000) : 0} trên khoảng 2.500 trang. Kho chỉ nằm trên máy này và trong bản sao lưu. ${docs.some(d => d.ai) ? 'AI chỉ đọc các tài liệu Sếp đã bật.' : 'Không gửi cho AI.'}`, 'margin-top:14px;font-size:12.5px;opacity:.75');
    }
    function paste() {
        root.ThuKyVoice?.end?.(); const u = U(), box = u.sheet('Dán chữ vào kho'), t = label(box, 'Tên tài liệu', field('input', { id: 'kn-title', maxLength: 140, placeholder: 'Ví dụ: Quy định phí chuyển tiền 2026' })), b = label(box, 'Nội dung', field('textarea', { id: 'kn-text', rows: 9 }));
        const save = u.btn('Lưu vào kho', async () => { if (!b.value.trim()) { showToast(`${who()} dán nội dung giúp em ạ.`, 'info'); return b.focus(); } save.disabled = true; try { const { was } = await keep({ title: t.value.trim() || titleOf(b.value), pages: b.value, kind: 'text' }); open(); showToast(was ? 'Đã lưu, thay bản cũ cùng tên.' : 'Đã lưu vào kho.', 'success', was ? { label: 'Giữ cả bản cũ', fn: () => keepOld(was).then(open) } : null); } catch (e) { save.disabled = false; showToast(e.say || 'Em chưa lưu được vào kho.', 'error'); } }, 'p'); u.acts(box, save, u.btn('Quay lại', open));
    }
    /** Cùng tên với tài liệu đã có thì bản mới thay bản cũ, giữ được đường lùi */
    async function keep(x) { const same = docs.find(d => d.kind !== 'nho' && flat(d.title) === flat(x.title)), d = await add(x); if (same) { await drop(same.id); if (same.ai) { await allow(d.id, true); return { d: docs.find(x => x.id === d.id), was: same }; } } return { d, was: same }; }
    const keepOld = was => put({ ...bare(was), title: `${was.title} (bản cũ)` }).catch(e => showToast(e.say, 'error'));
    async function load(files) {
        const u = U(), box = u.sheet('Đang nạp vào kho'), now = p(box, 'Đang đọc…'); now.setAttribute('role', 'status'); const done = [], bad = [];
        for (const f of files) {
            now.textContent = `Đang đọc ${f.name}…`; await new Promise(r => setTimeout(r, 30));
            try { const r = await readFile(f, t => { now.textContent = `${f.name}: ${t}`; }), k = await keep({ title: r.title, pages: r.pages, kind: 'file' }); done.push({ ...k, blank: r.blank }); } catch (e) { if (!e.say) console.warn('Đọc file:', e); bad.push([f.name, e.say || 'Em không đọc được file này.']); }
        }
        if (!now.isConnected) return showToast(`Đã nạp ${done.length} tài liệu vào kho${bad.length ? `, ${bad.length} file chưa đọc được` : ''}.`, bad.length ? 'info' : 'success');
        const b2 = u.sheet(done.length ? 'Đã nạp vào kho' : 'Chưa nạp được');
        done.forEach(({ d, was, blank }) => { u.row(b2, d.title, `${d.chunks.length} đoạn${was ? `, thay bản nạp ngày ${day(was.at)}` : ''}${blank ? `, ${blank} trang là ảnh nên em bỏ qua` : ''}${d.ai ? ', AI được đọc' : ''}`, u.btn('Mở', () => openDoc(d.id)), ...(was ? [u.btn('Giữ cả bản cũ', async e => { const b = e.currentTarget; b.disabled = true; await keepOld(was); b.textContent = 'Đã giữ'; })] : [])); });
        bad.forEach(([n, why]) => u.row(b2, n, why)); const off = done.filter(x => !x.d.ai); if (off.length) p(b2, 'Muốn em đọc rồi trả lời bằng lời, kèm nguồn: bấm Mở rồi bật "Cho AI đọc". Không bật thì em chỉ hiện nguyên văn, tài liệu không rời máy.', 'margin-top:12px;font-size:13px;opacity:.8'); u.acts(b2, u.btn('Xem kho', open, 'p'));
    }
    function openDoc(id, at = -1) {
        const d = docs.find(x => x.id === id); if (!d) return showToast('Tài liệu này không còn trong kho.', 'info');
        root.ThuKyVoice?.end?.(); const u = U(), box = u.sheet(d.kind === 'nho' ? 'Điều đã dặn' : 'Tài liệu trong kho');
        const t = label(box, 'Tên', field('input', { id: 'kn-name', value: d.title, maxLength: 140 })), dt = d.kind === 'nho' ? null : label(box, 'Ngày của văn bản', field('input', { id: 'kn-date', type: 'date', value: d.date || '' }));
        const store = async () => { const title = nfc(t.value).trim() || d.title, date = dt ? dt.value : ''; if (title === d.title && date === (d.date || '')) return; await put({ ...bare(docs.find(x => x.id === id) || d), title, date }).catch(e => showToast(e.say, 'error')); }; t.onchange = store; if (dt) dt.onchange = store;
        u.acts(box, u.btn('Về kho', open), u.btn('Xóa khỏi kho', async () => { await drop(d.id); open(); showToast(`Đã xóa "${d.title}" khỏi kho.`, 'info', { label: 'Hoàn tác', fn: () => put(d).then(() => { if (document.getElementById('kn-list')) open(); }) }); }));
        if (d.kind !== 'nho' && T()) T().panel(box, d);
        const body = document.createElement('div'); body.id = 'kn-body'; body.style.cssText = 'margin-top:14px'; let pg = 0, n = Math.max(0, at - 30);
        const more = () => { const end = Math.min(d.chunks.length, n + 80); for (; n < end; n++) { const c = d.chunks[n]; if (c.p && c.p !== pg) { pg = c.p; p(body, `Trang ${pg}`, 'font-size:12.5px;opacity:.6;margin-top:12px'); } const e = p(body, c.t, 'white-space:pre-wrap;overflow-wrap:anywhere' + (n === at ? ';background:rgba(245,185,33,.22);border-radius:10px;padding:8px 10px' : '')); if (n === at) e.id = 'kn-at'; } next.hidden = n >= d.chunks.length; }, next = u.btn('Xem tiếp', more), prev = u.btn('Xem từ đầu', () => openDoc(id)); prev.style.marginTop = '14px'; if (n) box.append(prev);
        more(); box.append(body, next); document.getElementById('kn-at')?.scrollIntoView({ block: 'center' });
    }

    async function init() { try { docs = (await tx('readonly', s => s.getAll()) || []).filter(d => Array.isArray(d.chunks)).map(ready).sort((a, b) => b.at - a.at); items = null; badge(); } catch (e) { console.warn('Kho tri thức:', e); } }
    // ---------- Sao lưu và xóa sạch ----------
    const texts = async () => docs.map(bare);
    async function addTexts(list) { const have = new Set(docs.map(d => d.id)); for (const d of list) if (d && typeof d.id === 'string' && Array.isArray(d.chunks) && d.chunks.every(c => typeof c?.t === 'string') && !have.has(d.id)) await put({ ...bare(d), title: String(d.title || 'Tài liệu'), kind: KIND[d.kind] ? d.kind : 'text', at: +d.at || Date.now() }); }
    async function wipe() { const l = docs.map(bare); await tx('readwrite', s => s.clear()); docs = []; items = null; saveWays([]); T()?.forget(); badge(); return l; }
    root.ThuKyKnow = { ...calc, init, open, paste, load, readFile, openDoc, add, answer, hint, wants, meant, can, quotes, handleLocal, knows: t => !!(command(t) || fact(t, settings.userTitle)), item, show, aiSearch, allow, texts, addTexts, wipe, get docs() { return docs; } };
})(typeof window !== 'undefined' ? window : globalThis);
