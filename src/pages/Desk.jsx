import { useCallback, useEffect, useState } from 'react'
import { useStudio } from '../App.jsx'
import { supabase } from '../lib/supabase.js'
import { fmtDate } from '../lib/util.js'

// Staff only. AI drafts, a person approves. Nothing reaches a designer until "Approve and send".
function Request({ r, name, onDone }) {
  const { items, addItems, profile } = useStudio()
  const [reply, setReply] = useState(r.reply || '')
  const [options, setOptions] = useState(r.option_ids || [])
  const [state, setState] = useState('')
  const [photo, setPhoto] = useState('')
  const [find, setFind] = useState('')
  const looking = r.kind === 'looking_for'

  // Request photos are private: staff see them through a link that lasts an hour.
  useEffect(() => {
    if (!r.photo_path) return
    supabase.storage.from('request-photos').createSignedUrl(r.photo_path, 3600).then(({ data }) => setPhoto(data?.signedUrl || ''))
  }, [r.photo_path])

  const q = find.trim().toLowerCase()
  const found = q.length < 2 ? [] : Object.values(items)
    .filter((it) => it.src === 'exchange' && !options.includes(it.id) && `${it.title} ${it.maker || ''} ${it.colour || ''}`.toLowerCase().includes(q)).slice(0, 6)

  async function draft() {
    setState('Drafting…')
    const { data, error } = await supabase.functions.invoke('desk-search', { body: { query: r.brief, draft: true } })
    if (error || !data) { setState('The draft did not finish. Try again.'); return }
    if (data.partner_items?.length) addItems(data.partner_items.map((p) => ({ ...p, src: 'partner' })))
    setOptions((data.picks || []).map((p) => p.id)); setReply(data.reply || ''); setState('Draft ready. Edit before sending.')
  }
  async function send() {
    if (!reply.trim()) { setState('Write a reply first.'); return }
    const { error } = await supabase.from('sourcing_requests').update({
      reply: reply.trim(), option_ids: options, status: 'options_sent', replied_at: new Date().toISOString(), seen_by_designer: false,
      replied_by_name: (profile?.full_name || '').split(' ')[0] || 'Sister & Sewn',
    }).eq('id', r.id)
    setState(error ? 'That did not send.' : 'Sent.'); if (!error) onDone()
  }
  async function close() {
    const { error } = await supabase.from('sourcing_requests').update({ status: 'closed' }).eq('id', r.id)
    setState(error ? 'That did not save.' : 'Closed.'); if (!error) onDone()
  }

  return (
    <section className="panel">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <strong style={{ fontWeight: 500 }}>{name || 'A designer'}{looking ? ' · Looking for' : ''}</strong>
        <span className="badge">{r.status.replace('_', ' ')}{r.keep_watching ? ', keep watching' : ''}</span>
      </div>
      <p className="serif" style={{ fontSize: 24, fontStyle: 'italic', margin: '10px 0' }}>{r.brief}</p>
      <p className="tw" style={{ color: 'var(--soft)' }}>{[r.projects?.name || 'No project', r.colours, r.needed_by && `needed by ${fmtDate(r.needed_by + 'T12:00')}`, r.quantity, r.budget].filter(Boolean).join(' · ')}</p>
      {photo && <a href={photo} target="_blank" rel="noreferrer"><img src={photo} alt="The designer's photo" style={{ maxWidth: 220, maxHeight: 220, objectFit: 'cover', display: 'block', marginTop: 8 }} /></a>}
      {r.open_to?.length > 0 && <p className="note">Open to: {r.open_to.join(', ')}</p>}
      {options.length > 0 && <div className="note">Options: {options.map((id) => (
        <span key={id} style={{ marginRight: 12 }}>{items[id]?.title || id} <button className="link" onClick={() => setOptions((l) => l.filter((x) => x !== id))} aria-label={`Remove ${items[id]?.title || id}`}>remove</button></span>))}</div>}
      <label htmlFor={`f-${r.id}`}>Add an Exchange piece</label>
      <input id={`f-${r.id}`} value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search the Exchange by name, maker or colour" />
      {found.map((it) => <div className="task" key={it.id}><span className="dot" /><span style={{ flex: 1 }}>{it.title} <span className="note">{it.maker || 'The Exchange'}</span></span>
        <button className="link" onClick={() => { setOptions((l) => [...l, it.id]); setFind('') }}>Add</button></div>)}
      <label htmlFor={`r-${r.id}`}>Reply</label>
      <textarea id={`r-${r.id}`} rows={5} value={reply} onChange={(e) => setReply(e.target.value)} />
      <div className="row" style={{ marginTop: 12 }}>
        <button onClick={draft}>Draft with AI</button>
        <button className="pri" onClick={send}>Approve and send</button>
        {looking && <button onClick={close}>Close</button>}
      </div>
      {looking && r.keep_watching && r.status === 'options_sent' && <p className="note">Still watching. When a new piece comes in that fits, add it above and send again. The designer sees it on Today.</p>}
      {state && <p className="note" role="status">{state}</p>}
    </section>
  )
}


