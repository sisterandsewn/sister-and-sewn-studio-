import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useStudio } from '../App.jsx'
import ProductCard from '../components/ProductCard.jsx'

const VIEWS = [
  ['pillow', 'Pillows'],
  ['remnants', 'All remnants'],
  ['fabric', 'Fabric'],
  ['wallpaper', 'Wallpaper'],
  ['trim', 'Trim'],
]

// Ready to ship: pillows, and Trade Exchange remnants of fabric, wallpaper and trim.
export default function Exchange() {
  const { items } = useStudio()
  const [params, setParams] = useSearchParams()
  const view = params.get('v') || 'pillow'
  const [q, setQ] = useState('')
  const [min, setMin] = useState(0)
  const pillows = view === 'pillow'
  const lots = useMemo(() => Object.values(items).filter((r) => r.src === 'exchange'), [items])
  const count = (v) => lots.filter((r) => (v === 'remnants' ? r.category !== 'pillow' : r.category === v)).length
  const list = useMemo(() => lots.filter((r) => (view === 'remnants' ? r.category !== 'pillow' : r.category === view)
    && (pillows || !min || (r.yards || 0) >= min)
    && (!q || `${r.title} ${r.maker} ${r.tags} ${r.pattern} ${r.piece_size}`.toLowerCase().includes(q.toLowerCase()))), [lots, view, pillows, q, min])

  return (
    <main>
      <h1>Ready to <span className="hl">ship</span></h1>
      <p className="lede">Finished pillows, and remnants of fabric, wallpaper and trim from the Trade Exchange.</p>
      <div className="chips" role="group" aria-label="What to show">
        {VIEWS.map(([v, label]) => (
          <button key={v} aria-pressed={view === v} className={view === v ? 'on' : ''} onClick={() => setParams({ v })}>{label} · {count(v)}</button>
        ))}
      </div>
      <div className="row" style={{ margin: '8px 0' }}>
        <div style={{ flex: 2 }}><label htmlFor="exq">Search</label><input id="exq" value={q} onChange={(e) => setQ(e.target.value)} placeholder={pillows ? 'Size, house or colour' : 'Schumacher, velvet, toile'} /></div>
        {!pillows && (
          <div style={{ flex: 1 }}><label htmlFor="exy">At least</label>
            <select id="exy" value={min} onChange={(e) => setMin(Number(e.target.value))}>
              <option value={0}>Any yardage</option>{[2, 4, 6, 10].map((n) => <option key={n} value={n}>{n} yards</option>)}
            </select></div>
        )}
      </div>
      <p className="note">
        {pillows
          ? 'Ready to ship. Most are one of one. Need more, or a different size? Request a quote and the Desk will see what can be made.'
          : 'Beautiful textiles deserve to be used. Each remnant is measured by our team. Repeats and direction can limit the usable cut. Holds last 3 business days, up to 3 at a time. Not every piece can be sampled, but ask: we can often arrange one. Need more? Request a quote. More may be available, though not always.'}
      </p>
      <div className="grid" style={{ marginTop: 28 }}>{list.map((r) => <ProductCard key={r.id} item={r} />)}</div>
      {!list.length && <p className="note">Nothing matches. Try fewer words, or ask the Desk.</p>}
    </main>
  )
}
