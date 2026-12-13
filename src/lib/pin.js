// Small device conveniences for PIN sign-in. Storage can be missing or blocked, so every call is guarded.
// The PIN itself is never stored here: it is the account password, kept by Supabase Auth.

function get(key) { try { return window.localStorage.getItem(key) } catch { return null } }
function set(key, value) { try { window.localStorage.setItem(key, value) } catch { /* storage unavailable */ } }
function drop(key) { try { window.localStorage.removeItem(key) } catch { /* storage unavailable */ } }

// The last email used on this device, to fill the sign-in form.
export function rememberedEmail() { return get('studio-email') || '' }
export function rememberEmail(email) { set('studio-email', email) }

// After signing in with an emailed code, offer to set (or reset) the PIN.
export function markCodeSignIn() { set('studio-code-sign-in', '1') }
export function cameFromCode() { return get('studio-code-sign-in') === '1' }
export function clearCodeSignIn() { drop('studio-code-sign-in') }

// A designer who chooses "Not now" is not asked again on this device until their next code sign-in.
export function pinSkipped(uid) { return get(`studio-pin-skip-${uid}`) === '1' }
export function skipPin(uid) { set(`studio-pin-skip-${uid}`, '1') }
export function unskipPin(uid) { drop(`studio-pin-skip-${uid}`) }

// PINs that are too easy to guess: one digit repeated, or a straight run up or down.
export function weakPin(pin) {
  if (/^(\d)\1{5}$/.test(pin)) return true
  const up = '0123456789012345', down = '9876543210987654'
  return up.includes(pin) || down.includes(pin)
}
