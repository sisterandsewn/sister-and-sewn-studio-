import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useStudio } from '../App.jsx'
import { supabase } from '../lib/supabase.js'
import ProductCard from '../components/ProductCard.jsx'
import { fmtDate, orderBy, today } from '../lib/util.js'
import { lineName, lineStatus, orderLines } from '../lib/orders.js'

// Today reads like the first pages of a magazine: what needs you, a lead story in words, then the newest pieces.
// The lead story shows no photo: its collection image is a working shot, not the showroom look of the site.
export default function Today() {
  const { items, projects, holds, session, addItems, orders } = useStudio()
  const [replies, setReplies] = useState([])
  const [stories, setStories] = useState([])
  const [q, setQ] = useState('')
  const nav = useNavigate()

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
      if (days < 0) tasks.push([by, `${it.title} for ${p.name} is past its order-by date. The Desk can help with timing.`, it, 'Past order-by'])
      else if (days < 45) tasks.push([by, `${it.title} · ${p.name}`, it, `Order by ${fmtDate(by)}`])
    }
  }
  for (const h of Object.values(holds)) {
    if (h.user_id === session.user.id && items[h.lot_id]) tasks.push([new Date(h.ends_at), `${items[h.lot_id].title} · ${items[h.lot_id].maker || 'The Exchange'}`, items[h.lot_id], `Hold ends ${fmtDate(h.ends_at)}`])
  }
  // Orders and memos: what is on its way, and what arrived in the last three days.
  for (const l of orderLines(orders)) {
    const st = lineStatus(l)
    const proj = projects.find((p) => p.id === l.project_id)
    const where = proj ? ` · ${proj.name}` : ''
    const it = l.item_id ? items[l.item_id] : null
    if (st.step === 'shipped') tasks.push([new Date(st.ship?.estimated_at || Date.now()), `${lineName(l)}${where}`, it, l.is_memo ? `Memo ${st.label.toLowerCase()}` : st.label])
    else if (st.step === 'delivered' && st.date && (Date.now() - new Date(st.date)) / 864e5 <= 3) tasks.push([new Date(st.date), `${lineName(l)}${where}`, it, st.label])
  }
  tasks.sort((a, b) => a[0] - b[0])

  const all = Object.values(items)
  const ex = all.filter((r) => r.src === 'exchange' && r.category !== 'pillow').sort((a, b) => String(b.shopify_product_id).localeCompare(String(a.shopify_product_id))).slice(0, 8)
  const seen = new Set()
  const fc = all.filter((r) => r.src === 'catalog' && /Founding/.test(r.collections || '') && r.type === 'Fabric')
    .filter((r) => !seen.has(r.title) && seen.add(r.title)).slice(0, 3)
  const [lead, ...more] = stories

  return (
    <main>
      <p className="tw" style={{ color: 'var(--ox)', margin: '0 0 14px' }}>{new Date().toLocaleDateString(undefined, { weekday: 'short', day: '2-digit', month: 'short' })}</p>
      <h1 className="question">What are you <span className="hl">sourcing</span> today?</h1>
      <form className="askline" onSubmit={(e) => { e.preventDefault(); nav(`/ask?q=${encodeURIComponent(q)}`) }}>
        <label htmlFor="tq" style={{ position: 'absolute', left: -9999 }}>Describe what you are sourcing</label>
        <input id="tq" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Add notes, photos or a voice memo" />
        <button className="pri" style={{ flex: 'none' }}>Ask</button>
      </form>

      <section className="record">
        <div className="record-head">
          <span className="serif" style={{ fontSize: 24 }}>Today, in your projects</span>
          <span className="tw" style={{ color: 'var(--soft)' }}>{tasks.length} kept</span>
        </div>
        {tasks.length
          ? tasks.slice(0, 6).map((t, i) => (
            <div className="record-row" key={i}>
              {t[2] && <div className="thumb">{t[2].image_url ? <img src={t[2].image_url} alt="" /> : null}</div>}
              <div><div className="tw" style={{ color: i === 0 ? 'var(--ox)' : 'var(--soft)' }}>{t[3]}</div><div>{t[1]}</div></div>
            </div>))
          : <p className="note" style={{ margin: '12px 0 0' }}>Add a project with an install date and Studio will tell you when to order.</p>}
      </section>

      {lead && (
        <a className="lead lead-text" href={lead.url} target="_blank" rel="noreferrer">
          <p className="eyebrow">From sisterandsewn.com</p>
          <h2 className="lead-title">{lead.title}</h2>
          {lead.summary && <p className="lede">{lead.summary}</p>}
          <span className="quiet">Read on the site</span>
        </a>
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
          <p className="tw" style={{ margin: 0 }}>Catalogued this week</p>
          <h2 style={{ marginTop: 6 }}>New on the Exchange</h2>
          <p className="lede" style={{ marginTop: 10 }}>Beautiful textiles deserve to be used. Each piece is measured by our team, and trade can hold one for 3 business days.</p>
          <Link className="quiet" to="/exchange">See all {all.filter((r) => r.src === 'exchange' && r.category !== 'pillow').length} remnants</Link>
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
