import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { supabase, configured } from '../lib/supabase.js'
import Swatch from '../components/Swatch.jsx'
import { money } from '../lib/util.js'

// What a designer's client sees. The server returns only allow-listed fields: no trade prices, SKUs or partner names.
export default function ClientView() {
  const { token } = useParams()
  const [data, setData] = useState(undefined)
  useEffect(() => {
    if (!configured) return
    supabase.rpc('client_view', { p_token: token }).then(({ data: d }) => setData(d || null))
  }, [token])

  if (data === undefined) return <div className="center note">Opening…</div>
  if (!data) return <div className="center"><div><h2>This link has expired</h2><p className="note">Ask your designer for a new one.</p></div></div>
  return (
    <main>
      <p className="lbl" style={{ marginTop: 8 }}>Prepared by {data.project?.studio || 'your designer'}</p>
      <h1>{data.project?.name}</h1>
      <div className="grid" style={{ marginTop: 36 }}>
        {(data.items || []).map((it, i) => (
          <article className="card" key={i}>
            <Swatch item={{ id: it.title + i, title: it.title, image_url: it.image_url }} />
            {it.location && <div className="mk">{it.location}</div>}
            <h3>{it.title}</h3>
            {it.maker && <div className="meta">{it.maker}</div>}
            {it.price != null && <div className="meta">{money(it.price)}</div>}
          </article>
        ))}
      </div>
      <p className="note" style={{ marginTop: 48 }}>Shared privately through Sister &amp; Sewn Studio.</p>
    </main>
  )
}
