import { useEffect, useMemo, useState } from 'react'
import { useStudio } from '../App.jsx'
import { supabase } from '../lib/supabase.js'
import Swatch from '../components/Swatch.jsx'
import { money } from '../lib/util.js'

// Staff only. Go through every listed Trade Exchange piece and pillow: sold elsewhere, or still here.
// Answers save as you go. Nothing in Shopify changes from this screen.
export default function Review() {
  const { items } = useStudio()
  const [answers, setAnswers] = useState({})
  const [show, setShow] = useState('todo')
  const [err, setErr] = useState('')

  useEffect(() => {
    supabase.from('exchange_review').select('lot_id, answer').then(({ data, error }) => {
      if (error) setErr('Answers could not load. Refresh in a moment.')
      setAnswers(Object.fromEntries((data || []).map((r) => [r.lot_id, r.answer])))
    })
  }, [])

  const lots = useMemo(() => Object.values(items).filter((r) => r.src === 'exchange')
    .sort((a, b) => String(a.title).localeCompare(String(b.title))), [items])
  const counts = { todo: lots.filter((r) => !answers[r.id]).length, sold: lots.filter((r) => answers[r.id] === 'sold').length, available: lots.filter((r) => answers[r.id] === 'available').length }
  const list = lots.filter((r) => (show === 'todo' ? !answers[r.id] : answers[r.id] === show))

  async function answer(id, value) {
    const prev = answers[id]
    setAnswers((a) => ({ ...a, [id]: value }))
    const { error } = await supabase.from('exchange_review').upsert({ lot_id: id, answer: value, answered_at: new Date().toISOString() })
    if (error) { setAnswers((a) => ({ ...a, [id]: prev })); setErr('That did not save. Try again.') }
  }

  return (
    <main>
      <h1>Stock <span className="hl">check</span></h1>
      <p className="lede">Every piece listed on the Trade Exchange and every ready-to-ship pillow. Mark what has sold elsewhere. Answers save as you go; nothing changes on the website until you confirm the sold list.</p>
      <div className="row" style={{ margin: '20px 0', gap: 18 }}>
        <button className={`link${show === 'todo' ? ' on' : ''}`} onClick={() => setShow('todo')}>To check · {counts.todo}</button>
        <button className={`link${show === 'sold' ? ' on' : ''}`} onClick={() => setShow('sold')}>Sold elsewhere · {counts.sold}</button>
        <button className={`link${show === 'available' ? ' on' : ''}`} onClick={() => setShow('available')}>Still here · {counts.available}</button>
      </div>
      {err && <p className="note" role="status">{err}</p>}
      <div className="grid">
        {list.map((r) => (
          <article className="card" key={r.id}>
            <Swatch item={r} />
            <div className="mk">{r.category === 'pillow' ? 'Pillow' : `Trade Exchange · ${r.maker || ''}`}</div>
            <h3>{r.title}</h3>
            <div className="meta">{[r.price != null && money(r.price), Number(r.yards) > 0 && `${r.yards} yd`, r.piece_size].filter(Boolean).join(' · ')}</div>
            <div className="row" style={{ marginTop: 12, gap: 10 }}>
              <button className={answers[r.id] === 'sold' ? 'pri' : ''} onClick={() => answer(r.id, 'sold')}>Sold elsewhere</button>
              <button className={answers[r.id] === 'available' ? 'pri' : ''} onClick={() => answer(r.id, 'available')}>Still here</button>
            </div>
          </article>
        ))}
      </div>
      {!list.length && <p className="note">{show === 'todo' ? 'All checked. Tell Claude the sold list is ready.' : 'None yet.'}</p>}
    </main>
  )
}
