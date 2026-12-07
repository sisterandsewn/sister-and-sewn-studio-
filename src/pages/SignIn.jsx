import { useState } from 'react'
import { supabase } from '../lib/supabase.js'

export default function SignIn() {
  const [email, setEmail] = useState('')
  const [state, setState] = useState('')

  async function send(e) {
    e.preventDefault()
    setState('sending')
    const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin } })
    setState(error ? 'error' : 'sent')
  }

  return (
    <div className="center">
      <form onSubmit={send} className="stack" style={{ width: 'min(420px, 100%)', textAlign: 'left' }}>
        <div style={{ textAlign: 'center' }}>
          <div className="brand" style={{ fontSize: 34 }}>Sister &amp; Sewn</div>
          <div className="mk" style={{ marginTop: 6 }}>Studio</div>
          <p className="note" style={{ marginTop: 24 }}>A sourcing companion for the interior design trade. Artist-led textiles and wallcoverings, the Trade Exchange, and a desk that finds the rest. Open to approved trade members.</p>
        </div>
        {state === 'sent'
          ? <p className="serif" style={{ fontSize: 24, textAlign: 'center' }}>Check your email for a sign-in link.</p>
          : <>
            <label htmlFor="email">Email</label>
            <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
            <button className="pri" disabled={state === 'sending'}>Send sign-in link</button>
            {state === 'error' && <p className="note">That did not go through. Check the address and try again.</p>}
          </>}
      </form>
    </div>
  )
}
