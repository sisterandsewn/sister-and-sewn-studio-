// Keeps the Studio's catalog and the Exchange in step with the Sister & Sewn Shopify store. Read only: it never writes to Shopify products.
//
// How it runs
//  - "Sync from Shopify" in Admin (staff only) does a full pass and makes sure Shopify will notify this function of changes.
//  - Shopify then calls this function whenever a product is created, edited or deleted, or its stock changes.
//
// Secrets (Supabase > Edge Functions > Secrets):
//   SHOPIFY_SHOP            the store's myshopify domain, e.g. 1xpz3y-fc.myshopify.com
//   SHOPIFY_CLIENT_ID       from the Dev Dashboard app (Settings)
//   SHOPIFY_CLIENT_SECRET   from the Dev Dashboard app (Settings). Also used to check that webhook calls really come from Shopify.
// The app needs the read_products and read_inventory scopes and must be installed on the store.
// Orders and memos (Projects and Today) also need read_orders. Without it the catalog still syncs, and the
// order step reports that it could not read orders.
// Deploy with "Verify JWT" turned off: Shopify's calls carry a signature, not a Supabase sign-in. This function checks both itself.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0'

const API = '2026-07'
const SHOP = Deno.env.get('SHOPIFY_SHOP') || ''
const CID = Deno.env.get('SHOPIFY_CLIENT_ID') || ''
const SECRET = Deno.env.get('SHOPIFY_CLIENT_SECRET') || ''
const SELF_URL = `${Deno.env.get('SUPABASE_URL')}/functions/v1/shopify-sync`

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const admin = () => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

// ---------- Shopify access ----------
let token = '', tokenUntil = 0
async function shopToken() {
  if (token && Date.now() < tokenUntil) return token
  const res = await fetch(`https://${SHOP}/admin/oauth/access_token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: CID, client_secret: SECRET }),
  })
  const data = await res.json().catch(() => ({}))
  if (!data.access_token) throw new Error(`Shopify sign-in failed (${res.status}). Check SHOPIFY_SHOP, SHOPIFY_CLIENT_ID, SHOPIFY_CLIENT_SECRET, and that the app is installed.`)
  token = data.access_token
  tokenUntil = Date.now() + Math.max(60, (data.expires_in || 3600) - 300) * 1000
  return token
}
async function gql(query: string, variables: Record<string, unknown> = {}) {
  const res = await fetch(`https://${SHOP}/admin/api/${API}/graphql.json`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': await shopToken() },
    body: JSON.stringify({ query, variables }),
  })
  const data = await res.json()
  if (data.errors) throw new Error(`Shopify: ${JSON.stringify(data.errors).slice(0, 300)}`)
  return data.data
}

const FIELDS = `
  id legacyResourceId handle title productType vendor status tags onlineStoreUrl totalInventory
  featuredMedia { preview { image { url } } }
  collections(first: 20) { nodes { title handle } }
  variants(first: 50) { nodes { legacyResourceId title price sku availableForSale selectedOptions { name value } } }
  metafields(first: 60, namespace: "custom") { nodes { key value } }`

