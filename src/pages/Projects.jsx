import { useRef, useState } from 'react'
import { useStudio } from '../App.jsx'
import { supabase } from '../lib/supabase.js'
import ProductCard from '../components/ProductCard.jsx'
import OrderLines from '../components/OrderLines.jsx'
import { fmtDate, orderBy } from '../lib/util.js'
import { orderLines } from '../lib/orders.js'

const Speech = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition)

const TINTS = ['light-dark(#EBD9CB,#3A2A22)', 'light-dark(#D6DDCB,#26302A)', 'light-dark(#D3D9E4,#232A36)', 'light-dark(#E8DCC0,#352D1F)']

function Project({ p, lines }) {
  const { items, loadProjects, session } = useStudio()
  const [note, setNote] = useState('')
  const [listening, setListening] = useState(false)
  const [link, setLink] = useState('')
  const [msg, setMsg] = useState('')
  const rec = useRef(null)
  const list = (p.project_items || []).map((pi) => ({ pi, it: items[pi.item_id] })).filter((x) => x.it)

  function voice() {
    if (listening) { rec.current?.stop(); return }
    const r = new Speech(); rec.current = r
    r.continuous = true; r.interimResults = false; r.lang = 'en-US'
    r.onresult = (e) => { const t = Array.from(e.results).slice(e.resultIndex).map((x) => x[0].transcript).join(' '); setNote((n) => `${n} ${t}`.trim()) }
    r.onend = () => setListening(false)
    r.onerror = () => { setListening(false); setMsg('The microphone is not available. Type the note instead.') }
    setListening(true); r.start()
  }
  async function addNote() {
    if (!note.trim()) return
    await supabase.from('notes').insert({ project_id: p.id, owner_id: session.user.id, body: note.trim() })
    setNote(''); loadProjects()
  }
  async function remove(id) { await supabase.from('project_items').delete().eq('id', id); loadProjects() }
  async function share() {
    const { data, error } = await supabase.from('client_links').insert({ project_id: p.id, owner_id: session.user.id }).select().single()
    if (error) { setMsg('Could not create a client link.'); return }
    const url = `${window.location.origin}/c/${data.token}`
    setLink(url)
    try { await navigator.clipboard.writeText(url); setMsg('Client link copied. It shows no pricing and expires in 30 days.') } catch { setMsg('Client link ready below.') }
  }
  async function csv() {
    const rows = [['Item', 'Maker', 'Type', 'Repeat', 'Content', 'Lead time', 'Order by', 'Price', 'Link']]
      .concat(list.map(({ it }) => [it.title, it.maker, it.type, it.repeat, it.ground, it.lead_time, orderBy(p.install_date, it.lead_time)?.toLocaleDateString() || '', it.price, it.product_url || it.listing_url]))
    const text = rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')
    try { await navigator.clipboard.writeText(text); setMsg('Spec copied as CSV. Paste it into a spreadsheet or Programa.') } catch { setMsg('Copy was not allowed here.') }
  }
  async function del() { await supabase.from('projects').delete().eq('id', p.id); loadProjects() }

  return (
    <div>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
        <span className="tw" style={{ color: 'var(--ox)' }}>{p.install_date ? `Install ${fmtDate(p.install_date + 'T12:00')}` : 'No install date'}</span>
        <span className="tw" style={{ color: 'var(--soft)' }}>{list.length} saved</span>
      </div>
      <h2 style={{ marginTop: 6 }}>{p.name}</h2>
      <div className="acts" style={{ marginTop: 14 }}>
        <button className="link" onClick={share}>Share with client, no pricing</button>
        <button className="link" onClick={csv}>Copy spec as CSV</button>
        <button className="link" onClick={del}>Delete project</button>
      </div>
      {msg && <p className="note" role="status">{msg}</p>}
      {link && <p className="note" style={{ wordBreak: 'break-all' }}>{link}</p>}
      <div className="row" style={{ marginTop: 18 }}>
        <div style={{ flex: 1 }}><label htmlFor={`n-${p.id}`}>Note</label>
          <input id={`n-${p.id}`} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Type a note, or record one" /></div>
        {Speech && <button onClick={voice}>{listening ? 'Stop' : 'Voice note'}</button>}
        <button onClick={addNote}>Add</button>
      </div>
      {(p.notes || []).slice().sort((a, b) => b.created_at.localeCompare(a.created_at)).map((n) =>
        <div className="task" key={n.id}><span className="dot" style={{ background: 'var(--gold)' }} /><span>{n.body} <span className="note">{fmtDate(n.created_at)}</span></span></div>)}
      <div className="grid" style={{ marginTop: 28 }}>
        {list.length ? list.map(({ pi, it }) => <ProductCard key={pi.id} item={it} onRemove={() => remove(pi.id)} />)
          : <p className="note">Save pieces here from Ask the Desk or the Exchange.</p>}
      </div>
      <OrderLines title="Memos" lines={lines.filter((l) => l.is_memo)} />
      <OrderLines title="Orders" lines={lines.filter((l) => !l.is_memo)} />
    </div>
  )
}

