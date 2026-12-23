const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const { plan } = require('../tools/bump-versions.js');
test('?v= khớp với nội dung file (sai thì chạy: node tools/bump-versions.js)', () => {
    assert.deepEqual(plan().changes.map(c => `${c.file}: ${c.ref}`), []);
});
test('mọi file js/ và css/ trong index.html đều có ?v= (trừ vendor, tên đã mang số bản)', () => {
    const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
    const bare = [...html.matchAll(/(?:src|href)="((?:js|css)\/[^"]+)"/g)].map(m => m[1]).filter(u => !u.startsWith('js/vendor/') && !/\?v=[0-9a-f]{8}$/.test(u));
    assert.deepEqual(bare, []);
});
