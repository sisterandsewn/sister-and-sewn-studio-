// Shows the product photo when there is one; otherwise a plain panel that says so. Never a drawn pattern or another fabric's photo.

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
  return (
    <div className="img nophoto" role="img" aria-label={`No photo yet for ${item.title}`}>
      <span className="nophoto-name">{item.title}</span>
      <span className="nophoto-note">Photo coming soon</span>
    </div>
  )
}
