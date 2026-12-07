import { useEffect, useState } from 'react'
import { useStudio } from '../App.jsx'
import { supabase } from '../lib/supabase.js'
import ProductCard from '../components/ProductCard.jsx'
import { fmtDate, orderBy, today } from '../lib/util.js'

export default function Today() {
  const { items, projects, holds, session, addItems } = useStudio()
  const [replies, setReplies] = useState([])

  useEffect(() => {
    supabase.from('sourcing_requests').select('id, brief, status, seen_by_designer, reply, option_ids')
      .eq('user_id', session.user.id).eq('status', 'options_sent').eq('seen_by_designer', false)
      .then(async ({ data }) => {
        setReplies(data || [])
        const pids = (data || []).flatMap((r) => r.option_ids || []).filter((id) => id.includes(':'))
        if (pids.length) {
          const { data: pis } = await supabase.from('partner_items').select('*, partners(name)').in('id', pids)
          addItems((pis || []).map((r) => ({ ...r, src: 'partner', partner_name: r.partners?.name })))
        }
      })
  }, [session, addItems])

  const tasks = []
  for (const p of projects) {
    for (const pi of p.project_items || []) {
      const it = items[pi.item_id]
      const by = it && orderBy(p.install_date, it.lead_time)
      if (!by) continue
      const days = (by - today()) / 864e5
      if (days < 0) tasks.push([by, `${it.title} for ${p.name} is past its order-by date. Ask the Desk about timing.`])
      else if (days < 45) tasks.push([by, `Order ${it.title} by ${fmtDate(by)} to install ${p.name} on ${fmtDate(p.install_date + 'T12:00')}`])
    }
  }
  for (const h of Object.values(holds)) {
    if (h.user_id === session.user.id && items[h.lot_id]) tasks.push([new Date(h.ends_at), `Your hold on ${items[h.lot_id].title} ends ${fmtDate(h.ends_at)}`])
  }
  for (const r of replies) tasks.push([today(), `The Desk replied about "${r.brief.slice(0, 60)}"`])
  tasks.sort((a, b) => a[0] - b[0])

  const all = Object.values(items)
  const ex = all.filter((r) => r.src === 'exchange').sort((a, b) => String(b.shopify_product_id).localeCompare(String(a.shopify_product_id))).slice(0, 6)
  const seen = new Set()
  const fc = all.filter((r) => r.src === 'catalog' && /Founding/.test(r.collections || '') && r.type === 'Fabric')
    .filter((r) => !seen.has(r.title) && seen.add(r.title)).slice(0, 6)

  return (
    <main>
      <p className="lbl" style={{ marginTop: 8 }}>{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
      <h1>{tasks.length ? `${tasks.length === 1 ? 'One thing needs' : `${tasks.length} things need`} you.` : 'Good morning.'}</h1>
      <div className="panel">
        {tasks.length
          ? tasks.slice(0, 6).map((t, i) => <div className="task" key={i}><span className="dot" /><span>{t[1]}</span></div>)
          : <p className="note" style={{ margin: 0 }}>Add a project with an install date and Studio will tell you when to order.</p>}
      </div>
      {replies.map((r) => (
        <section key={r.id} className="panel">
          <div className="mk" style={{ marginTop: 0 }}>From the Desk</div>
          <p className="serif" style={{ fontSize: 22, fontStyle: 'italic', margin: '8px 0' }}>{r.brief}</p>
          <p style={{ whiteSpace: 'pre-line' }}>{r.reply}</p>
          <div className="grid" style={{ marginTop: 18 }}>
            {(r.option_ids || []).map((id) => items[id] && <ProductCard key={id} item={items[id]} />)}
          </div>
          <button className="link" style={{ marginTop: 14 }} onClick={async () => {
            await supabase.from('sourcing_requests').update({ seen_by_designer: true }).eq('id', r.id)
            setReplies((l) => l.filter((x) => x.id !== r.id))
          }}>Mark as read</button>
        </section>
      ))}
      <p className="lbl">New on the Trade Exchange</p>
      <div className="grid">{ex.map((r) => <ProductCard key={r.id} item={r} />)}</div>
      <p className="lbl">From the Founding Collection</p>
      <div className="grid">{fc.map((r) => <ProductCard key={r.id} item={r} />)}</div>
      {!all.length && <p className="note">The catalog is empty. Import it from Admin.</p>}
    </main>
  )
}
