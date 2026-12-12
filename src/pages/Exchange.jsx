import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useStudio } from '../App.jsx'
import ProductCard from '../components/ProductCard.jsx'

const VIEWS = [['all', 'All'], ['fabric', 'Fabric'], ['wallpaper', 'Wallpaper'], ['trim', 'Trim']]

// The Exchange: remnants of fabric, wallpaper and trim, ready to ship. Pillows have their own screen.
export default function Exchange() {
  const { items } = useStudio()
  const [params, setParams] = useSearchParams()
  const view = params.get('v') || 'all'
  const [q, setQ] = useState('')
  const [min, setMin] = useState(0)
  const lots = useMemo(() => Object.values(items).filter((r) => r.src === 'exchange' && r.category !== 'pillow'), [items])
  const inView = (r, v) => v === 'all' || r.category === v
  const list = useMemo(() => lots.filter((r) => inView(r, view)
    && (!min || (r.yards || 0) >= min)
    && (!q || `${r.title} ${r.maker} ${r.tags} ${r.pattern}`.toLowerCase().includes(q.toLowerCase()))), [lots, view, q, min])

  return (
    <main>
      <p className="eyebrow">Remnants · Wallpaper · Trim</p>
      <h1>The <span className="hl">Exchange</span></h1>
      <p className="lede">Remnants of fabric, wallpaper and trim, measured by our team and ready to ship.</p>
      <div className="chips" role="group" aria-label="What to show">
        {VIEWS.map(([v, label]) => (
          <button key={v} aria-pressed={view === v} className={view === v ? 'on' : ''} onClick={() => setParams({ v })}>{label} · {lots.filter((r) => inView(r, v)).length}</button>
        ))}
      </div>
      <div className="row" style={{ margin: '8px 0' }}>
        <div style={{ flex: 2 }}><label htmlFor="exq">Search</label><input id="exq" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Schumacher, velvet, toile" /></div>
        <div style={{ flex: 1 }}><label htmlFor="exy">At least</label>
          <select id="exy" value={min} onChange={(e) => setMin(Number(e.target.value))}>
            <option value={0}>Any yardage</option>{[2, 4, 6, 10].map((n) => <option key={n} value={n}>{n} yards</option>)}
          </select></div>
      </div>
      <p className="note">Beautiful textiles deserve to be used. Repeats and direction can limit the usable cut. Holds last 3 business days, up to 3 at a time. Not every piece can be sampled, but ask: we can often arrange one. Need more? Place a sourcing request. More may be available, though not always.</p>
      <div className="grid" style={{ marginTop: 28 }}>{list.map((r) => <ProductCard key={r.id} item={r} />)}</div>
      {!list.length && <p className="note">Nothing matches. Try fewer words, or ask the Desk.</p>}
    </main>
  )
}
