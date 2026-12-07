export const fmtDate = (d) =>
  new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

export const money = (n, currency = 'USD') =>
  n == null || n === '' ? '' : Number(n).toLocaleString(undefined, { style: 'currency', currency, maximumFractionDigits: 2 })

// "3-4 Weeks" -> 4 (the upper end, so order-by dates are safe)
export function leadWeeks(lead) {
  const m = String(lead || '').match(/(\d+)\s*(?:-|to)?\s*(\d+)?\s*week/i)
  return m ? Number(m[2] || m[1]) : null
}

// Order-by date: install date minus lead time minus one week for shipping and the workroom.
export function orderBy(installDate, lead) {
  const w = leadWeeks(lead)
  if (!installDate || !w) return null
  const [y, mo, d] = installDate.split('-').map(Number)
  const dt = new Date(y, mo - 1, d)
  dt.setDate(dt.getDate() - w * 7 - 7)
  return dt
}

export const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d }

export const itemKind = (id) => (id?.startsWith('e') ? 'exchange' : id?.includes(':') ? 'partner' : 'catalog')

// Small CSV parser that handles quoted fields with commas, quotes and newlines.
export function parseCSV(text) {
  const rows = []; let row = []; let f = ''; let q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) {
      if (c === '"' && text[i + 1] === '"') { f += '"'; i++ } else if (c === '"') q = false; else f += c
    } else if (c === '"') q = true
    else if (c === ',') { row.push(f); f = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = '' }
    else f += c
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row) }
  const [head, ...body] = rows.filter((r) => r.some((x) => x !== ''))
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), r[i] ?? ''])))
}

// Trade pricing, matching sisterandsewn.com: 20% off Sister & Sewn fabric, wallpaper and ready-to-ship pillows;
// 10% off Trade Exchange pieces; Haines Collection is ordered by quote; partner listings carry no trade discount.
// Only approved trade members can open the Studio, so the trade price is shown to them.
export function tradeTerms(item) {
  if (item.src === 'partner') return { kind: 'none' }
  if (item.src === 'catalog' && /haines/i.test(String(item.maker || ''))) return { kind: 'quote' }
  if (item.price == null || item.price === '') return { kind: 'none' }
  const pct = item.src === 'catalog' || item.category === 'pillow' ? 20 : 10
  return { kind: 'price', pct, trade: Math.round(Number(item.price) * (100 - pct)) / 100 }
}
export function priceUnit(item) {
  if (item.src !== 'catalog') return ''
  return item.type === 'Wallpaper' ? ' / linear yd' : ' / yd'
}
