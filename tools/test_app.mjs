#!/usr/bin/env node
// Chạy các bài thử trên khung iPhone giả, lần lượt. Cần: npm install và Chrome.
// Chrome ở chỗ khác thì đặt CHROME=/đường/dẫn. Chạy một bài: npm run test:app -- v51
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
const env = { ...process.env };
if (!env.CHROME) env.CHROME = ['/usr/bin/google-chrome', '/usr/bin/chromium', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(f => fs.existsSync(f)) || '';
if (!env.CHROME) { console.error('Không tìm thấy Chrome. Đặt biến CHROME trỏ tới file chạy.'); process.exit(1); }
const list = process.argv[2] ? process.argv.slice(2) : ['ui', 'v4', 'v41', 'v50', 'v51', 'iphone']; let bad = 0;   // "ear" cần file giọng mẫu, chạy riêng với SAY=…
for (const t of list) {
    const r = spawnSync(process.execPath, [`tests/${t}.manual.js`], { env, encoding: 'utf8', timeout: 420e3 }), out = (r.stdout || '') + (r.stderr || '');
    if (r.status !== 0) { bad++; console.log(`HỎNG  ${t}\n${out.split('\n').filter(l => /HỎNG|LỖI|Error/.test(l)).join('\n') || out.slice(-1500)}`); } else console.log(`ĐẠT   ${t} (${(out.match(/ĐẠT  /g) || []).length} mục)`);
}
process.exit(bad ? 1 : 0);