// ---------- Mapping: only what the store says, nothing invented ----------
type P = Record<string, any>
const txt = (v: unknown) => (v == null || String(v).trim() === '' ? null : String(v).trim())
const num = (v: unknown) => (v == null || v === '' || isNaN(Number(v)) ? null : Number(v))
// All Sister & Sewn catalog fabrics are 54 inches wide (stated by Sister & Sewn); pattern scale varies and is its own field.
// Not Exchange pieces (other houses), and a width set on the product itself always wins.
const HOUSE_WIDTH_IN = Number(Deno.env.get('HOUSE_PRINT_WIDTH_IN') || 54)
// Haines Classic Collection is printed in London at 132 to 140 cm depending on the design (stated by Sister & Sewn), shown as that range.
const HAINES_WIDTH = '132 to 140 cm'
const isHaines = (maker: unknown) => /haines/i.test(String(maker ?? ''))
const housePrinted = (type: unknown, maker: unknown, _title: unknown) => type === 'Fabric' && !/haines/i.test(String(maker ?? ''))
// Sister & Sewn wallpaper is 28 inches wide (stated by Sister & Sewn), unless the product says otherwise. Not Haines Collection.
const HOUSE_WALLPAPER_IN = Number(Deno.env.get('HOUSE_WALLPAPER_WIDTH_IN') || 28)
const houseWallpaper = (type: unknown, maker: unknown) => type === 'Wallpaper' && !/haines/i.test(String(maker ?? ''))
// A roll width stated in centimetres ("70 cm"), converted to inches for the calculator.
const cmInches = (v: unknown) => { const m = String(v ?? '').match(/(\d+(?:\.\d+)?)\s*cm\b/i); return m ? Math.round(Number(m[1]) / 2.54 * 10) / 10 : null }
const inches = (v: unknown) => { const m = String(v ?? '').match(/(\d+(?:\.\d+)?)\s*(?:in\b|inch|inches|"|″)/i); return m ? Number(m[1]) : null }

function mapProduct(p: P) {
  const mf: Record<string, string> = Object.fromEntries((p.metafields?.nodes || []).map((m: P) => [m.key, m.value]))
  const tags: string[] = p.tags || []
  const collections: string[] = (p.collections?.nodes || []).map((c: P) => c.title)
  // The Exchange collection (renamed from The Trade Exchange in December 2026): matched by handle or by either title.
  const inExchange = (p.collections?.nodes || []).some((c: P) => ['the-exchange', 'the-trade-exchange'].includes(c.handle) || ['The Exchange', 'The Trade Exchange'].includes(c.title))
  const variants: P[] = p.variants?.nodes || []
  const sample = variants.find((v) => /sample|memo/i.test(v.title))
  const main = variants.find((v) => v !== sample) || variants[0] || {}
  const type = txt(p.productType) || ''
  // Ready-to-ship pillows: their own group, whatever else they are tagged. Inserts and sewing add-ons are not shown.
  const pillow = type === 'Pillow' || /^\d+\s*x\s*\d+/i.test(type) || collections.includes('Ready-to-Ship Pillows')
  const exchange = pillow || tags.some((t) => t.toUpperCase() === 'TRADE') || inExchange
  const category = pillow ? 'pillow'
    : type === 'Wallpaper' ? 'wallpaper'
    : type === 'Trim' || tags.some((t) => /^trim$/i.test(t)) ? 'trim'
    : type === '' || type === 'Fabric' ? 'fabric' : 'other'
  const base = {
    shopify_product_id: String(p.legacyResourceId), handle: p.handle,
    type: txt(p.productType), pattern: txt(mf.pattern), scale: txt(mf.scale),
    repeat: txt(mf.fabric_repeat) || txt(mf.repeat) || txt(mf.wallpaper_pattern_repeat),
    price: num(main.price), image_url: p.featuredMedia?.preview?.image?.url || null,
    product_url: p.onlineStoreUrl || `https://sisterandsewn.com/products/${p.handle}`,
    collections: collections.join('; ') || null, tags: tags.join('; ') || null, updated_at: new Date().toISOString(),
  }
  if (exchange) {
    const house = p.title.includes(' · ') ? p.title.split(' · ')[0].trim() : null
    const size = p.title.match(/\d+(?:\.\d+)?\s*[″"”]?\s*[×x]\s*\d+(?:\.\d+)?\s*[″"”]/)
    const typeSize = type.match(/^(\d+)\s*x\s*(\d+)/i)
    return {
      kind: 'exchange' as const,
      row: {
        ...base, id: 'e' + p.legacyResourceId, title: p.title,
        original_house: house || txt(mf.maker) || txt(p.vendor),
        category,
        yards: num(mf.yardage) ?? (tags.includes('sold-by-the-yard') ? (p.totalInventory ?? null) : null), piece_size: txt(mf.piece_size) || (size ? size[0] : null) || (typeSize ? `${typeSize[1]}″ × ${typeSize[2]}″` : null),
        quantity_available: p.totalInventory ?? null,
        variant_id: main.legacyResourceId ? String(main.legacyResourceId) : null,
        status: p.status === 'ACTIVE' && (p.totalInventory ?? 0) > 0 ? 'available' : 'sold',
      },
    }
  }
  // The Studio's catalog is fabric and wallpaper from the collections and makers.
  if (type !== 'Fabric' && type !== 'Wallpaper') return { kind: 'skip' as const, id: String(p.legacyResourceId) }
  return {
    kind: 'catalog' as const,
    row: {
      ...base, id: 'p' + p.legacyResourceId, title: String(p.title).replace(/\s*-\s*(Fabric|Wallpaper)$/, ''),
      maker: txt(mf.maker) || txt(p.vendor), repeat_type: txt(mf.repeat_type), ground: txt(mf.fabric_ground),
      colourways: txt(mf.colourways),
      content: txt(mf.fabric_ground), lead_time: txt(mf.lead_time),
      sold_by_the_yard: mf.sold_by_the_yard === 'true',
      // Wallpaper sold by the roll (Claire Templer) states its own roll size and width; the 28-inch house width never applies.
      sold_by: txt(mf.wallpaper_sold_by), ship_note: /roll/i.test(String(mf.wallpaper_sold_by ?? '')) ? txt(mf.additional) : null,
      width_in: num(mf.width) ?? num(mf.fabric_width) ?? inches(mf.wallpaper_roll_width) ?? cmInches(mf.wallpaper_roll_width)
        ?? (housePrinted(p.productType, txt(mf.maker) || txt(p.vendor), p.title) ? HOUSE_WIDTH_IN : null)
        ?? (houseWallpaper(p.productType, txt(mf.maker) || txt(p.vendor)) && !/roll/i.test(String(mf.wallpaper_sold_by ?? '')) ? HOUSE_WALLPAPER_IN : null),
      width_text: txt(mf.width) || txt(mf.fabric_width) || txt(mf.wallpaper_roll_width)
        || (p.productType === 'Fabric' && isHaines(txt(mf.maker) || txt(p.vendor)) ? HAINES_WIDTH : null)
        || (housePrinted(p.productType, txt(mf.maker) || txt(p.vendor), p.title) ? `${HOUSE_WIDTH_IN} in` : null)
        || (houseWallpaper(p.productType, txt(mf.maker) || txt(p.vendor)) && !/roll/i.test(String(mf.wallpaper_sold_by ?? '')) ? `${HOUSE_WALLPAPER_IN} in` : null),
      sample_price: sample ? num(sample.price) : null, sku: txt(main.sku),
      // Each colourway's sample and by-the-yard options, so the Studio can add the right one to the website cart.
      variants: variants.filter((v) => v.legacyResourceId).map((v) => {
        const opt = (n: RegExp) => (v.selectedOptions || []).find((o: P) => n.test(o.name))?.value || null
        const order = opt(/order type/i) || v.title
        return {
          id: String(v.legacyResourceId), colourway: opt(/colou?rway|color|colour/i),
          kind: /sample|memo/i.test(order) ? 'sample' : 'yard', price: num(v.price), available: v.availableForSale !== false,
        }
      }),
    },
    active: p.status === 'ACTIVE',
  }
}


// ---------- Orders and memos (needs read_orders) ----------
// Copies each website order with its lines and shipments, read only. Shopify keeps carrier tracking up to date
// (in transit, delivered), so the Studio shows what Shopify knows and nobody marks anything by hand.
const ORDER_FIELDS = `
  id legacyResourceId name email createdAt cancelledAt displayFinancialStatus displayFulfillmentStatus
  lineItems(first: 100) { nodes { id title variantTitle quantity variant { legacyResourceId title product { legacyResourceId } } } }
  fulfillments(first: 20) { id displayStatus createdAt inTransitAt deliveredAt estimatedDeliveryAt
    trackingInfo(first: 5) { company number url }
    fulfillmentLineItems(first: 100) { nodes { quantity lineItem { id } } } }`

const legacy = (gid: string) => String(gid || '').split('/').pop() || ''
// A memo is a sample line (the website's "Sample" order type) or a memo box the team adds to a draft order.
const isMemo = (title: string, variantTitle: string | null) => /\b(sample|memo)\b/i.test(`${variantTitle || ''} ${title}`)

async function saveOrder(db: ReturnType<typeof admin>, o: P) {
  if (!o) return 'ignored'
  const email = (txt(o.email) || '').toLowerCase() || null
  let userId: string | null = null
  if (email) {
    // The Studio sign-in email (auth.users), never profiles.email, which designers can edit.
    const { data } = await db.rpc('user_for_email', { p_email: email })
    userId = data || null
  }
  const orderId = String(o.legacyResourceId)
  if (!userId) { // keep a link that staff made by hand
    const { data: prev } = await db.from('shop_orders').select('user_id').eq('id', orderId).maybeSingle()
    userId = prev?.user_id || null
  }
  const { error } = await db.from('shop_orders').upsert({
    id: orderId, name: o.name, email, user_id: userId, placed_at: o.createdAt,
    financial_status: o.displayFinancialStatus, fulfillment_status: o.displayFulfillmentStatus,
    cancelled_at: o.cancelledAt, updated_at: new Date().toISOString(),
  }, { onConflict: 'id' })
  if (error) throw new Error(error.message)

  const shipped: Record<string, number> = {}
  const shipments = (o.fulfillments || []).map((f: P) => {
    const lines = (f.fulfillmentLineItems?.nodes || []).map((n: P) => { const id = legacy(n.lineItem?.id); shipped[id] = (shipped[id] || 0) + Number(n.quantity || 0); return id })
    const t = (f.trackingInfo || [])[0] || {}
    return {
      id: legacy(f.id), order_id: orderId, status: f.displayStatus, carrier: txt(t.company), tracking_number: txt(t.number),
      tracking_url: /^https:\/\//.test(t.url || '') ? t.url : null,
      shipped_at: f.createdAt, in_transit_at: f.inTransitAt, delivered_at: f.deliveredAt, estimated_at: f.estimatedDeliveryAt, line_ids: lines,
    }
  })

  // Studio records by variant: Exchange pieces carry their variant id; catalog designs list theirs in variants.
  const productIds = (o.lineItems?.nodes || []).map((l: P) => l.variant?.product?.legacyResourceId).filter(Boolean).map(String)
  const known = new Set<string>()
  if (productIds.length) {
    const [{ data: ps }, { data: es }] = await Promise.all([
      db.from('products').select('id').in('id', productIds.map((id) => 'p' + id)),
      db.from('exchange_lots').select('id').in('id', productIds.map((id) => 'e' + id)),
    ])
    for (const r of [...(ps || []), ...(es || [])]) known.add(r.id)
  }
  const { data: existing } = await db.from('shop_order_lines').select('id, project_id, project_set_by_designer, arrived_at').eq('order_id', orderId)
  const keep = Object.fromEntries((existing || []).map((r: P) => [r.id, r]))
  const lines = (o.lineItems?.nodes || []).map((l: P) => {
    const id = legacy(l.id)
    const pid = l.variant?.product?.legacyResourceId ? String(l.variant.product.legacyResourceId) : null
    const itemId = pid ? (known.has('e' + pid) ? 'e' + pid : known.has('p' + pid) ? 'p' + pid : null) : null
    return {
      id, order_id: orderId, variant_id: l.variant?.legacyResourceId ? String(l.variant.legacyResourceId) : null, item_id: itemId,
      title: l.title, variant_title: txt(l.variantTitle), quantity: num(l.quantity), is_memo: isMemo(l.title, l.variantTitle),
      shipped_qty: shipped[id] || 0,
      // What the designer chose stays as they set it.
      project_id: keep[id]?.project_id ?? null, project_set_by_designer: keep[id]?.project_set_by_designer ?? false, arrived_at: keep[id]?.arrived_at ?? null,
    }
  })
  if (lines.length) { const r = await db.from('shop_order_lines').upsert(lines, { onConflict: 'id' }); if (r.error) throw new Error(r.error.message) }
  if (shipments.length) { const r = await db.from('shop_shipments').upsert(shipments, { onConflict: 'id' }); if (r.error) throw new Error(r.error.message) }
  if (userId) await db.rpc('attach_order_lines', { p_user: userId })
  return 'order'
}

async function saveOrderById(db: ReturnType<typeof admin>, gid: string) {
  const d = await gql(`query($id: ID!) { order(id: $id) { ${ORDER_FIELDS} } }`, { id: gid })
  return await saveOrder(db, d.order)
}

// Orders from the last 60 days (all that read_orders allows). Safe to run again.
async function syncOrders() {
  const db = admin()
  const since = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10)
  let after: string | null = null, count = 0
  for (let page = 0; page < 50; page++) {
    const d = await gql(`query($after: String, $q: String) { orders(first: 25, after: $after, query: $q, sortKey: CREATED_AT) { pageInfo { hasNextPage endCursor } nodes { ${ORDER_FIELDS} } } }`, { after, q: `created_at:>=${since}` })
    for (const o of d.orders.nodes) { await saveOrder(db, o); count++ }
    if (!d.orders.pageInfo.hasNextPage) break
    after = d.orders.pageInfo.endCursor
  }
  return count
}

// ---------- Saving ----------
async function saveOne(db: ReturnType<typeof admin>, p: P) {
  const m = mapProduct(p)
  if (m.kind === 'skip') { await removeOne(db, m.id); return 'removed' }
  if (m.kind === 'exchange') {
    await db.from('products').delete().eq('id', 'p' + p.legacyResourceId)
    const { error } = await db.from('exchange_lots').upsert(m.row, { onConflict: 'id' })
    if (error) throw new Error(error.message)
    return 'exchange'
  }
  await db.from('exchange_lots').update({ status: 'sold' }).eq('id', 'e' + p.legacyResourceId)
  if (!m.active) { await db.from('products').delete().eq('id', m.row.id); return 'removed' }
  const { error } = await db.from('products').upsert(m.row, { onConflict: 'id' })
  if (error) throw new Error(error.message)
  return 'catalog'
}

async function removeOne(db: ReturnType<typeof admin>, legacyId: string) {
  await db.from('products').delete().eq('id', 'p' + legacyId)
  await db.from('exchange_lots').update({ status: 'sold' }).eq('id', 'e' + legacyId)
}

async function fullSync() {
  const db = admin()
  const started = new Date().toISOString()
  const counts = { catalog: 0, exchange: 0, removed: 0 }
  let after: string | null = null
  for (let page = 0; page < 100; page++) {
    const d = await gql(`query($after: String) { products(first: 100, after: $after) { pageInfo { hasNextPage endCursor } nodes { ${FIELDS} } } }`, { after })
    for (const p of d.products.nodes) counts[(await saveOne(db, p)) as keyof typeof counts]++
    if (!d.products.pageInfo.hasNextPage) break
    after = d.products.pageInfo.endCursor
  }
  // Anything the store no longer has.
  await db.from('products').delete().lt('updated_at', started)
  await db.from('exchange_lots').update({ status: 'sold' }).lt('updated_at', started).eq('status', 'available')
  return counts
}

// Ask Shopify to tell this function about product and stock changes. Safe to run again.
const PRODUCT_TOPICS = ['PRODUCTS_CREATE', 'PRODUCTS_UPDATE', 'PRODUCTS_DELETE', 'INVENTORY_LEVELS_UPDATE']
const ORDER_TOPICS = ['ORDERS_CREATE', 'ORDERS_UPDATED', 'ORDERS_CANCELLED', 'FULFILLMENTS_CREATE', 'FULFILLMENTS_UPDATE', 'FULFILLMENT_EVENTS_CREATE']
async function ensureWebhooks(want: string[] = PRODUCT_TOPICS) {
  const d = await gql(`{ webhookSubscriptions(first: 50) { nodes { topic endpoint { __typename ... on WebhookHttpEndpoint { callbackUrl } } } } }`)
  const have = new Set((d.webhookSubscriptions.nodes || []).filter((n: P) => n.endpoint?.callbackUrl === SELF_URL).map((n: P) => n.topic))
  const added: string[] = []
  for (const topic of want.filter((t) => !have.has(t))) {
    const r = await gql(`mutation($topic: WebhookSubscriptionTopic!, $url: URL!) {
      webhookSubscriptionCreate(topic: $topic, webhookSubscription: { callbackUrl: $url, format: JSON }) { userErrors { message } } }`, { topic, url: SELF_URL })
    const errs = r.webhookSubscriptionCreate.userErrors
    if (errs?.length) throw new Error(`Webhook ${topic}: ${errs[0].message}`)
    added.push(topic)
  }
  return added
}

// ---------- Webhooks from Shopify ----------
async function validSignature(body: string, hmac: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)))
  const expected = btoa(String.fromCharCode(...sig))
  if (expected.length !== hmac.length) return false
  let diff = 0
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ hmac.charCodeAt(i)
  return diff === 0
}

