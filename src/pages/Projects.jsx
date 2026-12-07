import { useRef, useState } from 'react'
import { useStudio } from '../App.jsx'
import { supabase } from '../lib/supabase.js'
import ProductCard from '../components/ProductCard.jsx'
import { fmtDate, orderBy } from '../lib/util.js'

const Speech = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition)

function Project({ p }) {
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
    <section style={{ marginTop: 48 }}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
        <h2>{p.name}</h2>
        <span className="note">{p.install_date ? `Install ${fmtDate(p.install_date + 'T12:00')}` : 'No install date'}</span>
      </div>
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
          : <p className="note">Save pieces here from Ask the Desk or the Trade Exchange.</p>}
      </div>
    </section>
  )
}

export default function Projects() {
  const { projects, loadProjects, session } = useStudio()
  const [name, setName] = useState('')
  const [date, setDate] = useState('')

  async function create(e) {
    e.preventDefault()
    if (!name.trim()) return
    await supabase.from('projects').insert({ name: name.trim(), install_date: date || null, owner_id: session.user.id })
    setName(''); setDate(''); loadProjects()
  }

  return (
    <main>
      <h1>Projects</h1>
      <form onSubmit={create} className="panel row">
        <div style={{ flex: 2 }}><label htmlFor="pn">New project</label><input id="pn" value={name} onChange={(e) => setName(e.target.value)} placeholder="Highland Park dining room" /></div>
        <div style={{ flex: 1 }}><label htmlFor="pd">Install date</label><input id="pd" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <button className="pri">Create</button>
      </form>
      {projects.map((p) => <Project key={p.id} p={p} />)}
      {!projects.length && <p className="note" style={{ marginTop: 24 }}>No projects yet.</p>}
    </main>
  )
}
