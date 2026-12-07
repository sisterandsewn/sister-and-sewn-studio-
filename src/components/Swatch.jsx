// Shows the product photo when there is one; otherwise a quiet pattern block, never a fake photo.
const PAL = [
  ['#2E3B5C', '#F3ECDD', '#B89A6A'], ['#8E3B2A', '#F1E8D8', '#6E6A4F'], ['#5C2F47', '#EFE5D2', '#C9A24B'],
  ['#3F5B4C', '#F2EBDD', '#C77D6B'], ['#6B4A36', '#F4EEE4', '#2E3B5C'],
]
function pattern(id) {
  let h = 0
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0
  const [a, b, c] = PAL[h % 5]
  switch ((h >> 3) % 4) {
    case 0: return `repeating-linear-gradient(90deg,${a} 0 7px,${b} 7px 20px,${c} 20px 22px,${b} 22px 30px)`
    case 1: return `radial-gradient(circle,${a} 2.4px,transparent 3px) 0 0/16px 16px,radial-gradient(circle,${c} 1.6px,transparent 2px) 8px 8px/16px 16px,${b}`
    case 2: return `radial-gradient(ellipse 5px 8px at 50% 45%,${a} 0 98%,transparent) 0 0/22px 24px,radial-gradient(circle,${c} 1.5px,transparent 2px) 11px 19px/22px 24px,${b}`
    default: return `repeating-linear-gradient(45deg,${a} 0 3px,${b} 3px 12px)`
  }
}

// Shopify's CDN resizes on request, so phones get a sharp photo without downloading the full original.
function sized(url, w) {
  if (!/cdn\.shopify\.com|\/cdn\/shop\//.test(url)) return url
  const u = new URL(url)
  u.searchParams.set('width', String(w))
  return u.toString()
}

export default function Swatch({ item }) {
  if (item.image_url && item.image_url.startsWith('https://')) {
    // Pillows are shot on white: they sit on the card ground instead of in a white box.
    const cut = item.src === 'exchange' && item.category === 'pillow'
    return (
      <div className={`img${cut ? ' cutout' : ''}`}>
        <img src={sized(item.image_url, 720)} srcSet={[400, 720, 1080].map((w) => `${sized(item.image_url, w)} ${w}w`).join(', ')}
          sizes="(max-width: 600px) 46vw, 260px" alt={item.title} loading="lazy" decoding="async" />
      </div>
    )
  }
  return <div className="img texture"><div style={{ background: pattern(item.id) }} role="img" aria-label={`No photo yet for ${item.title}`} /></div>
}
