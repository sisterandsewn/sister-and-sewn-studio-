import { useState } from 'react'
import { useStudio } from '../App.jsx'
import { supabase } from '../lib/supabase.js'
import ProductCard from '../components/ProductCard.jsx'

const QUICK = ['Powder bath', 'Pillows', 'Roman shade', 'Chair seats', 'Drapery', 'Headboard']

const toBase64 = (file) => new Promise((res, rej) => {
  const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(file)
})

export default function Ask() {
  const { items, addItems, projects, session } = useStudio()
  const [text, setText] = useState('')
  const [file, setFile] = useState(null)
  const [projectId, setProjectId] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [sent, setSent] = useState('')

  async function search(e) {
    e.preventDefault()
    if (!text.trim() && !file) return
    setBusy(true); setResult(null); setSent('')
    const body = { query: text.trim() || 'Find fabric or wallpaper that goes with this photo' }
    if (file) body.image = { data: await toBase64(file), media_type: file.type || 'image/jpeg' }
    const { data, error } = await supabase.functions.invoke('desk-search', { body })
    setBusy(false)
    if (error || !data) { setResult({ error: true }); return }
    if (data.partner_items?.length) addItems(data.partner_items.map((p) => ({ ...p, src: 'partner' })))
    setResult(data)
  }

  async function handToDesk() {
    const { error } = await supabase.from('sourcing_requests').insert({
      user_id: session.user.id, brief: text.trim(), project_id: projectId || null,
      shown_ids: (result?.picks || []).map((p) => p.id),
    })
    setSent(error ? 'That did not send. Try again in a moment.' : 'Sent to the Desk. Cassidy or Tara will reply here, usually within one business day.')
  }

  const picks = (result?.picks || []).map((p) => ({ ...p, item: items[p.id] })).filter((p) => p.item)
  const group = (src) => picks.filter((p) => p.item.src === src)
  const sections = [['catalog', 'From Sister & Sewn'], ['exchange', 'From the Trade Exchange'], ['partner', 'From our recirculation partners']]

  return (
    <main>
      <h1>Ask the Desk</h1>
      <p className="note">Describe what you need, or add a photo. Studio searches the Sister &amp; Sewn collections, the Trade Exchange, Haines Collection and Fabricland Folly.</p>
      <div className="chips">{QUICK.map((q) => <button key={q} type="button" onClick={() => setText(`${q}: `)}>{q}</button>)}</div>
      <form onSubmit={search} className="stack">
        <label htmlFor="q">Your request</label>
        <textarea id="q" className="brief" rows={3} value={text} onChange={(e) => setText(e.target.value)}
          placeholder="Drapery linen for a dining room, small scale, about 18 yards, needed by March" />
        <div className="row">
          <div style={{ flex: 1 }}><label htmlFor="img">Photo</label><input id="img" type="file" accept="image/*" onChange={(e) => setFile(e.target.files[0] || null)} /></div>
          <div style={{ flex: 1 }}><label htmlFor="pr">Project</label>
            <select id="pr" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">No project</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select></div>
          <button className="pri" disabled={busy}>{busy ? 'Searching' : 'Search'}</button>
        </div>
      </form>
      {busy && <p className="note" role="status">Searching the collections, the Exchange and our partners…</p>}
      {result?.error && <p className="note">The search did not finish. Try again, or hand this to the Desk.</p>}
      {result && !result.error && <>
        {result.restated && <p className="serif" style={{ fontSize: 26, fontStyle: 'italic', marginTop: 36 }}>{result.restated}</p>}
        {sections.map(([src, title]) => group(src).length > 0 && <div key={src}>
          <p className="lbl">{title} · {group(src).length}</p>
          <div className="grid">{group(src).map((p) => <ProductCard key={p.id} item={p.item} why={p.why} projectId={projectId} />)}</div>
        </div>)}
        {!picks.length && <p className="note" style={{ marginTop: 24 }}>Nothing fits this yet.</p>}
        {result.gap && <p className="note">{result.gap}</p>}
      </>}
      {(result || text) && <button className="cta" onClick={handToDesk} disabled={!text.trim()}>Not quite right? Hand this to the Desk. <span aria-hidden="true">→</span></button>}
      {sent && <p className="note" role="status">{sent}</p>}
    </main>
  )
}
