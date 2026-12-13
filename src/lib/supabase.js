import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

// Read before the client starts, which can clear the address: a used or expired sign-in link
// comes back as #error=access_denied&error_code=otp_expired.
const hash = typeof window !== 'undefined' ? new URLSearchParams(window.location.hash.replace(/^#/, '')) : new URLSearchParams()
export const linkError = Boolean(hash.get('error') || hash.get('error_code'))

export const configured = Boolean(url && key)
export const supabase = configured ? createClient(url, key) : null