export default function Projects() {
  const { projects, loadProjects, session, orders } = useStudio()
  const lines = orderLines(orders)
  const unfiled = lines.filter((l) => !l.project_id || !projects.some((p) => p.id === l.project_id))
  const [name, setName] = useState('')
  const [date, setDate] = useState('')
  const [openId, setOpenId] = useState(null)

  async function create(e) {
    e.preventDefault()
    if (!name.trim()) return
    await supabase.from('projects').insert({ name: name.trim(), install_date: date || null, owner_id: session.user.id })
    setName(''); setDate(''); loadProjects()
  }

  return (
    <main>
      <h1>Projects</h1>
      <p className="lede" style={{ marginTop: 6 }}>Each project keeps its own pieces, notes and dates.</p>
      <form onSubmit={create} className="panel row">
        <div style={{ flex: 2 }}><label htmlFor="pn">New project</label><input id="pn" value={name} onChange={(e) => setName(e.target.value)} placeholder="Highland Park dining room" /></div>
        <div style={{ flex: 1 }}><label htmlFor="pd">Install date</label><input id="pd" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <button className="pri">Create</button>
      </form>
      <div className="stack-cards">
        {projects.map((p, i) => {
          const isOpen = (openId || projects[0]?.id) === p.id
          const bg = TINTS[i % TINTS.length]
          return isOpen
            ? <article key={p.id} className="pcard open" style={{ background: bg }}><Project p={p} lines={lines.filter((l) => l.project_id === p.id)} /></article>
            : <button key={p.id} className="pcard closed" style={{ background: bg }} onClick={() => setOpenId(p.id)}>
                <span className="tw" style={{ display: 'block', color: 'var(--soft)' }}>{p.install_date ? `Install ${fmtDate(p.install_date + 'T12:00')}` : 'No install date'}</span>
                <span className="serif" style={{ fontSize: 22 }}>{p.name}</span>
              </button>
        })}
      </div>
      {!projects.length && <p className="note" style={{ marginTop: 24 }}>No projects yet. Create one for each room. Save fabrics, Exchange pieces and pillows to it, keep notes, and see your sisterandsewn.com orders and memos in one place. Add an install date and Studio will tell you when to order.</p>}
      {unfiled.length > 0 && <>
        <h2 style={{ marginTop: 48 }}>Orders and memos</h2>
        <p className="lede" style={{ marginTop: 6 }}>From sisterandsewn.com, with the email you sign in with. Choose a project for each one to keep it with the rest of the room.</p>
        <OrderLines title="Memos" lines={unfiled.filter((l) => l.is_memo)} />
        <OrderLines title="Orders" lines={unfiled.filter((l) => !l.is_memo)} />
      </>}
    </main>
  )
}
