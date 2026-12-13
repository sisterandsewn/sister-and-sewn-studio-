import { useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { weakPin } from '../lib/pin.js'

// Set or change the 6-digit PIN used to sign in next time, on any device.
// The PIN is stored as the account's password by Supabase Auth; the Studio never keeps it.
export default function SetPin({ changing, onDone, onSkip }) {
  const [pin, setPin] = useState('')
  const [again, setAgain] = useState('')
  const [msg, setMsg] = useState('')
  const [working, setWorking] = useState(false)

  const digits = (v) => v.replace(/\D/g, '').slice(0, 6)

  async function save(e) {
    e.preventDefault()
    if (!/^\d{6}$/.test(pin)) return setMsg('Your PIN is 6 digits.')
    if (weakPin(pin)) return setMsg('That PIN is too easy to guess. Choose six digits that are not all the same or in a row.')
    if (pin !== again) return setMsg('The two PINs do not match.')
    setWorking(true)
    setMsg('')
    const { error } = await supabase.auth.updateUser({ password: pin, data: { pin_set: true } })
    setWorking(false)
    if (!error) return onDone?.()
    const m = error.message || ''
    if (/reauth|recent|nonce/i.test(m)) setMsg('For your security, sign out and sign in with an emailed code, then set your PIN.')
    else if (/same|different from the old/i.test(m)) setMsg('That is already your PIN. Choose a new one, or go back.')
    else if (/weak|pwned|leaked|common/i.test(m)) setMsg('That PIN is too common. Choose another.')
    else setMsg('That did not save. Try again in a moment.')
  }

  return (
    <div className="center">
      <form onSubmit={save} className="stack setpin" style={{ width: 'min(420px, 100%)', textAlign: 'left' }}>
        <p className="eyebrow">Sign in faster</p>
        <h1 className="setpin-title">{changing ? 'Change your PIN' : 'Set a PIN'}</h1>
        <p className="note">Next time, sign in with your email and this 6-digit PIN on any phone or computer. No email needed.</p>
        <label htmlFor="new-pin">New PIN</label>
        <input id="new-pin" className="pin-input" type="password" inputMode="numeric" pattern="[0-9]*" maxLength={6} autoFocus required
          value={pin} onChange={(e) => setPin(digits(e.target.value))} autoComplete="new-password" placeholder="6 digits" />
        <label htmlFor="new-pin-again">Enter it again</label>
        <input id="new-pin-again" className="pin-input" type="password" inputMode="numeric" pattern="[0-9]*" maxLength={6} required
          value={again} onChange={(e) => setAgain(digits(e.target.value))} autoComplete="new-password" />
        <button className="pri" disabled={working}>Save PIN</button>
        {msg && <p className="note" role="status">{msg}</p>}
        <button type="button" className="link" style={{ alignSelf: 'center' }} onClick={onSkip}>{changing ? 'Go back' : 'Not now'}</button>
      </form>
    </div>
  )
}
