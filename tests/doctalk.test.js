const test = require('node:test'), assert = require('node:assert'), T = require('../js/doctalk.js');
const P = [{ t: 'Khách hàng trả nợ trước hạn chịu phí bằng 2% số tiền trả trước, tối đa 5.000.000 đồng.', title: 'Quy định 2026', p: 3 }, { t: 'Nợ quá hạn chịu 150% lãi suất, tức 7,5% một năm.', title: 'Quy định 2026', p: 4 }];
test('giữ nguồn có thật, bỏ nguồn bịa', () => {
    const r = T.check('Phí là 2% [1]. Quá hạn chịu 150% [2, 7].\n- Xem thêm [đoạn 2] và [9].', P); assert.deepEqual(r.cites, [1, 2]); assert.equal(r.text, 'Phí là 2% [1]. Quá hạn chịu 150% [2].\n- Xem thêm [2] và.'); assert.deepEqual(r.odd, []);
    assert.deepEqual(T.check('Không có nguồn nào.', P).cites, []); assert.deepEqual(T.check(null, P).cites, []);
});
test('con số lạ thì báo', () => {
    assert.deepEqual(T.check('Phí là 3% [1].', P).odd, ['3']); assert.deepEqual(T.check('Tối đa 5,000,000 đồng, 7.5% [1][2].', P).odd, [], 'khác dấu chấm phẩy vẫn là một số');
    assert.deepEqual(T.check('Vay 90 triệu thì phí 2% [1].', P, 'Vay 90 triệu trả sớm?').odd, [], 'số trong câu hỏi'); assert.deepEqual(T.check('1. Phí 2% [1]\n2. Quá hạn 150% [2]', P).odd, [], 'số thứ tự dòng'); assert.deepEqual(T.check('Trang 3, bản 2026 [1]', P).odd, []);
});
test('chọn đoạn: đoạn khớp, đoạn kề, đúng thứ tự, không quá dài', () => {
    const D = { a: Array.from({ length: 9 }, (_, i) => ({ t: 'a' + i })), b: [{ t: 'b0' }, { t: 'b1' }] }, f = (s, m) => T.pack(s, id => D[id], m).map(x => x.t).join(' ');
    assert.equal(f([{ id: 'a', k: 5 }]), 'a4 a5 a6'); assert.equal(f([{ id: 'b', k: 1 }, { id: 'a', k: 0 }]), 'b0 b1 a0 a1'); assert.equal(f([{ id: 'a', k: 5 }, { id: 'a', k: 2 }], 4), 'a2 a5'); assert.equal(f([{ id: 'x', k: 0 }]), ''); assert.equal(f([]), '');
});
