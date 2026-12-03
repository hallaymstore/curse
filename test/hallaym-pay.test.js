'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

// Tests use fake credentials and mocked HTTP; no real-money gateway calls.
process.env.HALLAYM_PAY_API_KEY = 'unit-test-key';
process.env.HALLAYM_PAY_PROJECT_ID = 'unit-test-project';
process.env.HALLAYM_PAY_URL = 'https://pay.hallaym.com';

const pay = require('../hallaym-pay');
const sample = {
  id: '507f1f77bcf86cd799439011',
  project_id: 'unit-test-project',
  order_id: 'COURSE-abc123',
  base_amount: 20000,
  amount: 20017,
  status: 'pending',
  checkout_url: 'https://pay.hallaym.com/checkout/507f1f77bcf86cd799439011'
};

test('only a matching verified gateway payment is accepted', () => {
  assert.ok(pay.identityMatches(sample, { id: sample.id, orderId: sample.order_id, amount: 20000 }));
  assert.equal(pay.identityMatches({ ...sample, project_id: 'another-project' }, { orderId: sample.order_id, amount: 20000 }), false);
  assert.equal(pay.identityMatches({ ...sample, base_amount: 19000 }, { orderId: sample.order_id, amount: 20000 }), false);
  assert.equal(pay.identityMatches({ ...sample, id: 'different' }, { id: sample.id }), false);
  assert.equal(pay.identityMatches({ ...sample, order_id: 'another-order' }, { orderId: sample.order_id }), false);
});

test('checkout links must use the trusted HTTPS gateway origin', () => {
  assert.equal(pay.checkoutUrl(sample.checkout_url), sample.checkout_url);
  assert.equal(pay.checkoutUrl('http://pay.hallaym.com/checkout/123'), '');
  assert.equal(pay.checkoutUrl('https://pay.hallaym.com.evil.test/checkout/123'), '');
  assert.equal(pay.checkoutUrl('javascript:alert(1)'), '');
  assert.equal(pay.checkoutUrl('/checkout/123'), '');
});

test('create sends stable order id with Bearer key and returns verified checkout', async () => {
  const original = global.fetch;
  const captured = [];
  global.fetch = async (url, options) => {
    captured.push({ url: String(url), options });
    return { ok: true, json: async () => ({ ...sample }) };
  };
  try {
    const p = await pay.create('COURSE-abc123', 20000);
    assert.equal(p.id, sample.id);
    assert.equal(captured.length, 1);
    assert.equal(captured[0].url, 'https://pay.hallaym.com/api/v1/payments/create');
    assert.equal(captured[0].options.headers.Authorization, 'Bearer unit-test-key');
    assert.deepEqual(JSON.parse(captured[0].options.body), { order_id: 'COURSE-abc123', amount: 20000 });
  } finally { global.fetch = original; }
});

test('create rejects a provider response with wrong project or amount', async () => {
  const original = global.fetch;
  global.fetch = async () => ({
    ok: true, json: async () => ({ ...sample, base_amount: 30000 })
  });
  try {
    await assert.rejects(() => pay.create('COURSE-abc123', 20000), /mos emas/);
  } finally { global.fetch = original; }
});

test('never calls gateway for invalid payments', async () => {
  await assert.rejects(() => pay.create('COURSE-abc123', 999), /minimal/);
  await assert.rejects(() => pay.create('bad order id', 20000), /noto‘g‘ri/);
});
