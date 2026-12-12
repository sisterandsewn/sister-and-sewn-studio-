import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useStudio } from '../App.jsx'
import ProductCard from '../components/ProductCard.jsx'

// Shopify collections that sort the shop rather than name a collection or maker.
const GENERIC = /^(Shop All|Fabric|Wallpaper|Fabric By-The-Yard|Trade Exclusive|Ready-to-Ship.*|From .*|The D&D Collection|At Home .*|Custom Embroidery|Sewn for you|Pillow Inserts|The Exchange|The Trade Exchange)$/i

// Fabric and wallpaper from The Founding Collection, Studio Releases and the makers, grouped by maker.
export default function Collections() {
  const { items } = useStudio()
  const [type, setType] = useState('Fabric')
  const [coll, setColl] = useState('')
  const [q, setQ] = useState('')

  const catalog = useMemo(() => Object.values(items).filter((r) => r.src === 'catalog' && r.type === type), [items, type])
  const collections = useMemo(() => {
    const n = {}
    for (const r of catalog) for (const c of String(r.collections || '').split('; ')) if (c && !GENERIC.test(c)) n[c] = (n[c] || 0) + 1
    return Object.entries(n).sort((a, b) => b[1] - a[1]).map(([c]) => c)
  }, [catalog])

  const groups = useMemo(() => {
    const seen = new Set()
    const g = {}
    for (const r of catalog) {
      if (coll && !String(r.collections || '').split('; ').includes(coll)) continue
      if (q && !`${r.title} ${r.maker} ${r.pattern} ${r.colourways} ${r.tags}`.toLowerCase().includes(q.toLowerCase())) continue
      if (seen.has(r.title)) continue
      seen.add(r.title)
      const m = r.maker || 'Not provided'
      ;(g[m] = g[m] || []).push(r)
    }
    return Object.entries(g).sort((a, b) => b[1].length - a[1].length)
  }, [catalog, coll, q])

  return (
    <main>
      <h1>The <span className="hl">collections</span></h1>
      <p className="lede">Fabric and wallpaper from The Founding Collection, Studio Releases and the makers we represent. Made to order.</p>
      <Link className="quiet" to="/makers">Meet the makers</Link>
      <div className="chips" role="group" aria-label="Fabric or wallpaper">
        {['Fabric', 'Wallpaper'].map((t) => (
          <button key={t} aria-pressed={type === t} className={type === t ? 'on' : ''} onClick={() => { setType(t); setColl('') }}>{t}</button>
        ))}
      </div>
      <div className="row" style={{ margin: '8px 0' }}>
        <div style={{ flex: 2 }}><label htmlFor="cq">Search</label><input id="cq" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pattern, maker or colour" /></div>
        <div style={{ flex: 1 }}><label htmlFor="cc">Collection</label>
          <select id="cc" value={coll} onChange={(e) => setColl(e.target.value)}>
            <option value="">All collections</option>{collections.map((c) => <option key={c} value={c}>{c}</option>)}
          </select></div>
      </div>
      {groups.map(([maker, list]) => (
        <section key={maker} style={{ marginTop: 40 }}>
          <div className="record-head"><span className="serif" style={{ fontSize: 26 }}>{maker}</span><span className="tw" style={{ color: 'var(--soft)' }}>{list.length} {list.length === 1 ? 'design' : 'designs'}</span></div>
          <div className="grid" style={{ marginTop: 18 }}>{list.map((r) => <ProductCard key={r.id} item={r} />)}</div>
        </section>
      ))}
      {!groups.length && <p className="note">Nothing matches. Try fewer words, or ask the Desk.</p>}
    </main>
  )
}
