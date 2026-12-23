#!/usr/bin/env node
/* Tự gắn ?v= cho các file trong js/ và css/ theo nội dung file (8 ký tự đầu của SHA-256).
 * File đổi thì ?v= đổi theo, iPhone sẽ tải bản mới thay vì dùng mãi bản đã lưu.
 *
 *   node tools/bump-versions.js          sửa ?v= cho đúng
 *   node tools/bump-versions.js --check  chỉ kiểm tra; sai thì báo và thoát mã 1 (dùng trong CI)
 *
 * Quét index.html và js/*.js. Vì js/ear.js trỏ tới js/ear-worklet.js, đổi worklet làm ear.js đổi,
 * kéo theo index.html đổi: script lặp tới khi không còn gì thay đổi.
 */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const REF = /((?:js|css)\/[\w.\/-]+\.(?:js|css))\?v=([\w.-]+)/g;

function sources() {
    const js = fs.readdirSync(path.join(ROOT, 'js')).filter(f => f.endsWith('.js')).map(f => 'js/' + f);
    return ['index.html', ...js];
}
const hashOf = text => crypto.createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex').slice(0, 8);

/** Trả về { files: {tên: nội dung mới}, changes: [{file, ref, from, to}] } mà không ghi xuống đĩa */
function plan() {
    const files = {}; for (const f of sources()) files[f] = fs.readFileSync(path.join(ROOT, f), 'utf8');
    const read = f => f in files ? files[f] : fs.readFileSync(path.join(ROOT, f), 'utf8');
    const changes = [];
    for (let round = 0; round < 10; round++) {
        let moved = false;
        for (const f of Object.keys(files)) {
            const next = files[f].replace(REF, (all, ref, from) => {
                if (!fs.existsSync(path.join(ROOT, ref))) throw new Error(`${f} trỏ tới ${ref} nhưng không có file này`);
                const to = hashOf(read(ref));
                if (to !== from) { changes.push({ file: f, ref, from, to }); moved = true; }
                return `${ref}?v=${to}`;
            });
            files[f] = next;
        }
        if (!moved) return { files, changes };
    }
    throw new Error('?v= không ổn định sau 10 vòng (có file trỏ vòng tròn?)');
}

function run(check) {
    const { files, changes } = plan();
    if (!changes.length) { console.log('?v= đã khớp với nội dung file.'); return 0; }
    const seen = new Set();
    for (const c of changes) { const k = c.file + ' ' + c.ref; if (seen.has(k)) continue; seen.add(k); console.log(`${c.file}: ${c.ref} ?v=${c.from} → ${files[c.file].match(new RegExp(c.ref.replace(/[.\/]/g, '\\$&') + '\\?v=(\\w+)'))[1]}`); }
    if (check) { console.log('\n?v= chưa khớp. Chạy: node tools/bump-versions.js'); return 1; }
    for (const f of Object.keys(files)) { const p = path.join(ROOT, f); if (fs.readFileSync(p, 'utf8') !== files[f]) fs.writeFileSync(p, files[f]); }
    console.log('\nĐã cập nhật ?v=.'); return 0;
}

if (require.main === module) process.exit(run(process.argv.includes('--check')));
module.exports = { plan, hashOf };
