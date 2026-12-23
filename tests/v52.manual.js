const { chromium } = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), U = 'http://localhost:8130/index.html'; let fails = 0;
const ok = (c, m) => { console.log((c ? 'ĐẠT   ' : 'HỎNG  ') + m); if (!c) fails++; };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
const V = (name, extra) => ({ name, voiceURI: 'uri:' + name, lang: 'vi-VN', localService: true, ...extra });
// Loa giả: nhớ giọng của từng câu; __voices là các giọng có trên máy
const FAKE = list => {
    const w = window, t = new EventTarget(); w.__voices = list; w.__said = []; let tm;
    Object.assign(t, { speak(u) { if (u.volume === 0) return; w.__said.push(u.voice?.voiceURI || ''); u.onstart?.(); tm = setTimeout(() => u.onend?.(), 20); }, cancel() { clearTimeout(tm); }, getVoices: () => w.__voices });
    Object.defineProperty(w, 'speechSynthesis', { value: t }); w.SpeechSynthesisUtterance = function (x) { this.text = x; };
};
(async () => {
    await new Promise(r => srv.listen(8130, r));
    const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] }), errs = [];
    async function open(list) {
        const ctx = await b.newContext({ reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width: 390, height: 844 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' }); await ctx.addInitScript(() => localStorage.setItem('thuky_scout', '{"pause":true}'));
        await ctx.route(u => !u.href.startsWith('http://localhost:8130'), rt => rt.abort()); await ctx.addInitScript(FAKE, list);
        const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(U); await p.waitForTimeout(400);
        p.opts = () => p.$$eval('#set-voice option', o => o.map(x => x.textContent));
        p.said = async () => { await p.waitForFunction(() => __said.length); return p.evaluate(() => __said.splice(0)); };
        p.config = () => p.evaluate(() => openSettingsModal()); p.save = async () => { await p.evaluate(() => saveSettingsModal()); await p.waitForTimeout(200); };
        return p;
    }
    let p = await open([{ name: 'Samantha', voiceURI: 'uri:Sam', lang: 'en-US' }, V('Linh'), V('Linh (Enhanced)'), V('Nam Minh', { localService: false }), V('Việt', { voiceURI: 'v1', lang: 'vi_VN' }), V('Việt', { voiceURI: 'v2', lang: 'vi_VN' })]);
    await p.config();
    ok(JSON.stringify(await p.opts()) === JSON.stringify(['Để Orion tự chọn', 'Linh', 'Linh (nâng cao)', 'Nam Minh (đọc qua mạng)', 'Việt', 'Việt 2']), 'chỉ liệt kê giọng Việt, tên không trùng: ' + (await p.opts()).join(', '));
    await p.evaluate(() => speakText('Dạ')); ok((await p.said())[0] === 'uri:Linh (Enhanced)', 'chưa chọn thì tự lấy bản nâng cao');
    await p.selectOption('#set-voice', 'v2'); await p.locator('#set-voice').scrollIntoViewIfNeeded(); await p.screenshot({ path: '/tmp/v52_voice.png' });
    await p.click('text=Nghe thử'); ok((await p.said()).every(x => x === 'v2'), 'Nghe thử dùng giọng đang chọn, chưa cần lưu');
    await p.evaluate(() => { speechSynthesis.cancel(); __said = []; speakText('Dạ'); }); ok((await p.said())[0] === 'uri:Linh (Enhanced)', 'chưa lưu thì giọng cũ vẫn giữ');
    await p.save(); await p.reload(); await p.waitForTimeout(400); await p.evaluate(() => speakText('Dạ')); ok((await p.said())[0] === 'v2', 'lưu rồi mở lại app vẫn đúng giọng');
    await p.evaluate(() => { window.__v = __voices; __voices = []; }); await p.config(); ok(await p.inputValue('#set-voice') === 'v2' && /máy chưa thấy/.test((await p.opts()).join()), 'danh sách giọng tới trễ: không mất lựa chọn');
    await p.evaluate(() => { __voices = __v; speechSynthesis.dispatchEvent(new Event('voiceschanged')); }); ok(await p.inputValue('#set-voice') === 'v2' && (await p.opts()).length === 6, 'có danh sách thì vẽ lại');
    await p.evaluate(() => { __voices = __v.filter(v => v.voiceURI !== 'v2'); speakText('Dạ'); }); ok((await p.said())[0] === 'uri:Linh (Enhanced)', 'giọng đã chọn bị gỡ khỏi máy: vẫn đọc được');
    await p.selectOption('#set-voice', ''); await p.save(); ok(await p.evaluate(() => localStorage.getItem('thuky_voice')) === null, 'chọn lại "tự chọn"');
    p = await open([]); await p.config(); ok(/chưa có giọng tiếng Việt/.test(await p.innerText('#set-voice-hint')), 'máy không có giọng Việt thì chỉ cách tải');
    ok(!errs.length, 'không lỗi trang ' + errs.join(' | '));
    await b.close(); srv.close(); console.log(fails ? `\n${fails} HỎNG` : '\nTẤT CẢ ĐẠT'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('LỖI', e.message.slice(0, 900)); process.exit(1); });
