import { useEffect, useState } from 'react'
import { supabase, linkError } from '../lib/supabase.js'

// The one illustrated screen in the Studio: a painted room, then the way in.
export default function SignIn() {
  const [email, setEmail] = useState('')
  const [state, setState] = useState('')
  const [open, setOpen] = useState(false)

  // A used or expired sign-in link comes back with #error=... in the address. Say so, and open the form.
  useEffect(() => {
    if (linkError) {
      setState('expired')
      setOpen(true)
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
    }
  }, [])

  async function send(e) {
    e.preventDefault()
    setState('sending')
    const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin } })
    setState(error ? 'error' : 'sent')
  }

  return (
    <div className="welcome">
      <figure className="welcome-art">
        <img src="/img/studio-welcome-1400.jpg" srcSet="/img/studio-welcome-800.jpg 800w, /img/studio-welcome-1400.jpg 1400w"
          sizes="(max-width: 860px) 100vw, 50vw" alt="A painted room with pink walls, a sage chest of drawers, framed fabric swatches and an open balcony door" />
      </figure>
      <div className="welcome-head">
        <h1 className="welcome-name">Sister &amp; Sewn</h1>
        <p className="welcome-studio">Studio</p>
        <p className="welcome-lede">The trade companion to sisterandsewn.com. Artist-led textiles and wallcoverings, the Exchange, and a desk that finds the rest.</p>
      </div>
      <div className="welcome-actions">
        {!open && state !== 'sent' && (
          <button className="pri welcome-enter" onClick={() => setOpen(true)}>Enter the studio</button>
        )}
        {open && state !== 'sent' && (
          <form onSubmit={send} className="stack welcome-form">
            <label htmlFor="email">Email</label>
            <input id="email" type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
            <button className="pri" disabled={state === 'sending'}>Send sign-in link</button>
            {state === 'expired' && <p className="note" role="status">That link expired. Send a new one.</p>}
            {state === 'error' && <p className="note">That did not go through. Check the address and try again.</p>}
          </form>
        )}
        {state === 'sent' && <p className="serif welcome-sent">Check your email for a sign-in link.</p>}
        <p className="note welcome-trade">Open to approved trade members. <a href="https://sisterandsewn.com/pages/apply-for-trade-access" target="_blank" rel="noreferrer">Apply for Trade First</a></p>
      </div>
    </div>
  )
}
