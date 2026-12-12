import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase.js'

// Shown to anyone signed in who is not yet an approved trade member. No catalog data reaches this screen.
export default function Pending({ profile, onSaved }) {
  const [f, setF] = useState({ full_name: profile?.full_name || '', studio_name: profile?.studio_name || '', website: profile?.website || '' })
  const [msg, setMsg] = useState('')
  const declined = profile?.trade_status === 'none'

  // On arrival: approves Shopify trade customers at once, otherwise lets Sister & Sewn know someone is waiting.
  useEffect(() => {
    if (declined || !profile?.id) return
    supabase.functions.invoke('trade-access', { body: { step: 'check' } }).then(({ data }) => {
      if (data?.status === 'approved') window.location.reload()
    })
  }, [profile?.id, declined])

  async function save(e) {
    e.preventDefault()
    const { error } = await supabase.from('profiles').update(f).eq('id', profile.id)
    setMsg(error ? 'That did not save. Try again in a moment.' : 'Thank you. We will be in touch by email.')
    if (!error) {
      supabase.functions.invoke('trade-access', { body: { step: 'details' } })
      onSaved?.()
    }
  }

  return (
    <div className="center">
      <form onSubmit={save} className="stack" style={{ width: 'min(460px, 100%)', textAlign: 'left' }}>
        <div style={{ textAlign: 'center' }}>
          <div className="brand" style={{ fontSize: 34 }}>Sister &amp; Sewn</div>
          <div className="mk" style={{ marginTop: 6 }}>Studio</div>
          <h1 style={{ fontSize: 34, marginTop: 28 }}>For the <span className="hl">trade</span></h1>
          <p className="note" style={{ marginTop: 12 }}>
            {declined
              ? 'The Studio is open to approved trade members. If you think this is a mistake, write to hello@sisterandsewn.com.'
              : 'The Studio is open to approved trade members. We review each account by hand, usually within two business days. Tell us about your studio below.'}
          </p>
          <p className="tw" style={{ color: 'var(--soft)', marginTop: 8 }}>{profile?.email}</p>
        </div>
        {!declined && <>
          <label htmlFor="fn">Your name</label>
          <input id="fn" required value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} autoComplete="name" />
          <label htmlFor="sn">Studio or firm</label>
          <input id="sn" required value={f.studio_name} onChange={(e) => setF({ ...f, studio_name: e.target.value })} autoComplete="organization" />
          <label htmlFor="ws">Website or Instagram</label>
          <input id="ws" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} autoComplete="url" />
          <button className="pri">Send for review</button>
          {msg && <p className="note" role="status">{msg}</p>}
        </>}
        <p className="note" style={{ textAlign: 'center' }}>
          Not yet a Trade First member? <a href="https://sisterandsewn.com/pages/apply-for-trade-access" target="_blank" rel="noreferrer">Apply for Trade First</a>
        </p>
        <button type="button" className="link" style={{ alignSelf: 'center' }} onClick={() => supabase.auth.signOut()}>Sign out</button>
      </form>
    </div>
  )
}
