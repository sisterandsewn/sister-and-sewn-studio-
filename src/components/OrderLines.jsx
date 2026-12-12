import { useState } from 'react'
import { useStudio } from '../App.jsx'
import { supabase } from '../lib/supabase.js'
import { lineName, lineStatus, trackLabel } from '../lib/orders.js'

const STEP_COLOR = { ordered: 'var(--soft)', shipped: 'var(--ox)', delivered: 'var(--ok)', cancelled: 'var(--mt)' }

// One order line: what it is, where it stands, the tracking link, and the project it belongs to.
function Line({ line }) {
  const { items, projects, saveToProject, reloadOrders } = useStudio()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const st = lineStatus(line)
  const it = line.item_id ? items[line.item_id] : null
  const url = st.ship?.tracking_url

  async function setProject(pid) {
    setBusy(true); setMsg('')
    const { error } = await supabase.rpc('set_order_line_project', { p_line: line.id, p_project: pid || null })
    if (error) setMsg('That did not save. Try again in a moment.')
    else if (pid && line.item_id) await saveToProject(line.item_id, pid)
    await reloadOrders(); setBusy(false)
  }
  async function arrived(v) {
    setBusy(true)
    const { error } = await supabase.rpc('mark_memo_arrived', { p_line: line.id, p_arrived: v })
    if (error) setMsg('That did not save. Try again in a moment.')
    await reloadOrders(); setBusy(false)
  }

  return (
    <div className="record-row">
      <div className="thumb">{it?.image_url ? <img src={it.image_url} alt="" /> : null}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="tw" style={{ color: STEP_COLOR[st.step] }}>{st.label}</div>
        <div>{lineName(line)}{line.quantity > 1 ? `, ${line.quantity} ${line.is_memo ? 'memos' : 'units'}` : ''}</div>
        <div className="note" style={{ margin: '2px 0 0' }}>Order {line.order.name}{line.is_memo ? ', memo' : ''}</div>
        <div className="acts" style={{ marginTop: 6 }}>
          {url && <a href={url} target="_blank" rel="noreferrer">{trackLabel(st.ship)}</a>}
          {line.is_memo && st.step !== 'cancelled' && (line.arrived_at
            ? <button className="link" disabled={busy} onClick={() => arrived(false)}>Not arrived yet</button>
            : <button className="link" disabled={busy} onClick={() => arrived(true)}>Mark as arrived</button>)}
          <label className="pricemode">
            <span className="sr">Project for {lineName(line)}</span>
            <select value={line.project_id || ''} disabled={busy} onChange={(e) => setProject(e.target.value)} aria-label={`Project for ${lineName(line)}`}>
              <option value="">Not in a project</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        </div>
        {msg && <p className="note" role="status">{msg}</p>}
      </div>
    </div>
  )
}

// A list of order lines, newest first, under a heading. Shows nothing when there are none.
export default function OrderLines({ title, lines, empty }) {
  if (!lines.length && !empty) return null
  return (
    <section className="record" style={{ marginTop: 24 }}>
      <div className="record-head">
        <span className="serif" style={{ fontSize: 20 }}>{title}</span>
        <span className="tw" style={{ color: 'var(--soft)' }}>{lines.length}</span>
      </div>
      {lines.length ? lines.map((l) => <Line key={l.id} line={l} />) : <p className="note" style={{ margin: '12px 0 0' }}>{empty}</p>}
    </section>
  )
}
