import { useCallback, useEffect, useState } from 'react'
import { useStudio } from '../App.jsx'
import { supabase } from '../lib/supabase.js'
import ProductCard from '../components/ProductCard.jsx'
import { fmtDate } from '../lib/util.js'

// "Looking for": a designer who cannot wait for a fabric tells the Desk what they need. The team answers
// with what they have, and with "keep watching" on the request stays open for pieces that come in later.
const STATUS = { new: 'Sent', in_progress: 'The Desk is looking', options_sent: 'The Desk answered', ordered: 'Ordered' }

export default function LookingFor() {
  const { session, projects, items } = useStudio()
  const [what, setWhat] = useState('')
  const [colours, setColours] = useState('')
  const [qty, setQty] = useState('')
  const [needed, setNeeded] = useState('')
  const [projectId, setProjectId] = useState('')
  const [watch, setWatch] = useState(true)
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [open, setOpen] = useState([])

  const load = useCallback(async () => {
    const { data } = await supabase.from('sourcing_requests')
      .select('id, brief, colours, quantity, needed_by, status, reply, option_ids, replied_by_name, keep_watching, created_at, project_id')
      .eq('user_id', session.user.id).eq('kind', 'looking_for').neq('status', 'closed')
      .order('created_at', { ascending: false })
    setOpen(data || [])
  }, [session])
  useEffect(() => { load() }, [load])

  async function send(e) {
    e.preventDefault()
    if (!what.trim()) return
    setBusy(true); setMsg('')
    let photo_path = null
    if (file) {
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'jpg'
      const path = `${session.user.id}/${Date.now()}.${ext}`
      const { error: up } = await supabase.storage.from('request-photos').upload(path, file, { contentType: file.type || 'image/jpeg' })
      if (up) { setBusy(false); setMsg('The photo did not upload. Try a smaller photo, or send without one.'); return }
      photo_path = path
    }
    const { error } = await supabase.from('sourcing_requests').insert({
      user_id: session.user.id, kind: 'looking_for', brief: what.trim(), colours: colours.trim() || null,
      quantity: qty.trim() || null, needed_by: needed || null, project_id: projectId || null,
      keep_watching: watch, photo_path, open_to: ['The Exchange'],
    })
    setBusy(false)
    if (error) { setMsg('That did not send. Try again in a moment.'); return }
    setWhat(''); setColours(''); setQty(''); setNeeded(''); setFile(null); e.target.reset()
    setMsg(watch
      ? 'Sent to the Desk. Cassidy or Tara will tell you what they have, and keep watching for it after that.'
      : 'Sent to the Desk. Cassidy or Tara will tell you what they have, usually within one business day.')
    load()
  }

  async function close(id) {
    await supabase.from('sourcing_requests').update({ status: 'closed', seen_by_designer: true }).eq('id', id)
    load()
  }

  return (
    <main>
      <h1>Looking for</h1>
      <p className="lede" style={{ marginTop: 6 }}>Need a fabric and can't wait for it? Tell us what you're after. We'll check the Exchange and the studio, and if you'd like, we'll keep watching as new pieces come in.</p>
      <form onSubmit={send} className="archive" style={{ marginTop: 20 }}>
        <label className="fld" htmlFor="lf-what">What you're looking for</label>
        <textarea id="lf-what" rows={3} value={what} onChange={(e) => setWhat(e.target.value)} placeholder="A pattern name, or a description: a small-scale blue and white floral linen for a breakfast room" />
        <div className="row">
          <div style={{ flex: 1 }}><label className="fld" htmlFor="lf-col">Colours</label><input id="lf-col" value={colours} onChange={(e) => setColours(e.target.value)} placeholder="Indigo, cream" /></div>
          <div style={{ flex: 1 }}><label className="fld" htmlFor="lf-qty">Yards</label><input id="lf-qty" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="4 yd" /></div>
        </div>
        <div className="row">
          <div style={{ flex: 1 }}><label className="fld" htmlFor="lf-pr">Project</label>
            <select id="lf-pr" value={projectId} onChange={(e) => setProjectId(e.target.value)}><option value="">No project</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
          <div style={{ flex: 1 }}><label className="fld" htmlFor="lf-by">Needed by</label><input id="lf-by" type="date" value={needed} onChange={(e) => setNeeded(e.target.value)} /></div>
        </div>
        <label className="fld" htmlFor="lf-img">Photo</label>
        <input id="lf-img" type="file" accept="image/*" capture="environment" onChange={(e) => setFile(e.target.files[0] || null)} />
        <label className="row" style={{ alignItems: 'center', marginTop: 14, gap: 10 }}>
          <input type="checkbox" checked={watch} onChange={(e) => setWatch(e.target.checked)} style={{ width: 'auto' }} />
          <span>Keep watching for this after the first answer</span>
        </label>
        <button className="cta" style={{ background: 'var(--ox)', marginTop: 18 }} disabled={busy || !what.trim()}>{busy ? 'Sending' : 'Send to the Desk'} <span aria-hidden="true">→</span></button>
      </form>
      {msg && <p className="note" role="status">{msg}</p>}

      {open.length > 0 && <h2 style={{ marginTop: 48 }}>Still looking</h2>}
      {open.map((r) => (
        <section key={r.id} className="letter" style={{ marginTop: 20 }}>
          <div className="record-head" style={{ borderColor: 'var(--gold)' }}>
            <span className="tw" style={{ color: 'var(--ox)' }}>{STATUS[r.status] || 'Sent'}{r.keep_watching ? ', still watching' : ''}</span>
            <span className="tw" style={{ color: 'var(--soft)' }}>{fmtDate(r.created_at)}</span>
          </div>
          <p className="serif" style={{ fontSize: 22, fontStyle: 'italic', margin: '12px 0 6px' }}>{r.brief}</p>
          <p className="note" style={{ margin: 0 }}>{[r.colours, r.quantity, r.needed_by && `needed by ${fmtDate(r.needed_by + 'T12:00')}`].filter(Boolean).join(' · ')}</p>
          {r.reply && <>
            <p className="mk" style={{ marginTop: 18 }}>A note from {r.replied_by_name || 'the Desk'}</p>
            <p style={{ whiteSpace: 'pre-line' }}>{r.reply}</p>
          </>}
          {(r.option_ids || []).some((id) => items[id]) && (
            <div className="grid" style={{ marginTop: 18 }}>{r.option_ids.map((id) => items[id] && <ProductCard key={id} item={items[id]} />)}</div>
          )}
          <button className="link" style={{ marginTop: 14 }} onClick={() => close(r.id)}>Found it, close this</button>
        </section>
      ))}
    </main>
  )
}
