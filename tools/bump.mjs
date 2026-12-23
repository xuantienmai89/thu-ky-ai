#!/usr/bin/env node
// Tăng phiên bản ở mọi chỗ. Chạy: npm run bump -- 5.1.1
import fs from 'node:fs';
const v = process.argv[2]; if (!/^\d+\.\d+\.\d+$/.test(v || '')) { console.error('Cần số phiên bản, ví dụ: npm run bump -- 5.1.1'); process.exit(1); }
const short = v.replace(/\.0$/, '');
let h = fs.readFileSync('index.html', 'utf8'); const old = h.match(/js\/core\.js\?v=([\d.]+)/)[1];
h = h.replaceAll(`?v=${old}`, `?v=${v}`).replace(/(<span class="[^"]*">)v[\d.]+(<\/span>)/, `$1v${short}$2`); fs.writeFileSync('index.html', h);
const p = 'js/voice.js'; fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/Orion v[\d.]+ \|/, `Orion v${short} |`));
console.log(`${old} → ${v}. Nhớ thêm mục "Có gì mới ở v${short}" vào README.md`);
