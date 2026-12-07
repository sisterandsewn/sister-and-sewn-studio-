// Yardage and wallpaper estimates: starting points for the workroom or installer, who has the final say.
// Fabric estimates assume 54-inch fabric (the Sister & Sewn house width); the repeat comes from the design's record.

export const STORE = 'https://sisterandsewn.com'
export const FABRIC_MIN_YARDS = 2
export const WALLPAPER_MIN_YARDS = 5

// The website cart: adds one variant and opens the cart. Trade pricing and free trade samples apply at checkout.
export const cartUrl = (variantId, qty = 1) => `${STORE}/cart/add?id=${encodeURIComponent(variantId)}&quantity=${Math.max(1, Math.round(qty))}`

// Vertical repeat in inches from a record such as 'H 9.13" × V 16.77" (23.2 × 42.6 cm)' or 'V: 3.15" | 8cm'.
export function verticalRepeat(text) {
  const s = String(text || '')
  const v = s.match(/V\s*:?\s*(\d+(?:\.\d+)?)/i)
  if (v) return Number(v[1])
  const nums = [...s.split('(')[0].matchAll(/(\d+(?:\.\d+)?)\s*(?:in\b|"|″|”)/gi)].map((m) => Number(m[1]))
  return nums.length ? nums[nums.length - 1] : null
}
export const isHalfDrop = (item) => /half/i.test(`${item?.repeat_type || ''} ${item?.repeat || ''}`)

// Pieces in yards at 54 inches wide with a small repeat, per piece.
export const PIECES = [
  { id: 'sofa3', group: 'Upholstery', name: 'Sofa, three seat', yd: 16 },
  { id: 'sofa2', group: 'Upholstery', name: 'Apartment sofa or loveseat', yd: 13 },
  { id: 'chair', group: 'Upholstery', name: 'Accent or club chair', yd: 7 },
  { id: 'wing', group: 'Upholstery', name: 'Wing chair', yd: 8 },
  { id: 'dining-seat', group: 'Upholstery', name: 'Dining chair, seat only', yd: 0.5 },
  { id: 'dining-full', group: 'Upholstery', name: 'Dining chair, seat and back', yd: 1.5 },
  { id: 'ottoman', group: 'Upholstery', name: 'Ottoman', yd: 2.5 },
  { id: 'bench', group: 'Upholstery', name: 'Bench or window seat cushion, per 4 ft', yd: 2 },
  { id: 'headboard-q', group: 'Upholstery', name: 'Headboard, queen', yd: 2.5 },
  { id: 'headboard-k', group: 'Upholstery', name: 'Headboard, king', yd: 3 },
  { id: 'pillow-18', group: 'Pillows and accents', name: 'Pillow, 18 to 20 in', yd: 0.5 },
  { id: 'pillow-22', group: 'Pillows and accents', name: 'Pillow, 22 to 24 in', yd: 0.67 },
  { id: 'lumbar', group: 'Pillows and accents', name: 'Lumbar pillow, 14 × 24 in', yd: 0.5 },
  { id: 'euro', group: 'Pillows and accents', name: 'Euro sham, 26 in', yd: 1 },
  { id: 'bolster', group: 'Pillows and accents', name: 'Bolster, 6 × 20 in', yd: 0.75 },
  { id: 'shade-s', group: 'Pillows and accents', name: 'Lampshade, small to medium', yd: 0.5 },
  { id: 'shade-l', group: 'Pillows and accents', name: 'Lampshade, large', yd: 0.75 },
]

// Larger repeats need more fabric to match and centre the pattern.
export function repeatAllowance(rep) {
  if (!rep || rep < 7) return 0
  return rep <= 18 ? 0.1 : 0.2
}

const roundUpTo = (n, step) => (step > 0 ? Math.ceil(n / step - 1e-9) * step : n)

// Drapery, café curtains and Roman shades from the window's measurements (inches).
export function windowYards({ kind, width, drop, count = 1 }, rep) {
  const usable = 52
  const w = Number(width) || 0, d = Number(drop) || 0, n = Number(count) || 0
  if (!w || !d || !n) return 0
  const spec = kind === 'cafe' ? { full: 2, add: 12 } : kind === 'roman' ? { full: 0, add: 12 } : { full: 2.5, add: 16 }
  const widths = kind === 'roman' ? Math.ceil((w + 6) / usable) : Math.ceil((w * spec.full) / usable)
  const cut = roundUpTo(d + spec.add, rep || 0)
  return (widths * cut * n) / 36
}

export function fabricEstimate(qty, windows, rep) {
  const extra = repeatAllowance(rep)
  const lines = []
  for (const p of PIECES) {
    const q = Number(qty[p.id]) || 0
    if (q > 0) lines.push({ name: `${p.name} × ${q}`, yd: p.yd * q * (1 + extra) })
  }
  for (const w of windows) {
    const yd = windowYards(w, rep)
    if (yd > 0) lines.push({ name: `${w.kind === 'cafe' ? 'Café curtain' : w.kind === 'roman' ? 'Roman shade' : 'Drapery'}, ${w.width} × ${w.drop} in × ${w.count}`, yd })
  }
  const raw = lines.reduce((a, l) => a + l.yd, 0)
  const order = raw > 0 ? Math.max(FABRIC_MIN_YARDS, Math.ceil(raw)) : 0
  return { lines, raw, order, extra }
}

// Wallpaper sold by the linear yard: full-height strips across the walls, each cut to the repeat, plus 10% for waste.
export function wallpaperEstimate({ wallFeet, heightFeet, paperIn, rep, halfDrop }) {
  const W = Number(wallFeet) || 0, H = Number(heightFeet) || 0, P = Number(paperIn) || 0
  if (!W || !H || !P) return null
  const strips = Math.ceil((W * 12) / P)
  let strip = roundUpTo(H * 12 + 4, rep || 0)
  if (halfDrop && rep) strip += rep / 2
  const yards = (strips * strip) / 36
  return { strips, stripIn: strip, yards, order: Math.max(WALLPAPER_MIN_YARDS, Math.ceil(yards * 1.1)) }
}
