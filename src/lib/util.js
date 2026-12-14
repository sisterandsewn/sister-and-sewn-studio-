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
// 10% off Exchange pieces and ready-to-ship pillows; Haines Collection is ordered by quote; partner listings carry no trade discount.
// Only approved trade members can open the Studio, so the trade price is shown to them.
export function tradeTerms(item) {
  if (item.src === 'partner') return { kind: 'none' }
  if (item.src === 'catalog' && /haines/i.test(String(item.maker || ''))) return { kind: 'quote' }
  if (item.price == null || item.price === '') return { kind: 'none' }
  const pct = item.src === 'catalog' ? 20 : 10
  return { kind: 'price', pct, trade: Math.round(Number(item.price) * (100 - pct)) / 100 }
}
// An Exchange fabric or trim is sold by the yard when it carries the sold-by-the-yard tag,
// or when Shopify stocks it as several units (each unit is a yard). The price is then per yard.
export const byTheYard = (item) => item.src === 'exchange' && ['fabric', 'trim'].includes(item.category)
  && (/(^|; )sold-by-the-yard(;|$)/.test(item.tags || '') || Number(item.quantity_available) > 1)

// Wallpaper the store sells by the roll (Claire Templer): one roll is the unit, with no yardage minimum.
export const byTheRoll = (item) => item?.src === 'catalog' && /roll/i.test(String(item.sold_by || ''))

export function priceUnit(item) {
  if (byTheRoll(item)) return ' / roll'
  if (item.src === 'catalog') return item.type === 'Wallpaper' ? ' / linear yd' : ' / yd'
  if (byTheYard(item)) return ' / yd'
  // A single piece of exactly one yard is priced per yard; under a yard, the price is for that piece.
  if (item.src === 'exchange' && ['fabric', 'trim'].includes(item.category)) {
    const y = Number(item.yards)
    if (y === 1) return ' / yd'
    if (y > 0 && y < 1) return ` for ${fmtYards(y)} yd`
  }
  return ''
}

// "5.75" -> "5¾", "2" -> "2"
export function fmtYards(y) {
  const n = Number(y); const whole = Math.floor(n); const f = Math.round((n - whole) * 4) / 4
  const frac = { 0.25: '¼', 0.5: '½', 0.75: '¾' }[f] || ''
  return frac ? `${whole || ''}${frac}` : String(Math.round(n * 100) / 100)
}

// A whole Exchange fabric or trim sold as one piece: true when its price covers its full length.
export const wholePiece = (item) => item.src === 'exchange' && ['fabric', 'trim'].includes(item.category)
  && !byTheYard(item) && Number(item.yards) > 1

// The per-yard figure for a whole piece, so every remnant can be compared by the yard.
export function perYard(item, amount) {
  if (!wholePiece(item)) return null
  return Number(amount) / Number(item.yards)
}

// Pillow sizes are typed several ways in Shopify (20x20", 20″ × 20″, 22x22). Show and filter them one way: 20″ × 20″.
export function pillowSize(raw) {
  const s = String(raw || '').trim()
  const m = s.match(/^(\d+(?:\.\d+)?)\s*["″”']*\s*[x×X]\s*(\d+(?:\.\d+)?)\s*["″”']*$/)
  return m ? `${m[1]}″ × ${m[2]}″` : s
}