// Pillow reserve requests: approve to reserve it for 2 business days, or decline to free it.
function PillowRequests() {
  const { holds, items } = useStudio()
  const [names, setNames] = useState({})
  const [msg, setMsg] = useState('')
  const pending = Object.values(holds).filter((h) => h.reason === 'pillow_requested' && new Date(h.ends_at) > new Date())
  const ids = pending.map((h) => h.user_id).join(',')
  useEffect(() => {
    if (!ids) return
    supabase.from('profiles').select('id, full_name, studio_name, email').in('id', ids.split(',')).then(({ data }) =>
      setNames(Object.fromEntries((data || []).map((p) => [p.id, [p.full_name, p.studio_name].filter(Boolean).join(', ') || p.email]))))
  }, [ids])
  async function approve(lot) {
    const { data, error } = await supabase.rpc('approve_pillow_reserve', { p_lot: lot })
    setMsg(error ? error.message : `Reserved until ${fmtDate(data)}.`)
  }
  async function decline(lot) {
    const { error } = await supabase.from('holds').delete().eq('lot_id', lot)
    setMsg(error ? 'That did not go through.' : 'Declined. The pillow is available again.')
  }
  return (
    <>
      <p className="lbl">Pillow reserve requests · {pending.length}</p>
      {pending.map((h) => (
        <div className="task" key={h.lot_id}>
          <span className="dot" />
          <span style={{ flex: 1 }}>{items[h.lot_id]?.title || h.lot_id} <span className="note">{names[h.user_id] || 'A designer'} · lapses {fmtDate(h.ends_at)}</span></span>
          <button className="link" onClick={() => approve(h.lot_id)}>Approve, 2 business days</button>
          <button className="link" onClick={() => decline(h.lot_id)}>Decline</button>
        </div>
      ))}
      {!pending.length && <p className="note">No pillow requests.</p>}
      {msg && <p className="note" role="status">{msg}</p>}
    </>
  )
}

export default function Desk() {
  const [reqs, setReqs] = useState([])
  const [names, setNames] = useState({})
  const [searches, setSearches] = useState([])

  const load = useCallback(async () => {
    const { data } = await supabase.from('sourcing_requests').select('*, projects(name)').order('created_at', { ascending: false }).limit(100)
    setReqs(data || [])
    const ids = [...new Set((data || []).map((r) => r.user_id))]
    if (ids.length) {
      const { data: ps } = await supabase.from('profiles').select('id, full_name, studio_name').in('id', ids)
      setNames(Object.fromEntries((ps || []).map((p) => [p.id, [p.full_name, p.studio_name].filter(Boolean).join(', ')])))
    }
    const { data: s } = await supabase.from('searches').select('*').order('created_at', { ascending: false }).limit(40)
    setSearches(s || [])
  }, [])
  useEffect(() => { load() }, [load])

  const open = reqs.filter((r) => r.status !== 'closed')
  const unmatched = searches.filter((s) => s.had_match === false)
  return (
    <main>
      <h1>The Desk</h1>
      <p className="note">Requests from designers. Draft with AI, edit, then send. Nothing reaches a designer until you approve it.</p>
      <PillowRequests />
      <p className="lbl">Open requests · {open.length}</p>
      <div className="stack">{open.map((r) => <Request key={r.id} r={r} name={names[r.user_id]} onDone={load} />)}</div>
      {!open.length && <p className="note">No open requests.</p>}
      <p className="lbl">Searches with no match · {unmatched.length}</p>
      {unmatched.map((s) => <div className="task" key={s.id}><span className="dot" /><span>{s.query} <span className="note">{fmtDate(s.created_at)}</span></span></div>)}
      <p className="lbl">All recent searches</p>
      {searches.map((s) => <div className="task" key={s.id}><span className="dot" style={{ background: 'var(--gold)' }} /><span>{s.query}</span></div>)}
    </main>
  )
}
