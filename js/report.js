/* Orion — Báo lỗi / Góp ý (v8.2).
 * Ghi lại vài câu báo lỗi gần nhất ngay trên máy, đã che tên việc, số, email, khóa. Không tự gửi gì đi:
 * người dùng mở khung, đọc đúng những gì sẽ gửi rồi mới bấm.
 */
(function (root) {
    'use strict';
    // Biểu mẫu nhận góp ý: mở sẵn nội dung qua đường link. Để trống thì nút Gửi dùng bảng Chia sẻ của máy, hoặc chép.
    const FORM = { url: 'https://tally.so/r/e5EYJE', text: 'noi_dung', info: 'ky_thuat' };
    const LS = 'thuky_err', KEEP = 20, SHOWN = 8, MAX_TEXT = 600, MAX_URL = 7000;
    // Báo lỗi thật, khác với câu nhắc nhập thiếu
    const BROKEN = /(?:^|[^\p{L}])(?:lỗi|không thể|thất bại|trục trặc|không mở được|chưa (?:sao lưu|đọc|cất|tải|gửi|lưu|dọn) được)(?:[^\p{L}]|$)/iu;

    /** Che mọi thứ có thể là dữ liệu của người dùng: chữ trong ngoặc kép, email, link, khóa, dãy số dài */
    function scrub(text) {
        return String(text ?? '').normalize('NFC').replace(/["“”«»](?:[\s\S]*["“”«»]|[\s\S]*$)/, m => m.length > 1 && /["“”«»]$/.test(m) ? '"…"' : '"…')
            .replace(/[^\s@]+@[^\s@]+/g, '[email]').replace(/\b[a-z]+:\/\/([^\s/?#:)]+)[^\s)]*/gi, '$1')
            .replace(/[A-Za-z0-9_-]{24,}/g, '[khóa]').replace(/\d(?:[\d .,-]*\d)?/g, m => m.replace(/\D/g, '').length > 5 ? '#' : m)
            .replace(/\s+/g, ' ').trim().slice(0, 220);
    }
    const broken = m => BROKEN.test(String(m).normalize('NFC'));
    /** Link mở biểu mẫu đã điền sẵn; dài quá thì bớt dần dòng kỹ thuật cũ nhất */
    function link(form, text, info) {
        const lines = info ? info.split('\n') : [], make = () => { const u = new URL(form.url); u.searchParams.set(form.text, text); u.searchParams.set(form.info, lines.join('\n')); return u.href; };
        let u = make(); while (u.length > MAX_URL && lines.length > 1) { lines.pop(); u = make(); } return u;
    }
    const CALL = '^(?:(?:em|thu ky|orion) oi |orion )?', TAIL = '(?: (?:loi|app|ung dung|nay|roi|cho|em|di|nhe|nha|giup|anh|toi|sep|a))*$';
    const ASK = new RegExp(`${CALL}(?:(?:toi|anh|sep|chi|minh) )?(?:(?:muon|can) )?(?:gui |mo )?(?:bao loi|gop y)${TAIL}`), SICK = new RegExp(`${CALL}(?:app|ung dung)(?: nay)?(?: (?:dang|lai))?(?: (?:bi|co))? loi${TAIL}`);
    const wants = f => ASK.test(f) || SICK.test(f);
    const api = { scrub, broken, link, wants }; if (!root.document) { root.ThuKyReport = api; return; }

    let st; try { st = JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { st = {}; } if (!Array.isArray(st.l)) st.l = [];
    const save = () => { try { localStorage.setItem(LS, JSON.stringify(st)); } catch (e) { /* đầy bộ nhớ: thôi */ } };
    const two = n => String(n).padStart(2, '0'), when = ms => { const d = new Date(ms); return `${two(d.getHours())}:${two(d.getMinutes())} ${two(d.getDate())}/${two(d.getMonth() + 1)}`; };
    function note(msg) {
        const m = scrub(msg); if (!m) return; const old = st.l.find(x => x.m === m);
        if (old) { old.n = (old.n || 1) + 1; old.at = Date.now(); st.l.splice(st.l.indexOf(old), 1); st.l.push(old); } else st.l.push({ at: Date.now(), m });
        st.l = st.l.slice(-KEEP); save();
    }
    const at = (f, l) => f ? ` (${String(f).split(/[?#]/)[0].split('/').pop() || 'index.html'}:${l || 0})` : '';
    root.addEventListener('error', e => { if (e.message && !/ResizeObserver/.test(e.message)) note('Lỗi mã: ' + e.message + at(e.filename, e.lineno)); });
    root.addEventListener('unhandledrejection', e => note('Lỗi mã: ' + (e.reason?.message || e.reason || 'không rõ')));

    /** Chỉ có số bản, loại máy, trạng thái và các dòng lỗi đã che */
    function info(voice) {
        const s = root.ThuKySync, yes = b => b ? 'có' : 'không', l = [];
        l.push(`Orion ${document.getElementById('app-version')?.textContent || ''} · ${navigator.userAgent}`);
        l.push(`Mở từ màn hình chính: ${yes(navigator.standalone || matchMedia('(display-mode: standalone)').matches)} · có mạng: ${yes(navigator.onLine !== false)} · lịch Google: ${settings.gcalPush ? s?.state || 'không rõ' : 'tắt'}${s?.pendingCount?.() ? `, ${s.pendingCount()} mục chờ` : ''}`);
        st.l.slice(-SHOWN).reverse().forEach(x => l.push(`${when(x.at)}${x.n > 1 ? ` (${x.n} lần)` : ''} ${x.m}`));
        if (voice) l.push('Nhật ký micrô: ' + root.ThuKyVoice.diaryText().split('\n').slice(1).slice(-25).join(' | '));
        return l.join('\n');
    }
    async function copy(t) { try { await navigator.clipboard.writeText(t); return true; } catch (e) { return false; } }
    function open({ voice = false } = {}) {
        root.ThuKyVoice?.end?.(); const U = root.ThuKyPlanner.ui, box = U.sheet('Báo lỗi / Góp ý'), who = settings.userTitle || 'Sếp', tech = info(voice);
        const ta = document.createElement('textarea'); ta.id = 'rp-text'; ta.rows = 4; ta.maxLength = MAX_TEXT; ta.placeholder = 'Ví dụ: bấm Lưu mà không thấy gì xảy ra'; ta.setAttribute('aria-label', 'Mô tả lỗi'); ta.value = st.draft || '';
        const p = document.createElement('p'); p.textContent = `${who} đang làm gì thì bị lỗi, hoặc muốn em có thêm gì ạ?`; p.style.margin = '0 0 8px';
        const warn = document.createElement('div'); warn.className = 'pl-warn'; warn.textContent = 'Đừng ghi tên khách hàng, số tài khoản, mật khẩu hay khóa API.';
        const lab = document.createElement('label'); lab.style.cssText = 'display:flex;gap:10px;align-items:center;min-height:44px;font-weight:700'; const cb = document.createElement('input'); cb.type = 'checkbox'; cb.id = 'rp-tech'; cb.checked = true; lab.append(cb, 'Gửi kèm thông tin kỹ thuật');
        const d = document.createElement('details'), sm = document.createElement('summary'), pre = document.createElement('div'); sm.textContent = 'Xem đúng những gì sẽ gửi'; sm.style.cssText = 'cursor:pointer;min-height:36px;font-size:14px'; pre.id = 'rp-info'; pre.textContent = tech; pre.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;font-size:12.5px;line-height:1.5;opacity:.85'; d.append(sm, pre);
        box.append(p, ta, warn, lab, d); ta.oninput = () => { st.draft = ta.value; save(); };
        let sure = false; const all = () => `[Báo lỗi Orion] ${ta.value.trim()}${cb.checked ? '\n\n' + tech : ''}`;
        const ready = () => {
            if (!ta.value.trim()) { showToast(`${who} ghi giúp em một câu là bị gì ạ.`, 'info'); ta.focus(); return false; }
            if (!sure && root.ThuKyCore.isSensitive(ta.value)) { sure = true; showToast('Câu này có vẻ có dữ liệu khách hàng. Sửa lại, hoặc bấm lần nữa để vẫn gửi.', 'info'); return false; }
            return true;
        };
        const done = m => { delete st.draft; save(); root.ThuKyPlanner.closeSheet(); showToast(m, 'success'); };
        const copied = async () => await copy(all()) ? done(FORM.url ? 'Đã chép báo lỗi.' : 'Đã chép báo lỗi. Dán vào Zalo gửi cho người đưa app giúp em.') : showToast('Máy không cho chép tự động.', 'info');
        const send = async () => {
            if (!ready()) return;
            if (FORM.url) {
                if (navigator.onLine === false) return showToast('Đang mất mạng. Em giữ lại lời góp ý, có mạng thì bấm Gửi lại ạ.', 'info');
                const w = root.open(link(FORM, ta.value.trim(), cb.checked ? tech : ''), '_blank'); if (!w) return copied(); try { w.opener = null; } catch (e) { /* bỏ qua */ }
                return done('Em đã điền sẵn. Bấm Gửi ở trang vừa mở là xong ạ.');
            }
            if (!navigator.share) return copied();
            try { await navigator.share({ text: all() }); done('Cảm ơn, em ghi nhận ạ.'); } catch (e) { if (e.name !== 'AbortError') copied(); }
        };
        U.acts(box, U.btn('Gửi', send, 'p'), U.btn('Chép', () => ready() && copied()));
    }
    function handleLocal(f) { if (!wants(f)) return null; open(); return { opened: true }; }
    root.ThuKyReport = { ...api, FORM, note, info, open, handleLocal, clear: () => { st = { l: [] }; save(); } };
})(typeof window !== 'undefined' ? window : globalThis);
