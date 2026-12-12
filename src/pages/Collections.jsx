import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useStudio } from '../App.jsx'
import ProductCard from '../components/ProductCard.jsx'

// Shopify collections that sort the shop rather than name a collection or maker.
const GENERIC = /^(Shop All|Fabric|Wallpaper|Fabric By-The-Yard|Trade Exclusive|Ready-to-Ship.*|From .*|The D&D Collection|At Home .*|Custom Embroidery|Sewn for you|Pillow Inserts|The Exchange|The Trade Exchange)$/i

// The photograph that opens sisterandsewn.com: the Founding Collection on the wall at the D&D Building.
const HERO = 'https://cdn.shopify.com/s/files/1/0656/4678/8707/files/showroom-dd-wall.jpg?v=1792383569'
const heroAt = (w) => `${HERO}&width=${w}`

// Shopify's CDN resizes on request.
function sized(url, w) {
  if (!/cdn\.shopify\.com|\/cdn\/shop\//.test(url)) return url
  const u = new URL(url)
  u.searchParams.set('width', String(w))
  return u.toString()
}

// "DECOUPE × Sister & Sewn" reads as "DECOUPE" on a swatch label.
const shortMaker = (m) => String(m || '').replace(/\s*×\s*Sister & Sewn$/, '') || 'Sister & Sewn'

// The Studio's first screen: the collection as swatches, grouped by maker, the way it hangs in the showroom.
export default function Collections() {
  const { items } = useStudio()
  const [type, setType] = useState('Fabric')
  const [coll, setColl] = useState('')
  const [maker, setMaker] = useState('')
  const [q, setQ] = useState('')

  const catalog = useMemo(() => Object.values(items).filter((r) => r.src === 'catalog' && r.type === type), [items, type])
  const collections = useMemo(() => {
    const n = {}
    for (const r of catalog) for (const c of String(r.collections || '').split('; ')) if (c && !GENERIC.test(c)) n[c] = (n[c] || 0) + 1
    return Object.entries(n).sort((a, b) => b[1] - a[1]).map(([c]) => c)
  }, [catalog])

  // One swatch per maker for the strip at the top: the first design that has a photo.
  const makers = useMemo(() => {
    const m = {}
    const seen = new Set()
    for (const r of catalog) {
      if (seen.has(r.title)) continue
      seen.add(r.title)
      const k = r.maker || 'Not provided'
      m[k] = m[k] || { name: k, count: 0, swatch: null }
      m[k].count++
      if (!m[k].swatch && r.image_url?.startsWith('https://')) m[k].swatch = r
    }
    return Object.values(m).filter((x) => x.name !== 'Unknown' && x.name !== 'Not provided').sort((a, b) => b.count - a.count)
  }, [catalog])

  const groups = useMemo(() => {
    const seen = new Set()
    const g = {}
    for (const r of catalog) {
      if (coll && !String(r.collections || '').split('; ').includes(coll)) continue
      if (maker && r.maker !== maker) continue
      if (q && !`${r.title} ${r.maker} ${r.pattern} ${r.colourways} ${r.tags}`.toLowerCase().includes(q.toLowerCase())) continue
      if (seen.has(r.title)) continue
      seen.add(r.title)
      const m = r.maker || 'Not provided'
      ;(g[m] = g[m] || []).push(r)
    }
    return Object.entries(g).sort((a, b) => b[1].length - a[1].length)
  }, [catalog, coll, maker, q])

  const total = groups.reduce((n, [, l]) => n + l.length, 0)

  return (
    <main className="collections">
      <section className="hero" aria-label="The collection">
        <img src={heroAt(1600)} srcSet={[800, 1200, 1600, 2000].map((w) => `${heroAt(w)} ${w}w`).join(', ')} sizes="(min-width: 1024px) calc(100vw - 240px), 100vw"
          alt="Founding Collection fabrics hanging along the Sister & Sewn wall at the D&D Building, New York" fetchpriority="high" />
        <div className="hero-text">
          <p className="eyebrow">The Founding Collection · Studio Releases</p>
          <h1>The collection</h1>
          <p className="hero-lede">Artist-led fabric and wallpaper, made to order for the trade. The maker stays visible in the work.</p>
        </div>
      </section>

      <div className="tabline" role="group" aria-label="Fabric or wallpaper">
        {['Fabric', 'Wallpaper'].map((t) => (
          <button key={t} aria-pressed={type === t} className={type === t ? 'on' : ''} onClick={() => { setType(t); setColl(''); setMaker('') }}>{t}</button>
        ))}
      </div>

      <section className="makers-strip" aria-label="Browse by maker">
        <div className="section-head"><p className="eyebrow">Browse by maker</p><Link className="quiet" to="/makers">Meet the makers</Link></div>
        <div className="maker-tiles">
          <button className={`maker-tile all${maker ? '' : ' on'}`} aria-pressed={!maker} onClick={() => setMaker('')}>
            <span className="tile-swatches" aria-hidden="true">
              {makers.slice(0, 4).map((m) => m.swatch && <img key={m.name} src={sized(m.swatch.image_url, 200)} alt="" loading="lazy" />)}
            </span>
            <span className="tile-name">All {type === 'Fabric' ? 'fabric' : 'wallpaper'}</span>
          </button>
          {makers.map((m) => (
            <button key={m.name} className={`maker-tile${maker === m.name ? ' on' : ''}`} aria-pressed={maker === m.name} onClick={() => setMaker(maker === m.name ? '' : m.name)}>
              <span className="tile-swatch">{m.swatch && <img src={sized(m.swatch.image_url, 400)} alt="" loading="lazy" />}</span>
              <span className="tile-name">{shortMaker(m.name)}</span>
              <span className="tile-count">{m.count} {m.count === 1 ? 'design' : 'designs'}</span>
            </button>
          ))}
        </div>
      </section>

      <div className="filterbar">
        <div className="filter-q"><label htmlFor="cq">Search</label><input id="cq" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pattern, maker or colour" /></div>
        <div className="filter-c"><label htmlFor="cc">Collection</label>
          <select id="cc" value={coll} onChange={(e) => setColl(e.target.value)}>
            <option value="">All collections</option>{collections.map((c) => <option key={c} value={c}>{c}</option>)}
          </select></div>
        <p className="filter-n" aria-live="polite">{total} {total === 1 ? 'design' : 'designs'}</p>
      </div>

      {groups.map(([m, list]) => (
        <section key={m} className="maker-group">
          <div className="group-head">
            <h2>{shortMaker(m)}</h2>
            {m.includes('×') && <p className="eyebrow">× Sister &amp; Sewn</p>}
          </div>
          <div className="grid swatches">{list.map((r) => <ProductCard key={r.id} item={r} />)}</div>
        </section>
      ))}
      {!groups.length && <p className="note" style={{ textAlign: 'center', marginTop: 48 }}>Nothing matches. Try fewer words, or ask the Desk.</p>}
    </main>
  )
}
