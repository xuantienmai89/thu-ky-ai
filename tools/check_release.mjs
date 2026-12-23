#!/usr/bin/env node
// Kiểm tra trước khi phát hành, không cần cài gói. Thoát mã 1 nếu có lỗi.
import fs from 'node:fs';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
const read = f => fs.readFileSync(f, 'utf8'), fails = [], check = (ok, good, bad) => { console.log(`${ok ? 'ĐẠT  ' : 'HỎNG '} ${ok ? good : bad}`); if (!ok) fails.push(bad); };
const h = read('index.html'), v = (h.match(/js\/core\.js\?v=([\d.]+)/) || [])[1] || '', short = v.replace(/\.0$/, '');
const own = [...h.matchAll(/(?:src|href)="((?:js|css)\/(?!vendor)[^"?]+)(?:\?v=([\d.]+))?"/g)];
check(v && own.every(m => m[2] === v), `Mọi file js, css cùng phiên bản ${v}`, `Lệch ?v=: ${own.filter(m => m[2] !== v).map(m => m[1]).join(', ')}. Chạy npm run bump`);
check(h.includes(`>v${short}</span>`), `Nhãn trong Cài đặt là v${short}`, `Nhãn trong Cài đặt không phải v${short}`);
check(read('js/voice.js').includes(`Orion v${short} |`), 'Nhật ký lỗi ghi đúng phiên bản', 'Nhật ký lỗi trong js/voice.js ghi sai phiên bản');
check(read('README.md').includes(`## Có gì mới ở v${short}`), 'README có mục phiên bản này', `README thiếu mục "Có gì mới ở v${short}"`);
const lost = own.map(m => m[1]).concat([...h.matchAll(/data-lazy="([^"]+)"/g)].flatMap(m => m[1].split(' ').map(x => x.split('?')[0]))).filter(f => !fs.existsSync(f));
check(!lost.length, 'Mọi file được gọi đều có thật', 'Thiếu file: ' + lost.join(', '));
const bad = []; for (const f of ['sw.js', ...fs.readdirSync('js').filter(x => x.endsWith('.js')).map(x => 'js/' + x)]) try { new vm.Script(read(f), { filename: f }); } catch (e) { bad.push(`${f}: ${e.message}`); }
[...h.matchAll(/<script(?![^>]*\b(?:src|type))[^>]*>([\s\S]*?)<\/script>/g)].forEach((m, i) => { try { new vm.Script(m[1]); } catch (e) { bad.push(`index.html khối ${i + 1}: ${e.message}`); } });
check(!bad.length, 'Mã đúng cú pháp', bad.join(' | '));
// Kho này công khai: không để lọt khóa bí mật
const leak = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n').filter(f => /\.(?:js|mjs|html|md|json|yml|css|txt)$/.test(f) && fs.existsSync(f)).filter(f => /AIza[\w-]{30,}|GOCSPX-[\w-]{10,}|\bsk-[\w-]{24,}|gh[pousr]_\w{30,}/.test(read(f)));
check(!leak.length, 'Không thấy khóa bí mật', 'CÓ KHÓA BÍ MẬT trong: ' + leak.join(', '));
process.exit(fails.length ? 1 : 0);
