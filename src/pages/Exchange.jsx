import { useMemo, useState } from 'react'
import { useStudio } from '../App.jsx'
import ProductCard from '../components/ProductCard.jsx'

export default function Exchange() {
  const { items } = useStudio()
  const [q, setQ] = useState('')
  const [min, setMin] = useState(0)
  const list = useMemo(() => Object.values(items).filter((r) => r.src === 'exchange'
    && (!min || (r.yards || 0) >= min)
    && (!q || `${r.title} ${r.maker} ${r.tags} ${r.pattern}`.toLowerCase().includes(q.toLowerCase()))), [items, q, min])

  return (
    <main>
      <h1>The Trade Exchange</h1>
      <p className="note">Beautiful textiles deserve to be used. Each piece is measured by our team. Repeats and direction can limit the usable cut.</p>
      <div className="row" style={{ margin: '24px 0 8px' }}>
        <div style={{ flex: 2 }}><label htmlFor="exq">Search</label><input id="exq" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Schumacher, velvet, toile" /></div>
        <div style={{ flex: 1 }}><label htmlFor="exy">At least</label>
          <select id="exy" value={min} onChange={(e) => setMin(Number(e.target.value))}>
            <option value={0}>Any yardage</option>{[2, 4, 6, 10].map((n) => <option key={n} value={n}>{n} yards</option>)}
          </select></div>
      </div>
      <p className="note">Holds last 3 business days. Up to 3 at a time. Not every piece can be sampled, but ask: we can often arrange one. Need more than a piece has? Request a quote for additional yardage. It may be available, though not always.</p>
      <div className="grid" style={{ marginTop: 28 }}>{list.map((r) => <ProductCard key={r.id} item={r} />)}</div>
      {!list.length && <p className="note">Nothing matches. Try fewer words, or ask the Desk.</p>}
    </main>
  )
}
