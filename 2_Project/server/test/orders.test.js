// Order requests from the bucket: server re-prices from the catalogue and validates size/colour/stock (no express needed).
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveOrder, orderMessage, orderQuantity } from '../src/orderService.js';
import { publicLeadSchema } from '../src/schemas.js';

const cat = [
  { id: 'a', name: 'Suede Trucker Jacket', price: 189, currency: 'USD', isActive: true, inStock: true, sizes: ['S', 'M'], colors: [{ name: 'Tobacco', hex: '#8a5230' }, { name: 'Black', hex: '#1c1c1f' }], images: ['/x.jpg'] },
  { id: 'b', name: 'Rib Beanie', price: 9, currency: 'USD', isActive: true, inStock: true, sizes: ['One size'], colorName: 'Black', colorHex: '#1c1c1f', images: [] },
  { id: 'c', name: 'Gone', price: 5, currency: 'USD', isActive: false, inStock: true, sizes: [] },
  { id: 'd', name: 'Sold Out', price: 5, currency: 'USD', isActive: true, inStock: false, sizes: [] },
];
const base = { address: '12 Mall Road', city: 'Lahore', payment: 'cash_on_delivery' };

test('prices come from the catalogue, never from the client; totals add up', () => {
  const o = resolveOrder({ ...base, items: [{ productId: 'a', size: 'M', color: 'Tobacco', quantity: 2, unitPrice: 1 }, { productId: 'b', quantity: 3 }] }, cat);
  assert.equal(o.items[0].lineTotal, 378); assert.equal(o.items[1].lineTotal, 27); assert.equal(o.subtotal, 405);
  assert.equal(o.items[1].color, 'Black', 'single colour is filled in'); assert.equal(orderQuantity(o), 5);
  assert.match(orderMessage(o, 'gift'), /2 x Suede Trucker Jacket \(size M, Tobacco\) = \$378\.00[\s\S]*Customer note: gift/);
});
test('missing or wrong size/colour, unknown, inactive and sold-out pieces are refused', () => {
  const bad = (items, re) => assert.throws(() => resolveOrder({ ...base, items }, cat), re);
  bad([{ productId: 'a', color: 'Tobacco', quantity: 1 }], /Choose a size/);
  bad([{ productId: 'a', size: 'M', quantity: 1 }], /Choose a colour/);
  bad([{ productId: 'a', size: 'XXL', color: 'Tobacco', quantity: 1 }], /not available/);
  bad([{ productId: 'a', size: 'M', color: 'Pink', quantity: 1 }], /Colour Pink/);
  bad([{ productId: 'zzz', quantity: 1 }], /no longer available/);
  bad([{ productId: 'c', quantity: 1 }], /no longer available/);
  bad([{ productId: 'd', quantity: 1 }], /out of stock/);
});
test('schema: an order needs phone and country, a real payment choice, and sane quantities', () => {
  const lead = { name: 'Ali Raza', email: 'ali@example.com', message: 'Order request', consentProcessing: true, order: { ...base, items: [{ productId: 'a', size: 'M', color: 'Black', quantity: 1 }] } };
  assert.equal(publicLeadSchema.safeParse(lead).success, false, 'phone and country missing');
  const ok = publicLeadSchema.safeParse({ ...lead, phone: '03001234567', country: 'Pakistan' });
  assert.equal(ok.success, true);
  for (const o of [{ ...lead.order, payment: 'card' }, { ...lead.order, items: [] }, { ...lead.order, items: [{ productId: 'a', quantity: 0 }] }, { ...lead.order, address: 'x' }])
    assert.equal(publicLeadSchema.safeParse({ ...lead, phone: '0300123', country: 'PK', order: o }).success, false);
  assert.equal(publicLeadSchema.safeParse({ ...lead, phone: '0300123', country: 'PK', consentProcessing: false }).success, false);
});