async function handleWebhook(topic: string, payload: P) {
  const db = admin()
  if (topic.startsWith('orders/')) return await saveOrderById(db, payload.admin_graphql_api_id || `gid://shopify/Order/${payload.id}`)
  if (topic.startsWith('fulfillments/') || topic === 'fulfillment_events/create') {
    return payload.order_id ? await saveOrderById(db, `gid://shopify/Order/${payload.order_id}`) : 'ignored'
  }
  if (topic === 'products/delete') { await removeOne(db, String(payload.id)); return 'removed' }
  let gid: string | null = null
  if (topic === 'products/create' || topic === 'products/update') gid = payload.admin_graphql_api_id || `gid://shopify/Product/${payload.id}`
  if (topic === 'inventory_levels/update') {
    const d = await gql(`query($id: ID!) { inventoryItem(id: $id) { variant { product { id } } } }`, { id: `gid://shopify/InventoryItem/${payload.inventory_item_id}` })
    gid = d.inventoryItem?.variant?.product?.id || null
  }
  if (!gid) return 'ignored'
  const d = await gql(`query($id: ID!) { product(id: $id) { ${FIELDS} } }`, { id: gid })
  if (!d.product) { await removeOne(db, gid.split('/').pop()!); return 'removed' }
  return await saveOne(db, d.product)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (!SHOP || !CID || !SECRET) return json({ error: 'Add SHOPIFY_SHOP, SHOPIFY_CLIENT_ID and SHOPIFY_CLIENT_SECRET to the function secrets.' }, 500)

  const hmac = req.headers.get('X-Shopify-Hmac-Sha256')
  if (hmac) {
    const body = await req.text()
    if (!(await validSignature(body, hmac))) return json({ error: 'Bad signature' }, 401)
    try { return json({ ok: await handleWebhook(req.headers.get('X-Shopify-Topic') || '', JSON.parse(body)) }) }
    catch (e) { console.error(e); return json({ error: String(e) }, 500) }
  }

  // Manual run: staff from the app, or a scheduled call with the service key.
  const auth = req.headers.get('Authorization') ?? ''
  if (!auth.includes(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)) {
    const user = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
    const { data } = await user.rpc('is_staff')
    if (!data) return json({ error: 'Staff only' }, 403)
  }
  try {
    const counts = await fullSync()
    let webhooks: string[] | string = []
    try { webhooks = await ensureWebhooks() } catch (e) { webhooks = `not set up: ${e}` }
    // Orders are their own step, so a store app without read_orders still syncs the catalog.
    let orders: number | string = 0, orderUpdates: string[] | string = []
    try { orders = await syncOrders() } catch (e) { orders = `could not read orders (${String(e).slice(0, 160)})` }
    if (typeof orders === 'number') { try { orderUpdates = await ensureWebhooks(ORDER_TOPICS) } catch (e) { orderUpdates = `not set up: ${e}` } }
    return json({ ...counts, webhooks_added: webhooks, orders, order_updates_added: orderUpdates })
  } catch (e) { console.error(e); return json({ error: String(e) }, 500) }
})
