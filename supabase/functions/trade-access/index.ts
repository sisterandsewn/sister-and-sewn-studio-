// Runs for a signed-in designer who is not yet approved (called from the waiting screen).
// 1. If their sign-in email matches a Shopify Trade First customer (tagged trade, TRADE or DND-TRADE, as on the website), approves them at once.
// 2. Otherwise tells Sister & Sewn: posts to a Zapier catch hook that emails hello@sisterandsewn.com.
// Secrets: SHOPIFY_SHOP, SHOPIFY_CLIENT_ID, SHOPIFY_CLIENT_SECRET (shared with shopify-sync; the app needs read_customers),
//          SIGNUP_ALERT_HOOK (the Zapier catch hook URL). SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const SHOP = Deno.env.get('SHOPIFY_SHOP') || ''
const CID = Deno.env.get('SHOPIFY_CLIENT_ID') || ''
const SECRET = Deno.env.get('SHOPIFY_CLIENT_SECRET') || ''
const HOOK = Deno.env.get('SIGNUP_ALERT_HOOK') || ''
// The tags sisterandsewn.com treats as a trade account (sections/dnd-studio.liquid). Exact matches only.
const TRADE_TAGS = ['trade', 'dnd-trade']

async function shopifyToken() {
  const res = await fetch(`https://${SHOP}/admin/oauth/access_token`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: CID, client_secret: SECRET, grant_type: 'client_credentials' }),
  })
  const data = await res.json().catch(() => ({}))
  if (!data.access_token) throw new Error(`Shopify sign-in failed (${res.status})`)
  return data.access_token as string
}

// Returns true, false, or null when Shopify could not be asked (for example, the app lacks read_customers).
async function isShopifyTrade(email: string): Promise<boolean | null> {
  if (!SHOP || !CID || !SECRET) return null
  try {
    const token = await shopifyToken()
    const q = `email:"${email.replace(/["\\]/g, '')}"`
    const res = await fetch(`https://${SHOP}/admin/api/2026-10/graphql.json`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token },
      body: JSON.stringify({ query: 'query($q:String!){ customers(first:5, query:$q){ nodes{ tags defaultEmailAddress{ emailAddress } } } }', variables: { q } }),
    })
    const data = await res.json()
    if (data.errors) return null
    const nodes = data.data?.customers?.nodes || []
    return nodes.some((c: { defaultEmailAddress?: { emailAddress?: string }; tags: string[] }) =>
      String(c.defaultEmailAddress?.emailAddress || '').toLowerCase() === email.toLowerCase() && (c.tags || []).some((t) => TRADE_TAGS.includes(t.trim().toLowerCase())))
  } catch { return null }
}

async function alert(payload: Record<string, unknown>) {
  if (!HOOK) return false
  const res = await fetch(HOOK, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
  return res.ok
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const url = Deno.env.get('SUPABASE_URL')!
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') || '' } } })
  const { data: { user } } = await asUser.auth.getUser()
  if (!user?.email) return json({ error: 'Not signed in' }, 401)
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const body = await req.json().catch(() => ({}))
  const step = body?.step === 'details' ? 'details' : 'check'

  const { data: p } = await admin.from('profiles').select('*').eq('id', user.id).single()
  if (!p) return json({ error: 'No profile' }, 404)
  if (p.trade_status === 'approved' || ['staff', 'admin'].includes(p.role)) return json({ status: 'approved' })
  if (p.trade_status === 'none') return json({ status: 'declined' })

  const admin_link = 'https://studio.sisterandsewn.com/admin'
  if (step === 'check') {
    const trade = await isShopifyTrade(user.email)
    if (trade) {
      await admin.from('profiles').update({ trade_status: 'approved' }).eq('id', user.id)
      await alert({ kind: 'auto_approved', email: user.email, admin_link })
      return json({ status: 'approved', via: 'shopify_trade' })
    }
    if (!p.signup_alerted_at) {
      const sent = await alert({ kind: 'new_signup', email: user.email, shopify_checked: trade === null ? 'could not check Shopify' : 'not a Shopify trade customer', admin_link })
      if (sent) await admin.from('profiles').update({ signup_alerted_at: new Date().toISOString() }).eq('id', user.id)
    }
    return json({ status: 'pending' })
  }
  // The designer has told us about their studio.
  await alert({ kind: 'details', email: user.email, name: p.full_name || '', studio: p.studio_name || '', website: p.website || '', admin_link })
  return json({ status: 'pending' })
})
