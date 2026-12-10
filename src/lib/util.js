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

// Trade pricing, matching sisterandsewn.com: 20% off Sister & Sewn fabric and wallpaper;
// 10% off Trade Exchange pieces and ready-to-ship pillows; Haines Collection is ordered by quote; partner listings carry no trade discount.
// Only approved trade members can open the Studio, so the trade price is shown to them.
export function tradeTerms(item) {
  if (item.src === 'partner') return { kind: 'none' }
  if (item.src === 'catalog' && /haines/i.test(String(item.maker || ''))) return { kind: 'quote' }
  if (item.price == null || item.price === '') return { kind: 'none' }
  const pct = item.src === 'catalog' ? 20 : 10
  return { kind: 'price', pct, trade: Math.round(Number(item.price) * (100 - pct)) / 100 }
}
// Trade Exchange pieces sold by the yard carry the sold-by-the-yard tag; the price is per yard.
export const byTheYard = (item) => /(^|; )sold-by-the-yard(;|$)/.test(item.tags || '')

export function priceUnit(item) {
  if (item.src === 'catalog') return item.type === 'Wallpaper' ? ' / linear yd' : ' / yd'
  if (item.src === 'exchange' && byTheYard(item)) return ' / yd'
  if (item.src === 'exchange' && item.category !== 'pillow' && Number(item.yards) > 0) return ` for ${fmtYards(item.yards)} yd`
  return ''
}

// "5.75" -> "5¾", "2" -> "2"
export function fmtYards(y) {
  const n = Number(y); const whole = Math.floor(n); const f = Math.round((n - whole) * 4) / 4
  const frac = { 0.25: '¼', 0.5: '½', 0.75: '¾' }[f] || ''
  return frac ? `${whole || ''}${frac}` : String(Math.round(n * 100) / 100)
}

// A whole Exchange piece priced for its full length: the per-yard equivalent, for comparing.
export function perYard(item, amount) {
  if (item.src !== 'exchange' || byTheYard(item) || item.category === 'pillow') return null
  const y = Number(item.yards)
  return y > 1 ? Number(amount) / y : null
}
