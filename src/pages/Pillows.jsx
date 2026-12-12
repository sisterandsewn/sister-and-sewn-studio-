import { useMemo, useState } from 'react'
import { useStudio } from '../App.jsx'
import ProductCard from '../components/ProductCard.jsx'

// Ready-to-ship pillows, sewn in house. Most are one of one.
export default function Pillows() {
  const { items } = useStudio()
  const [q, setQ] = useState('')
  const all = useMemo(() => Object.values(items).filter((r) => r.src === 'exchange' && r.category === 'pillow'), [items])
  const sizes = useMemo(() => [...new Set(all.map((r) => r.piece_size).filter(Boolean))].sort((a, b) => parseFloat(a) - parseFloat(b)), [all])
  const [size, setSize] = useState('')
  const list = all.filter((r) => (!size || r.piece_size === size)
    && (!q || `${r.title} ${r.tags} ${r.piece_size}`.toLowerCase().includes(q.toLowerCase())))

  return (
    <main>
      <p className="eyebrow">Sewn in house</p>
      <h1>Ready-to-ship <span className="hl">pillows</span></h1>
      <p className="lede">Sewn in house from designer fabrics. Most are one of one.</p>
      <div className="row" style={{ margin: '24px 0 8px' }}>
        <div style={{ flex: 2 }}><label htmlFor="pq">Search</label><input id="pq" value={q} onChange={(e) => setQ(e.target.value)} placeholder="House, pattern or colour" /></div>
        <div style={{ flex: 1 }}><label htmlFor="ps">Size</label>
          <select id="ps" value={size} onChange={(e) => setSize(e.target.value)}>
            <option value="">All sizes</option>{sizes.map((s) => <option key={s} value={s}>{s}</option>)}
          </select></div>
      </div>
      <p className="note">Ask to reserve a pillow and we will confirm it, usually the same business day. Once confirmed it is yours for 2 business days. Need more, or a different size? Place a sourcing request and the Desk will see what can be made.</p>
      <div className="grid" style={{ marginTop: 28 }}>{list.map((r) => <ProductCard key={r.id} item={r} />)}</div>
      {!list.length && <p className="note">Nothing matches. Try fewer words, or ask the Desk.</p>}
    </main>
  )
}
