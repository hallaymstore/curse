'use strict';

// HallaymPay client: all calls are server-to-server. Never expose the Bearer key to a Mini App.
const API_ORIGIN = String(process.env.HALLAYM_PAY_URL || 'https://pay.hallaym.com').replace(/\/+$/, '');
const PROJECT_ID = String(process.env.HALLAYM_PAY_PROJECT_ID || '').trim();

function enabled() { return Boolean(String(process.env.HALLAYM_PAY_API_KEY || '').trim()); }
function asPayment(value) {
  return value?.payment || value?.data?.payment || value?.data || value;
}
function checkoutUrl(value) {
  if (!value) return '';
  try {
    const url = new URL(String(value));
    if (url.protocol !== 'https:' || url.origin !== new URL(API_ORIGIN).origin) return '';
    return url.toString();
  } catch { return ''; }
}
async function request(path, { method = 'GET', body } = {}) {
  if (!enabled()) throw new Error('HALLAYM_PAY_API_KEY serverda sozlanmagan');
  const root = new URL(API_ORIGIN);
  if (root.protocol !== 'https:') throw new Error('HALLAYM_PAY_URL HTTPS bo‘lishi kerak');
  const response = await fetch(new URL(path, root), {
    method, headers: { Authorization: `Bearer ${process.env.HALLAYM_PAY_API_KEY}`, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(12000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const e = new Error(`HallaymPay HTTP ${response.status}`);
    e.status = response.status;
    throw e;
  }
  const payment = asPayment(data);
  if (!payment || typeof payment !== 'object') throw new Error('HallaymPay javobi noto‘g‘ri');
  return payment;
}
async function create(orderId, amount) {
  const sum = Number(amount);
  if (!Number.isSafeInteger(sum) || sum < 1000) throw new Error('HallaymPay minimal summa 1000 so‘m');
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(String(orderId))) throw new Error('Buyurtma ID noto‘g‘ri');
  const payment = await request('/api/v1/payments/create', { method: 'POST', body: { order_id: orderId, amount: sum } });
  if (!identityMatches(payment, { orderId, amount: sum })) throw new Error('HallaymPay create javobi identifikatorlari mos emas');
  if (!payment.id || !checkoutUrl(payment.checkout_url)) throw new Error('HallaymPay checkout URL qaytmadi');
  return payment;
}
async function get(id) {
  if (!/^[A-Za-z0-9_-]{1,120}$/.test(String(id))) throw new Error('Payment ID noto‘g‘ri');
  return request(`/api/v1/payments/${encodeURIComponent(id)}`);
}
function identityMatches(payment, { id, orderId, amount }) {
  if (!payment || typeof payment !== 'object') return false;
  if (id && String(payment.id) !== String(id)) return false;
  if (orderId && String(payment.order_id) !== String(orderId)) return false;
  if (amount !== undefined && Number(payment.base_amount) !== Number(amount)) return false;
  if (PROJECT_ID && String(payment.project_id) !== PROJECT_ID) return false;
  return true;
}
module.exports = { enabled, create, get, identityMatches, checkoutUrl, API_ORIGIN };
