/*!
 * Thư Ký — Lõi dùng chung (v3.7): nhận diện dữ liệu khách hàng/ngân hàng, che trước khi gửi AI, đọc giờ tiếng Việt.
 * Không đụng DOM, chạy được cả trong trình duyệt (window.ThuKyCore) lẫn Node (kiểm thử).
 */
(function (root) {
    'use strict';
    const nfc = t => String(t ?? '').normalize('NFC');
    const fold = t => nfc(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
    const pad2 = n => String(n).padStart(2, '0');
    // \b của JS không hiểu chữ có dấu → tự đặt ranh giới từ
    const L = '(?<![\\p{L}\\p{N}])', R = '(?![\\p{L}\\p{N}])';
    const word = (list, flags = 'iu') => new RegExp(L + '(?:' + list.join('|') + ')' + R, flags);

    // ---------- Dữ liệu nhạy cảm ----------
    const CREDIT = [
        'mst', 'mã số thuế', 'tờ\\s?trình', 'tơ trình', 'hạn mức', 'tsbđ', 'tsđb', 'tài sản (?:đảm|bảo) (?:bảo|đảm)', 'cic', 'dư nợ', 'giải ngân',
        'khoản (?:vay|nợ)', 'hồ sơ (?:vay(?: vốn)?|tín dụng)', '(?:hợp đồng|hội đồng|cấp|room|cấp room|đề xuất|gia hạn) tín dụng',
        'nợ (?:quá hạn|xấu|nhóm|gốc)', '(?:chuyển|xuống|lên|nhảy|về) nhóm [2-5]', 'nhóm nợ', 'giải chấp', 'thế chấp', 'thẩm định',
        'định giá', '(?:trả|thu|nợ|chậm) lãi', 'gốc lãi', 'bảo lãnh', 'l/c', 'bcđx', 'báo cáo đề xuất',
        'cho vay', 'vay (?:vốn|thêm|mua|tiền)', '(?:khách|công ty|cty) [^,.;]{0,40}vay', 'cccd', 'cmnd', 'căn cước', 'số tài khoản', 'stk'
    ];
    const CREDIT_RE = word(CREDIT);
    // Gõ không dấu: chỉ dùng các cụm dài, đủ đặc trưng để không bắt nhầm
    const CREDIT_FOLD_RE = /\b(?:to trinh|han muc|du no|giai ngan|khoan vay|ho so (?:vay|tin dung)|hop dong tin dung|hoi dong tin dung|no qua han|no xau|tai san (?:dam bao|bao dam)|tsbd|bao lanh|the chap|giai chap|tham dinh|can cuoc|so tai khoan|ma so thue)\b/;
    const NUMW = '(?:một|hai|ba|bốn|tư|năm|lăm|sáu|bảy|tám|chín|mười|mươi|trăm|linh|lẻ|rưỡi|mấy|vài|chục)';
    const BIG_MONEY_RE = new RegExp(L + '(?:\\d+(?:[.,]\\d+)*|' + NUMW + '(?:\\s+' + NUMW + ')*)\\s*(?:tỷ|tỉ|tỏi)' + R
        + '|' + L + '[1-9]\\d{2,}(?:[.,]\\d+)?\\s*(?:triệu|tr|củ)' + R
        + '|' + L + '\\d{1,3}(?:[.,]\\d{3}){2,}\\s*(?:đ|đồng|vnđ|vnd)' + R, 'iu');
    const ANY_MONEY_RE = new RegExp(L + '(?:\\d+(?:[.,]\\d+)*|' + NUMW + '(?:\\s+' + NUMW + ')*)\\s*(?:tỷ|tỉ|tỏi|triệu|tr|củ)' + R, 'iu');
    const PARTY_RE = word(['công ty', 'cty', 'ctcp', 'tnhh', 'tập đoàn', 'doanh nghiệp', 'khách(?: hàng)?', 'chủ đầu tư', 'vay']);
    // Dãy số định danh: 9–16 chữ số, có thể cách bằng dấu cách/chấm/gạch
    const ID_RE = /(?<![\p{L}\p{N}])\d(?:[ .\-]?\d){8,15}(?![\p{L}\p{N}])/gu;
    const isMobile = d => /^(?:0|84)(?:3|5|7|8|9)\d{8}$/.test(d);
    const DATE_RE = /((?<!\d)(?:\d{4}-\d{2}-\d{2}|\d{1,2}[.\-]\d{1,2}[.\-]\d{4})(?!\d))/;
    const isMoneyText = s => /^\d{1,3}(?:[.,]\d{3})+$/.test(s);
    // Thay từng dãy số định danh; ngày tháng và số tiền viết có dấu chấm được giữ nguyên
    function replaceIds(text, fn) {
        return nfc(text).split(DATE_RE).map((part, i) => i % 2 ? part : part.replace(ID_RE, s => isMoneyText(s) ? s : fn(s))).join('');
    }
    function idNumbers(text) { const out = []; replaceIds(text, s => { out.push(s); return s; }); return out; }

    /** Dùng cho tên việc, lịch, ghi chú, trí nhớ: nghi ngờ là che. */
    function isSensitive(text) {
        const t = nfc(text);
        if (!t.trim()) return false;
        if (CREDIT_RE.test(t) || BIG_MONEY_RE.test(t)) return true;
        if (PARTY_RE.test(t) && ANY_MONEY_RE.test(t)) return true;
        if (idNumbers(t).some(s => !isMobile(s.replace(/\D/g, '')))) return true;
        return CREDIT_FOLD_RE.test(t.toLowerCase());
    }
    // Câu hỏi kiến thức chung ("hạn mức thẻ tín dụng là gì?") không nhắc tên riêng hay số tiền → không cần hỏi lại
    const GENERAL_RE = word(['là gì', 'nghĩa là', 'khái niệm', 'thế nào là', 'khác (?:nhau|gì)', 'quy định', 'cách tính', 'công thức', 'giải thích', 'hiện nay', 'theo luật', 'thông tư', 'nghị định']);
    function hasProperName(text) {
        // Chữ viết hoa ở giữa câu, trừ vài từ viết tắt và địa danh/tổ chức công quen thuộc
        const common = /^(?:TSBĐ|TSĐB|CIC|MST|LC|L\/C|DSCR|LTV|EBITDA|ROE|ROA|NHNN|SBV|VN|AI|PDF|BCTC|GTGT|VAT|Basel|IFRS|VAS|Em|Anh|Chị|Sếp|Thư|Ký|Việt|Nam|Ngân|Hàng|Nhà|Nước)$/;
        return nfc(text).split(/[.!?\n]+/).some(s => s.trim().split(/\s+/).slice(1).some(w => {
            const c = w.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
            return c.length > 1 && /^\p{Lu}/u.test(c) && !common.test(c);
        }));
    }
    /** Dùng cho câu nói/gõ: true = phải hỏi người dùng trước khi gửi ra AI. */
    function needsConfirm(text) {
        if (!isSensitive(text)) return false;
        const t = nfc(text);
        const specific = hasProperName(t) || BIG_MONEY_RE.test(t) || idNumbers(t).length > 0;
        return !(GENERAL_RE.test(t) && !specific);
    }

    // ---------- Che có thể khôi phục: số định danh → [SỐ_1] khi gửi, trả lại đúng số khi nhận ----------
    function createMasker() {
        const fwd = new Map(), back = new Map();
        return {
            mask(text) {
                return replaceIds(text, s => {
                    if (!fwd.has(s)) { const k = `[SỐ_${fwd.size + 1}]`; fwd.set(s, k); back.set(k, s); }
                    return fwd.get(s);
                });
            },
            unmask(text) { return String(text ?? '').replace(/\[?SỐ_(\d+)\]?/g, (m, n) => back.get(`[SỐ_${n}]`) ?? m); },
            get size() { return fwd.size; }
        };
    }

    // ---------- Giờ tiếng Việt ----------
    // "mười ba giờ", "hai giờ ba mươi": đổi chữ thành số trước rồi mới tìm giờ
    const ONES = { 'một': 1, 'mốt': 1, 'hai': 2, 'ba': 3, 'bốn': 4, 'tư': 4, 'năm': 5, 'lăm': 5, 'nhăm': 5, 'sáu': 6, 'bảy': 7, 'bẩy': 7, 'tám': 8, 'chín': 9 };
    const NW = '(?:' + Object.keys(ONES).join('|') + '|mười|mươi)', NS = NW + '(?:\\s+' + NW + ')*';
    const COUNTED = '(?!\\s*(?:người|khách|bạn|anh|chị|em|bộ|hồ sơ|cái|chiếc|cuốn|trang|thùng|triệu|tỷ|tỉ|nghìn|ngàn)(?!\\p{L}))';   // "3 giờ 10 người" không phải 3 giờ 10
    const HOUR_WORDS = new RegExp(L + '(thứ\\s+(?:hai|ba|tư|năm|sáu|bảy|bẩy)\\s+)?(' + NS + ')(?=\\s*giờ' + R + ')', 'giu'), MIN_WORDS = new RegExp('(giờ(?:\\s+kém)?)\\s+(' + NS + ')' + R + COUNTED, 'giu');
    function wordNum(t) {
        const m = t.toLowerCase().replace(/\s+/g, ' ').match(/^(?:(\S+) mươi(?: (\S+))?|(mười)(?: (\S+))?|(\S+)(?: (lăm|nhăm|mốt|tư))?)$/); if (!m) return NaN;
        const o = x => x ? ONES[x] ?? NaN : 0;
        return m[1] ? o(m[1]) * 10 + o(m[2]) : m[3] ? 10 + o(m[4]) : m[6] ? o(m[5]) * 10 + o(m[6]) : o(m[5]);
    }
    const clockDigits = s => s.replace(HOUR_WORDS, (all, day, x) => { const n = wordNum(x); return n >= 0 ? (day || '') + n : all; }).replace(MIN_WORDS, (all, a, x) => { const n = wordNum(x); return n < 60 ? `${a} ${n}` : all; });
    const WORDNUM = { 'một': 1, 'hai': 2, 'ba': 3, 'bốn': 4, 'tư': 4, 'năm': 5, 'sáu': 6, 'bảy': 7, 'bẩy': 7, 'tám': 8, 'chín': 9, 'mười': 10, 'mười một': 11, 'mười hai': 12 };
    const HOURW = '(\\d{1,2}|mười một|mười hai|mười|một|hai|ba|bốn|tư|năm|sáu|bảy|bẩy|tám|chín)';
    const TIME_RE = new RegExp(L + HOURW + '\\s*(?::|giờ|h)(?!\\p{L})\\s*(?:(kém)\\s*(\\d{1,2})|(rưỡi)|(\\d{1,2})(?:\\s*(?:phút|p))?(?!\\p{L}|\\d)' + COUNTED + ')?(?::\\d{2})?\\s*(sáng|trưa|chiều|tối|đêm|khuya|am|pm)?' + R, 'iu');
    function toHHMM(m) {
        let h = /^\d/.test(m[1]) ? parseInt(m[1], 10) : WORDNUM[m[1].toLowerCase()];
        let mi = m[4] ? 30 : parseInt(m[5] || '0', 10);
        const p = (m[6] || '').toLowerCase();
        if (h > 23 || mi > 59) return '';
        if (p === 'tối' && h === 12) return '';   // nửa đêm hôm nào thì không chắc
        if (/^(chiều|tối|pm)$/.test(p) && h < 12) h += 12;
        else if (p === 'trưa' && h < 10) h += 12;
        else if (/^(đêm|khuya)$/.test(p)) { if (h === 12) h = 0; else if (h >= 6 && h < 12) h += 12; }
        else if (/^(sáng|am)$/.test(p) && h === 12) h = 0;
        if (m[2]) {
            const back = parseInt(m[3], 10);
            if (!(back > 0 && back < 60)) return '';
            h = (h + 23) % 24; mi = 60 - back;
        }
        return `${pad2(h)}:${pad2(mi)}`;
    }
    /** Giờ do AI hoặc ô nhập đưa vào. Không chắc thì trả '' (không đoán). */
    function parseTime(v) {
        const s = clockDigits(nfc(v).trim());
        if (!s) return '';
        const iso = s.match(/^\d{4}-\d{2}-\d{2}[T ](\d{2}):(\d{2})/);
        if (iso) return toHHMM([null, iso[1], null, null, null, iso[2], null]);
        if (/^\d{1,2}$/.test(s)) return parseInt(s, 10) < 24 ? pad2(parseInt(s, 10)) + ':00' : '';
        const ap = s.match(/^(\d{1,2})\s*(am|pm)$/i);
        if (ap) return toHHMM([null, ap[1], null, null, null, null, ap[2]]);
        const m = s.match(TIME_RE);
        return m ? toHHMM(m) : '';
    }
    /** Tìm giờ trong ô hạn tự do ("trước 17h30"). Bỏ qua khoảng thời gian ("trong 48h", "sau 2 giờ"). */
    function timeInText(v) {
        const s = clockDigits(nfc(v));
        const m = s.match(TIME_RE);
        if (!m) return '';
        if (new RegExp(L + '(?:trong|sau|còn|khoảng|mất|vòng)(?: vòng)?\\s*$', 'iu').test(s.slice(0, m.index))) return '';
        return toHHMM(m);
    }
    function validISODate(iso) {
        const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return false;
        const d = new Date(+m[1], +m[2] - 1, +m[3]);
        return d.getFullYear() === +m[1] && d.getMonth() === +m[2] - 1 && d.getDate() === +m[3];
    }

    // ---------- Chữ do bộ nghe trên máy chép ra: số viết bằng chữ, không viết hoa ----------
    const DIGIT = { không: 0, một: 1, mốt: 1, hai: 2, ba: 3, bốn: 4, tư: 4, năm: 5, lăm: 5, sáu: 6, bảy: 7, bẩy: 7, tám: 8, chín: 9 };
    /** Dãy từ 6 chữ số đọc rời ("không chín một hai…") thành số, để bộ lọc nhận ra số tài khoản, căn cước. Còn lại giữ nguyên chữ. */
    function fromSpeech(text) {
        const d = Object.keys(DIGIT).join('|');
        return nfc(text).toLowerCase().replace(/\s+/g, ' ').trim().replace(new RegExp(L + '(?:' + d + ')(?: (?:' + d + ')){5,}' + R, 'gu'), m => m.split(' ').map(w => DIGIT[w]).join(''));
    }
    const SPOKEN_BIG_RE = new RegExp(L + 'trăm(?:\\s+' + NUMW + ')*\\s+(?:triệu|củ)' + R, 'iu');
    /** Chặt hơn needsConfirm: chữ chép ra không viết hoa nên không dựa vào tên riêng được */
    function needsConfirmSpoken(text) { return isSensitive(text) || SPOKEN_BIG_RE.test(nfc(text)); }

    // ---------- Tin cần theo dõi: lịch Google chỉ để biết ("[Vĩ mô] Mỹ công bố GDP"), không phải cuộc họp ----------
    const NEWS_TAG = /^(?:vi mo|tin|tin tuc|macro|news|kinh te|thi truong|chung khoan|lich su kien|su kien kinh te|lich kinh te|kqkd|co tuc|economic|earnings)(?: |$)/;
    /** Nhóm của một lịch Google: chữ trong ngoặc vuông đầu tên, không có thì theo chuỗi hoặc từng mục */
    function newsKey(e) { const m = nfc(e.title).match(/^\s*\[([^\]]{1,30})\]/); return m ? '[' + fold(m[1]).trim() + ']' : e.seriesId || e.id; }
    /** Lịch có giờ của người khác chia sẻ, Sếp để mức "Chỉ hiện" (js/daycal.js): không tính là họp của Sếp, cũng không phải tin */
    const isLook = e => !!e?.gext?.look;
    /** Lịch cả ngày do app tạo: { allDay: true, date, to, time: '' }. Nằm trong events để có Hoàn tác, sao lưu, đồng bộ; không tính là họp vì không có giờ */
    const isWhole = e => !!e?.allDay, lastDay = e => isWhole(e) && e.to > e.date ? e.to : e?.date || '';
    /** Chỉ lịch đọc từ Google mới có thể là tin. choice = điều Sếp đã chọn cho từng nhóm, luôn thắng */
    function isNews(e, choice = {}) {
        if (!e?.gext) return false; if (isLook(e)) return true; const k = newsKey(e);
        if (choice && k in choice) return !!choice[k];
        return !!e.gext.free || k[0] === '[' && NEWS_TAG.test(k.slice(1, -1));
    }
    /** Key vừa dán có gì bất thường thấy được ngay không; '' là chưa thấy gì */
    function keyLooksWrong(key, gemini) {
        if (/apps\.googleusercontent\.com/i.test(key)) return 'Đây là Client ID của Google, không phải khóa AI. Khóa Gemini lấy tại aistudio.google.com/apikey.';
        if (/[^\x21-\x7e]/.test(key) || /^https?:/i.test(key)) return 'Khóa có ký tự lạ. Sao chép lại bằng nút copy ở trang lấy khóa rồi dán lại.';
        if (/\.\.\.|\*{3}|•/.test(key)) return 'Khóa bị che hoặc cắt bớt. Sao chép lại bằng nút copy ở trang lấy khóa, đừng bôi đen để chép.';
        if (gemini && key.length < 30) return 'Khóa bị thiếu ký tự. Sao chép lại bằng nút copy ở trang lấy khóa.';
        return '';
    }
    /** Vì sao gọi AI không được, nói bằng lời kèm cách xử lý. err = { message: 'HTTP 401' | 'AI_SLOW' | 'OFFLINE' | …, detail, daily } */
    function explainAIError(err, { label = 'Gemini', model = '', gemini = true } = {}) {
        const code = +(String(err?.message).match(/HTTP (\d+)/) || [])[1] || 0, d = String(err?.detail || ''), say = (short, help, link) => ({ short, help, link }), raw = d ? ` Google ghi: "${d.slice(0, 160)}"` : '';
        if (err?.message === 'OFFLINE') return say('Mất mạng', 'Máy đang không có mạng. Bật Wi-Fi hoặc 4G rồi bấm Kiểm tra lại.');
        if (err?.message === 'AI_SLOW') return say('Trả lời quá chậm', `${label} chưa trả lời kịp nên chưa biết khóa đúng hay sai. Chờ vài phút rồi bấm Kiểm tra lại.`);
        if (!code) return say('Không gọi được', `Không gọi được ${label}. Có thể mạng yếu, hoặc mạng cơ quan, VPN hay app chặn quảng cáo đang chặn. Thử đổi sang 4G.`);
        if (/location is not supported/i.test(d)) return say('Google chặn vùng này', 'Google báo nơi đang dùng mạng chưa được hỗ trợ. Tắt VPN rồi thử lại.');
        if (/must be verified|verification.required/i.test(d)) return say('Google cần xác minh', 'Khóa đúng, nhưng Google bắt xác minh bằng điện thoại rồi mới cho dùng miễn phí. Mở trang xác minh trên máy tính, quét mã QR bằng điện thoại, xong quay lại bấm Kiểm tra. Tạo khóa mới không bỏ qua được bước này.', { text: 'Mở trang xác minh của Google', href: (d.match(/https:\/\/aistudio\.google\.com\/verify[\w?=&%\/.-]*[\w]/) || ['https://aistudio.google.com/projects'])[0] });
        if (/free tier is not available|free tier unavailable/i.test(d)) return say('Không có gói miễn phí', 'Google không cho tài khoản này dùng gói miễn phí. Kiểm tra Gmail đã xác minh tuổi chưa, hoặc tạo khóa bằng một Gmail cá nhân khác.', { text: 'Xem tình trạng dự án', href: 'https://aistudio.google.com/projects' });
        if (/suspended/i.test(d)) return say('Dự án bị đình chỉ', 'Google đã đình chỉ dự án của khóa này. Mở trang dự án để xem lý do.', { text: 'Xem tình trạng dự án', href: 'https://aistudio.google.com/projects' });
        if (/leaked/i.test(d)) return say('Khóa đã bị khóa', 'Google đã chặn khóa này vì phát hiện bị lộ. Tạo khóa mới, dán lại, và đừng gửi ảnh có khóa cho ai.');
        if (/referer|referrer/i.test(d)) return say('Khóa bị giới hạn trang', 'Khóa này chỉ cho phép dùng ở trang web khác. Tạo khóa mới tại aistudio.google.com/apikey.');
        if (/expired/i.test(d)) return say('Khóa hết hạn', 'Khóa đã hết hạn. Tạo khóa mới rồi dán lại.');
        if (/has not been used in project|is disabled|SERVICE_DISABLED/i.test(d)) return say('Dự án chưa bật Gemini', 'Dự án của khóa này chưa bật Gemini API. Tạo khóa mới tại aistudio.google.com/apikey.');
        if (code === 401) return say('Khóa chưa chạy', gemini ? 'Google chưa nhận khóa này. Khóa mới tạo cần khoảng 1 phút, chờ rồi bấm Kiểm tra lại. Vẫn lỗi thì tạo khóa mới và chép bằng nút copy.' + raw : `${label} không nhận khóa này. Sao chép lại khóa rồi dán lại.`);
        if (code === 400 && /api.?key/i.test(d)) return say('Khóa sai', `${label} báo khóa không đúng. Sao chép lại bằng nút copy ở trang lấy khóa, dán đè lên khóa cũ.`);
        if (code === 402) return say('Hết tiền', `Tài khoản ${label} đã hết tiền, cần nạp thêm.`);
        if (code === 403) return say('Khóa không có quyền', `${label} nhận ra khóa nhưng không cho dùng. Tạo khóa mới bằng Gmail cá nhân; tài khoản Google của cơ quan hay trường học có thể bị chặn.${gemini ? raw : ''}`);
        if (code === 404) return say('Sai tên model', `Khóa được nhận, nhưng không có model "${model}". Chạm ô Model để chọn model khác.`);
        if (code === 429) return say('Hết lượt', err.daily ? `Khóa đúng, nhưng đã hết lượt miễn phí hôm nay. Mai dùng lại được.` : 'Khóa đúng, nhưng đang hết lượt. Chờ vài phút rồi bấm Kiểm tra lại.');
        if (code >= 500) return say(`${label} đang bận`, `Máy chủ ${label} đang bận, chưa chắc là do khóa. Chờ vài phút rồi bấm Kiểm tra lại.`);
        return say(`Lỗi ${code}`, `${label} từ chối${d ? ': ' + d.slice(0, 160) : '.'}`);
    }

    /** Thêm vào fetch để không chờ mãi khi mạng treo. Máy đời cũ không có thì thôi */
    const within = ms => typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? { signal: AbortSignal.timeout(ms) } : {};
    const api = { within, keyLooksWrong, explainAIError, VERSION: '4.3.0', newsKey, isNews, isLook, isWhole, lastDay, fromSpeech, needsConfirmSpoken, fold, isSensitive, needsConfirm, createMasker, parseTime, timeInText, validISODate };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.ThuKyCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
