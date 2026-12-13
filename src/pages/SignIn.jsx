import { useEffect, useState } from 'react'
import { supabase, linkError } from '../lib/supabase.js'
import { rememberEmail, rememberedEmail, markCodeSignIn, clearCodeSignIn } from '../lib/pin.js'

// The one illustrated screen in the Studio: the Studio storefront logo on its red, then the way in.
// Returning designers sign in with their email and a 6-digit PIN. The first time, or after a
// forgotten PIN, the Studio emails a code to type in here, which works inside the home-screen app.
export default function SignIn() {
  const [email, setEmail] = useState(() => rememberedEmail())
  const [pin, setPin] = useState('')
  const [code, setCode] = useState('')
  const [mode, setMode] = useState('pin') // 'pin' | 'code'
  const [state, setState] = useState('') // '' | 'working' | 'sent' | message key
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

  const cleanEmail = email.trim().toLowerCase()

  async function signInWithPin(e) {
    e.preventDefault()
    if (!/^\d{6}$/.test(pin)) { setState('pin-format'); return }
    setState('working')
    clearCodeSignIn()
    const { error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password: pin })
    if (error) {
      setPin('')
      setState(/rate|too many/i.test(error.message) ? 'slow-down' : 'pin-wrong')
      return
    }
    rememberEmail(cleanEmail)
  }

  async function sendCode(e) {
    e?.preventDefault()
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) { setState('email-needed'); return }
    setState('working')
    const { error } = await supabase.auth.signInWithOtp({ email: cleanEmail, options: { emailRedirectTo: window.location.origin } })
    if (error) { setState(/rate|too many|seconds/i.test(error.message) ? 'slow-down' : 'error'); return }
    setMode('code')
    setCode('')
    setState('sent')
  }

  async function signInWithCode(e) {
    e.preventDefault()
    const token = code.replace(/\D/g, '')
    if (token.length < 6) { setState('code-format'); return }
    setState('working')
    markCodeSignIn()
    const { error } = await supabase.auth.verifyOtp({ email: cleanEmail, token, type: 'email' })
    if (error) { setState('code-wrong'); return }
    rememberEmail(cleanEmail)
  }

  const messages = {
    expired: 'That link expired. Email yourself a code instead.',
    'pin-format': 'Your PIN is 6 digits.',
    'pin-wrong': 'That email and PIN do not match. Try again, or email yourself a code.',
    'slow-down': 'Too many tries for now. Wait a few minutes, or email yourself a code.',
    'email-needed': 'Enter your email first.',
    'code-format': 'Enter the code from the email.',
    'code-wrong': 'That code did not work. It may have expired. Send a new one.',
    error: 'That did not go through. Check the address and try again.',
  }
  const message = messages[state]
  const working = state === 'working'

  return (
    <div className="welcome-page">
    <div className="welcome">
      <div className="welcome-head">
        <h1 className="welcome-logo">
          <picture>
            <source type="image/webp" srcSet="/img/studio-logo-640.webp 640w, /img/studio-logo-1153.webp 1153w" sizes="(max-width: 860px) 86vw, 480px" />
            <img src="/img/studio-logo-1153.png" width="1153" height="1082" alt="The Studio by Sister & Sewn: a striped-awning storefront with fabric in the windows" />
          </picture>
        </h1>
        <p className="welcome-lede">The trade companion to sisterandsewn.com. Artist-led textiles and wallcoverings, the Exchange, and a desk that finds the rest.</p>
      </div>
      <div className="welcome-actions">
        {!open && (
          <button className="pri welcome-enter" onClick={() => setOpen(true)}>Enter the studio</button>
        )}

        {open && mode === 'pin' && (
          <form onSubmit={signInWithPin} className="stack welcome-form">
            <label htmlFor="email">Email</label>
            <input id="email" type="email" required autoFocus={!email} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" />
            <label htmlFor="pin">PIN</label>
            <input id="pin" className="pin-input" type="password" inputMode="numeric" pattern="[0-9]*" maxLength={6} required autoFocus={Boolean(email)}
              value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} autoComplete="current-password" placeholder="6 digits" />
            <button className="pri" disabled={working}>Sign in</button>
            {message && <p className="note" role="status">{message}</p>}
            <p className="note welcome-alt">First time here, or forgot your PIN? <button type="button" className="link welcome-link" onClick={sendCode} disabled={working}>Email me a code</button></p>
          </form>
        )}

        {open && mode === 'code' && (
          <form onSubmit={signInWithCode} className="stack welcome-form">
            <p className="note" role="status">{state === 'sent' ? `We sent a sign-in code to ${cleanEmail}. Enter it here.` : `Enter the code we sent to ${cleanEmail}.`}</p>
            <label htmlFor="code">Code</label>
            <input id="code" className="pin-input" type="text" inputMode="numeric" pattern="[0-9]*" maxLength={10} required autoFocus
              value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 10))} autoComplete="one-time-code" />
            <button className="pri" disabled={working}>Sign in</button>
            {message && state !== 'sent' && <p className="note" role="status">{message}</p>}
            <p className="note welcome-alt">
              <button type="button" className="link welcome-link" onClick={sendCode} disabled={working}>Send a new code</button>
              <span aria-hidden="true"> · </span>
              <button type="button" className="link welcome-link" onClick={() => { setMode('pin'); setState('') }}>Use my PIN</button>
            </p>
          </form>
        )}

        <p className="note welcome-trade">Open to approved trade members. <a href="https://sisterandsewn.com/pages/apply-for-trade-access" target="_blank" rel="noreferrer">Apply for Trade First</a></p>
      </div>
    </div>
    </div>
  )
}
