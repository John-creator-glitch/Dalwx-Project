// Order requests from the website bucket. HONEST DESIGN: no online payment is taken. The visitor sends what they want
// (size, colour, quantity), the server re-prices every line from the catalogue (client prices are never trusted),
// stores it as a lead with an `order` block, and staff confirm price, stock and delivery before anything ships.
import { HttpError } from './errors.js';

export const PAYMENTS = ['cash_on_delivery', 'bank_transfer'];
export const PAYMENT_LABEL = { cash_on_delivery: 'Cash on delivery', bank_transfer: 'Bank transfer after we confirm' };
const money = (n, cur = 'USD') => `${cur === 'USD' ? '$' : `${cur} `}${n.toFixed(2)}`;
const bad = (m) => new HttpError(400, 'ORDER_INVALID', m);

export const colorsOf = (p) => (Array.isArray(p.colors) && p.colors.length ? p.colors : p.colorName ? [{ name: p.colorName, hex: p.colorHex }] : []);

/** order: parsed input { items:[{productId,size,color,quantity}], address, city, postcode, payment }. catalogue: all product records. */
export function resolveOrder(order, catalogue) {
  const byId = new Map(catalogue.map((p) => [p.id, p]));
  const items = order.items.map((it) => {
    const p = byId.get(it.productId);
    if (!p || !p.isActive) throw bad('One of the pieces in your bucket is no longer available. Please remove it and try again.');
    if (!p.inStock) throw bad(`${p.name} is out of stock right now.`);
    const sizes = p.sizes ?? [];
    if (sizes.length > 1 && !it.size) throw bad(`Choose a size for ${p.name}.`);
    if (it.size && sizes.length && !sizes.includes(it.size)) throw bad(`Size ${it.size} is not available for ${p.name}.`);
    const colors = colorsOf(p);
    if (colors.length > 1 && !it.color) throw bad(`Choose a colour for ${p.name}.`);
    if (it.color && colors.length && !colors.some((c) => c.name === it.color)) throw bad(`Colour ${it.color} is not available for ${p.name}.`);
    const unitPrice = Number(p.price) || 0;
    return { productId: p.id, name: p.name, size: it.size, color: it.color ?? (colors.length === 1 ? colors[0].name : undefined), quantity: it.quantity,
      unitPrice, currency: p.currency || 'USD', lineTotal: Math.round(unitPrice * it.quantity * 100) / 100, image: p.images?.[0] };
  });
  const currency = items[0].currency;
  if (items.some((i) => i.currency !== currency)) throw bad('Mixed currencies in one order are not supported.');
  const subtotal = Math.round(items.reduce((s, i) => s + i.lineTotal, 0) * 100) / 100;
  return { items, subtotal, currency, priceOnRequest: items.some((i) => !i.unitPrice), address: order.address, city: order.city, postcode: order.postcode, payment: order.payment, status: 'requested' };
}

export const orderQuantity = (o) => o.items.reduce((s, i) => s + i.quantity, 0);
export const orderLine = (i) => `${i.quantity} x ${i.name}${i.size || i.color ? ` (${[i.size && `size ${i.size}`, i.color].filter(Boolean).join(', ')})` : ''}${i.unitPrice ? ` = ${money(i.lineTotal, i.currency)}` : ' = price to be confirmed'}`;

export function orderMessage(o, note) {
  return [`ORDER REQUEST (no payment taken online)`, ...o.items.map((i) => `- ${orderLine(i)}`),
    o.priceOnRequest ? 'Total: to be confirmed by our team' : `Items total: ${money(o.subtotal, o.currency)} (delivery not included)`,
    `Deliver to: ${[o.address, o.city, o.postcode].filter(Boolean).join(', ')}`, `Payment: ${PAYMENT_LABEL[o.payment]}`, note ? `Customer note: ${note}` : ''].filter(Boolean).join('\n');
}
