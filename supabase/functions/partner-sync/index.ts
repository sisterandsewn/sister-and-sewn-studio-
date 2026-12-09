// Reads recirculation partners' own listings, with their permission, and refreshes partner_items.
// Haines Collection: their public Shopify product feed. Fabricland Folly: two eBay shops through eBay's Browse API.
// Secrets: EBAY_CLIENT_ID, EBAY_CLIENT_SECRET (eBay developer keys), EBAY_SELLERS (optional, comma separated seller usernames).
// Optional: HAINES_PRICE_MULTIPLIER and HAINES_CURRENCY once Haines confirms what unit the feed price is in. Until then prices show as "Price at Haines Collection".
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const strip = (h: string) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 1000)
const yardsFrom = (s: string) => { const m = String(s).match(/(\d+(?:\.\d+)?)\s*(?:yd|yds|yard|yards)\b/i); return m ? Number(m[1]) : null }

async function syncHaines(admin: ReturnType<typeof createClient>) {
  const mult = Number(Deno.env.get('HAINES_PRICE_MULTIPLIER') || 0)
  const currency = Deno.env.get('HAINES_CURRENCY') || null
  let count = 0
  for (let page = 1; page <= 40; page++) {
    const res = await fetch(`https://hainescollection.co.uk/products.json?limit=250&page=${page}`)
    if (!res.ok) break
    const { products } = await res.json()
    if (!products?.length) break
    const rows = products.map((p: Record<string, any>) => ({
      id: `haines:${p.id}`, partner_id: 'haines', external_id: String(p.id),
      title: p.title, maker: null, type: p.product_type || null, description: strip(p.body_html),
      yards: null, price: mult && p.variants?.[0]?.price ? Number(p.variants[0].price) * mult : null, currency,
      price_note: mult ? null : 'Price at Haines Collection',
      image_url: p.images?.[0]?.src || null, listing_url: `https://hainescollection.co.uk/products/${p.handle}`,
      available: (p.variants || []).some((v: { available: boolean }) => v.available),
      last_checked_at: new Date().toISOString(),
    }))
    const { error } = await admin.from('partner_items').upsert(rows, { onConflict: 'id' })
    if (error) throw new Error(`Haines save failed: ${error.message}`)
    count += rows.length
  }
  return count
}

async function syncEbay(admin: ReturnType<typeof createClient>) {
  const id = Deno.env.get('EBAY_CLIENT_ID'), secret = Deno.env.get('EBAY_CLIENT_SECRET')
  if (!id || !secret) return 'skipped: add EBAY_CLIENT_ID and EBAY_CLIENT_SECRET'
  const sellers = (Deno.env.get('EBAY_SELLERS') || 'fabriclandfolly,foundthebestfabric').split(',').map((s) => s.trim()).filter(Boolean)
  const tok = await fetch('https://api.ebay.com/identity/v1/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + btoa(`${id}:${secret}`) },
    body: 'grant_type=client_credentials&scope=https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope',
  }).then((r) => r.json())
  if (!tok.access_token) throw new Error('eBay sign-in failed: check the developer keys')
  let count = 0
  for (let offset = 0; offset < 5000; offset += 200) {
    const url = `https://api.ebay.com/buy/browse/v1/item_summary/search?q=fabric&limit=200&offset=${offset}&filter=${encodeURIComponent(`sellers:{${sellers.join('|')}}`)}`
    const res = await fetch(url, { headers: { Authorization: `Bearer ${tok.access_token}`, 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US' } })
    if (!res.ok) throw new Error(`eBay search failed: ${res.status}`)
    const data = await res.json()
    const list = data.itemSummaries || []
    if (!list.length) break
    const rows = list.map((it: Record<string, any>) => ({
      id: `fabricland-folly:${it.itemId}`, partner_id: 'fabricland-folly', external_id: it.itemId,
      title: it.title, maker: null, type: 'Fabric', description: null, yards: yardsFrom(it.title),
      price: it.price?.value ? Number(it.price.value) : null, currency: it.price?.currency || 'USD', price_note: null,
      image_url: it.image?.imageUrl || null, listing_url: it.itemWebUrl, available: true, last_checked_at: new Date().toISOString(),
    }))
    const { error } = await admin.from('partner_items').upsert(rows, { onConflict: 'id' })
    if (error) throw new Error(`eBay save failed: ${error.message}`)
    count += rows.length
    if (list.length < 200) break
  }
  return count
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  // Allow staff from the app, or a scheduled call with the service key.
  const auth = req.headers.get('Authorization') ?? ''
  if (!auth.includes(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)) {
    const user = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
    const { data } = await user.rpc('is_staff')
    if (!data) return json({ error: 'Staff only' }, 403)
  }
  const started = new Date().toISOString()
  const result: Record<string, unknown> = {}
  const body = await req.json().catch(() => ({}))
  const skip: string[] = Array.isArray(body?.skip) ? body.skip : []
  const { data: liveP } = await admin.from('partners').select('id').eq('active', true)
  const live = new Set((liveP || []).map((p: { id: string }) => p.id))
  if (!live.has('haines')) skip.push('haines')
  if (!live.has('fabricland-folly')) skip.push('fabricland-folly')
  if (!skip.includes('haines')) { try { result.haines = await syncHaines(admin) } catch (e) { result.haines = String(e) } }
  if (skip.includes('fabricland-folly')) result.fabricland_folly = 'paused'
  else { try { result.fabricland_folly = await syncEbay(admin) } catch (e) { result.fabricland_folly = String(e) } }
  // Anything not seen in this run has sold or been removed.
  for (const [pid, ok] of [['haines', typeof result.haines === 'number' && (result.haines as number) > 0], ['fabricland-folly', typeof result.fabricland_folly === 'number' && (result.fabricland_folly as number) > 0]] as const) {
    if (ok) await admin.from('partner_items').update({ available: false }).eq('partner_id', pid).lt('last_checked_at', started)
  }
  return json(result)
})
