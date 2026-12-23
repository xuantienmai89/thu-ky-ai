#!/usr/bin/env node
/* Dựng lại bộ biểu tượng app từ chính robot trong js/robot.js. Cần playwright-core và Chrome:
 *   NODE_PATH=... node tools/make-icons.js
 * Ảnh không có nền trong suốt (iPhone tô đen chỗ trong suốt). Bản "maskable" thu nhỏ để Android cắt tròn không mất đầu. */
'use strict';
const { chromium } = require('playwright-core'), fs = require('fs'), path = require('path'), DIR = path.join(__dirname, '..');
const OUT = [['apple-touch-icon', 180, 1.06], ['icon-192', 192, 1.06], ['icon-512', 512, 1.06], ['icon-maskable-512', 512, .84], ['favicon-32', 32, 1.3]], POSE = +(process.env.POSE || 182.10);
(async () => {
    const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] }), p = await b.newPage();
    await p.setContent('<p></p>'); await p.addScriptTag({ path: path.join(DIR, 'js/robot.js') });
    for (const [name, n, zoom] of OUT) {
        const url = await p.evaluate(([n, zoom, time]) => {
            const N = 1536, gl = document.createElement('canvas'); gl.width = gl.height = N; ThuKyRobot.painter(gl)(N, { time, heat: 0, joy: 0 });
            let cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d', { alpha: false }), bg = g.createRadialGradient(N * .5, N * .42, 0, N * .5, N * .42, N * .78);
            bg.addColorStop(0, '#2a94e0'); bg.addColorStop(.5, '#0f5c9c'); bg.addColorStop(1, '#062A47'); g.fillStyle = bg; g.fillRect(0, 0, N, N);
            const w = N * zoom; g.drawImage(gl, (N - w) / 2, zoom > 1.2 ? -N * .04 : N - w + (zoom > 1 ? N * .02 : 0), w, w);
            for (let k = N; k > n;) { const m = Math.max(n, k / 2 | 0), c = document.createElement('canvas'); c.width = c.height = m; const q = c.getContext('2d', { alpha: false }); q.imageSmoothingQuality = 'high'; q.drawImage(cv, 0, 0, m, m); cv = c; k = m; }   // thu nhỏ từng nửa cho mịn
            return cv.toDataURL('image/png');
        }, [n, zoom, POSE]);
        fs.writeFileSync(path.join(DIR, 'icons', name + '.png'), Buffer.from(url.split(',')[1], 'base64'));
    }
    await b.close();
})();
