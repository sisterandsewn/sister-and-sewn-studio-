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

  return (
    <section className="panel">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <strong style={{ fontWeight: 500 }}>{name || 'A designer'}</strong>
        <span className="badge">{r.status.replace('_', ' ')}</span>
      </div>
      <p className="serif" style={{ fontSize: 24, fontStyle: 'italic', margin: '10px 0' }}>{r.brief}</p>
      <p className="tw" style={{ color: 'var(--soft)' }}>{[r.projects?.name || 'No project', r.needed_by && `needed by ${fmtDate(r.needed_by + 'T12:00')}`, r.quantity, r.budget].filter(Boolean).join(' · ')}</p>
      {r.open_to?.length > 0 && <p className="note">Open to: {r.open_to.join(', ')}</p>}
      {options.length > 0 && <p className="note">Options: {options.map((id) => items[id]?.title || id).join(' · ')}</p>}
      <label htmlFor={`r-${r.id}`}>Reply</label>
      <textarea id={`r-${r.id}`} rows={5} value={reply} onChange={(e) => setReply(e.target.value)} />
      <div className="row" style={{ marginTop: 12 }}>
        <button onClick={draft}>Draft with AI</button>
        <button className="pri" onClick={send}>Approve and send</button>
      </div>
      {state && <p className="note" role="status">{state}</p>}
    </section>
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
