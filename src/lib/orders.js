import { fmtDate } from './util.js'

// Orders and memos come from sisterandsewn.com through shopify-sync. Every status here is what Shopify
// recorded, including the carrier's tracking (in transit, delivered). Nothing is guessed.

// Every line of every order, each with its order and the shipments that carry it.
export function orderLines(orders) {
  const out = []
  for (const o of orders || []) {
    for (const l of o.shop_order_lines || []) {
      const ships = (o.shop_shipments || []).filter((s) => (s.line_ids || []).includes(l.id))
      out.push({ ...l, order: o, ships })
    }
  }
  return out.sort((a, b) => b.order.placed_at.localeCompare(a.order.placed_at))
}

// The newest shipment for a line, delivered ones first.
const mainShip = (ships) => ships.slice().sort((a, b) => (b.delivered_at ? 1 : 0) - (a.delivered_at ? 1 : 0) || String(b.shipped_at).localeCompare(String(a.shipped_at)))[0]

// { step: 'ordered' | 'shipped' | 'delivered' | 'cancelled', label, date, ship }
export function lineStatus(line) {
  const memo = line.is_memo
  if (line.order.cancelled_at) return { step: 'cancelled', label: 'Cancelled', date: line.order.cancelled_at }
  if (memo && line.arrived_at) return { step: 'delivered', label: `Arrived ${fmtDate(line.arrived_at)}`, date: line.arrived_at }
  const ship = mainShip(line.ships || [])
  if (ship?.delivered_at) return { step: 'delivered', label: `${memo ? 'Arrived' : 'Delivered'} ${fmtDate(ship.delivered_at)}`, date: ship.delivered_at, ship }
  if (ship) {
    const eta = ship.estimated_at ? `, expected ${fmtDate(ship.estimated_at)}` : ''
    return { step: 'shipped', label: `On its way${eta}`, date: ship.in_transit_at || ship.shipped_at, ship }
  }
  // A whole order marked fulfilled with no shipment record (for example, picked up in the studio).
  if (['FULFILLED', 'FULFILLMENT_NOT_REQUIRED'].includes(line.order.fulfillment_status)) return { step: 'delivered', label: 'Complete', date: line.order.updated_at }
  return { step: 'ordered', label: `${memo ? 'Requested' : 'Ordered'} ${fmtDate(line.order.placed_at)}`, date: line.order.placed_at }
}

export const lineName = (l) => [String(l.title).replace(/\s*-\s*(Fabric|Wallpaper)$/, ''), l.variant_title && l.variant_title !== 'Default Title' ? String(l.variant_title).replace(/\s*\/\s*Sample$/i, '').replace(/^Sample$/i, '') : '']
  .filter(Boolean).join(', ')

export const trackLabel = (ship) => ship?.carrier ? `Track with ${ship.carrier}` : 'Track the parcel'
