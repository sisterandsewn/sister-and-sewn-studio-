import { useMemo, useState } from 'react'
import { useStudio } from '../App.jsx'
import ProductCard from '../components/ProductCard.jsx'
import { pillowSize } from '../lib/util.js'

// Ready-to-ship pillows, made by Sister & Sewn. Consigned pillows (tagged Consignment) stay in the Exchange only.
export default function Pillows() {
  const { items } = useStudio()
  const [q, setQ] = useState('')
  const all = useMemo(() => Object.values(items).filter((r) => r.src === 'exchange' && r.category === 'pillow' && !/(^|; )consignment(;|$)/i.test(r.tags || '')), [items])
  const sizes = useMemo(() => [...new Set(all.map((r) => pillowSize(r.piece_size)).filter(Boolean))].sort((a, b) => parseFloat(a) - parseFloat(b) || a.localeCompare(b)), [all])
  const [size, setSize] = useState('')
  const list = all.filter((r) => (!size || pillowSize(r.piece_size) === size)
    && (!q || `${r.title} ${r.tags} ${r.piece_size}`.toLowerCase().includes(q.toLowerCase())))

  return (
    <main>
      <p className="eyebrow">Made by Sister &amp; Sewn</p>
      <h1>Ready-to-ship <span className="hl">pillows</span></h1>
      <p className="lede">Made by Sister &amp; Sewn from designer remnants and our own fabrics. Each one is in hand and ships within 5 business days.</p>
      <div className="row" style={{ margin: '24px 0 8px' }}>
        <div style={{ flex: 2 }}><label htmlFor="pq">Search</label><input id="pq" value={q} onChange={(e) => setQ(e.target.value)} placeholder="House, pattern or color" /></div>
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
