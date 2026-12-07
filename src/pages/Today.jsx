import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useStudio } from '../App.jsx'
import { supabase } from '../lib/supabase.js'
import ProductCard from '../components/ProductCard.jsx'
import { fmtDate, orderBy, today } from '../lib/util.js'

// Today reads like the first pages of a magazine: one lead story, what needs you, then the newest pieces.
export default function Today() {
  const { items, projects, holds, session, addItems, profile } = useStudio()
  const [replies, setReplies] = useState([])
  const [stories, setStories] = useState([])

  useEffect(() => {
    supabase.from('stories').select('*').order('featured', { ascending: false }).order('published_at', { ascending: false }).limit(4)
      .then(({ data }) => setStories(data || []))
    supabase.from('sourcing_requests').select('id, brief, status, seen_by_designer, reply, option_ids, replied_by_name')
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
      if (days < 0) tasks.push([by, `${it.title} for ${p.name} is past its order-by date. The Desk can help with timing.`])
      else if (days < 45) tasks.push([by, `Order ${it.title} by ${fmtDate(by)} for ${p.name}, installing ${fmtDate(p.install_date + 'T12:00')}.`])
    }
  }
  for (const h of Object.values(holds)) {
    if (h.user_id === session.user.id && items[h.lot_id]) tasks.push([new Date(h.ends_at), `Your hold on ${items[h.lot_id].title} ends ${fmtDate(h.ends_at)}.`])
  }
  tasks.sort((a, b) => a[0] - b[0])

  const all = Object.values(items)
  const ex = all.filter((r) => r.src === 'exchange').sort((a, b) => String(b.shopify_product_id).localeCompare(String(a.shopify_product_id))).slice(0, 8)
  const seen = new Set()
  const fc = all.filter((r) => r.src === 'catalog' && /Founding/.test(r.collections || '') && r.type === 'Fabric')
    .filter((r) => !seen.has(r.title) && seen.add(r.title)).slice(0, 3)
  const [lead, ...more] = stories
  const first = (profile?.full_name || '').split(' ')[0]

  return (
    <main>
      <p className="dateline">{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p>

      {lead && (
        <a className="lead" href={lead.url} target="_blank" rel="noreferrer">
          {lead.image_url && <img src={lead.image_url} alt="" />}
          <h1 className="lead-title">{lead.title}</h1>
          {lead.summary && <p className="lede">{lead.summary}</p>}
        </a>
      )}

      {(tasks.length > 0 || replies.length > 0) && (
        <section className="desk-note">
          <h2>{first ? `${first}, here is your week.` : 'Here is your week.'}</h2>
          {tasks.slice(0, 5).map((t, i) => <p className="task" key={i}><span className="dot" />{t[1]}</p>)}
        </section>
      )}

      {replies.map((r) => (
        <section key={r.id} className="letter">
          <p className="mk" style={{ marginTop: 0 }}>A note from {r.replied_by_name || 'the Desk'}</p>
          <p className="serif" style={{ fontSize: 24, fontStyle: 'italic', margin: '6px 0 14px' }}>{r.brief}</p>
          <p style={{ whiteSpace: 'pre-line' }}>{r.reply}</p>
          <div className="grid" style={{ marginTop: 24 }}>
            {(r.option_ids || []).map((id) => items[id] && <ProductCard key={id} item={items[id]} />)}
          </div>
          <button className="link" style={{ marginTop: 18 }} onClick={async () => {
            await supabase.from('sourcing_requests').update({ seen_by_designer: true }).eq('id', r.id)
            setReplies((l) => l.filter((x) => x.id !== r.id))
          }}>Mark as read</button>
        </section>
      ))}

      <section className="spread">
        <div>
          <h2>New on the Trade Exchange</h2>
          <p className="lede" style={{ marginTop: 10 }}>Beautiful textiles deserve to be used. Each piece is measured by our team, and trade can hold one for 48 hours.</p>
          <Link className="quiet" to="/exchange">See all {all.filter((r) => r.src === 'exchange').length} pieces</Link>
        </div>
        <div className="rail">{ex.map((r) => <div className="rail-item" key={r.id}><ProductCard item={r} /></div>)}</div>
      </section>

      {more.length > 0 && (
        <section className="pair">
          {more.slice(0, 2).map((s) => (
            <a key={s.id} className="story" href={s.url} target="_blank" rel="noreferrer">
              {s.image_url && <img src={s.image_url} alt="" />}
              <h3>{s.title}</h3>
              {s.summary && <p className="meta">{s.summary}</p>}
            </a>
          ))}
        </section>
      )}

      {fc.length > 0 && (
        <section style={{ marginTop: 72 }}>
          <h2>From the Founding Collection</h2>
          <div className="grid" style={{ marginTop: 28 }}>{fc.map((r) => <ProductCard key={r.id} item={r} />)}</div>
          <Link className="quiet" to="/makers" style={{ display: 'inline-block', marginTop: 24 }}>Meet the makers</Link>
        </section>
      )}

      {!all.length && <p className="note">The catalog is empty. Import it from Admin.</p>}
    </main>
  )
}
