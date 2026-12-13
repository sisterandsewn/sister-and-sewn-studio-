import { useEffect, useState } from 'react'
import { supabase, linkError } from '../lib/supabase.js'

// The one illustrated screen in the Studio: the Studio storefront logo on its red, then the way in.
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

  // Match the phone's browser bar to the welcome red while this screen is open.
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]')
    if (!meta) return
    const before = meta.getAttribute('content')
    meta.setAttribute('content', '#821D30')
    return () => meta.setAttribute('content', before)
  }, [])

  async function send(e) {
    e.preventDefault()
    setState('sending')
    const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin } })
    setState(error ? 'error' : 'sent')
  }

  return (
    <div className="welcome-page">
    <div className="welcome">
      <div className="welcome-head">
        <h1 className="welcome-logo">
          <picture>
            <source type="image/webp" srcSet="/img/studio-logo-640.webp 640w, /img/studio-logo-1100.webp 1100w" sizes="(max-width: 860px) 86vw, 480px" />
            <img src="/img/studio-logo-1100.png" width="1100" height="1032" alt="The Studio by Sister & Sewn: a striped-awning storefront with fabric in the windows" />
          </picture>
        </h1>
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
    </div>
  )
}
