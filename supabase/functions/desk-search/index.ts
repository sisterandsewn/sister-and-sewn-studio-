// Ask the Desk: the AI searches only real records through a tool, and every pick is checked here before it is returned.
// Secrets: ANTHROPIC_API_KEY (required), ANTHROPIC_MODEL (optional).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

type Rec = Record<string, unknown> & { id: string }

const SYSTEM = `You are the sourcing desk for Sister & Sewn, an artist-led textile and wallcovering house.
You help interior designers find fabric and wallpaper. Use the search_catalog tool, several times with different keywords and filters, before answering.
Rules:
- Recommend only records returned by the tool, by their exact id.
- Never state a fact that is not in that record: no invented colors, widths, prices, stock or lead times.
- Prefer Sister & Sewn catalog items when they fit as well as anything else. Then Trade Exchange remnants and ready-to-ship pillows. Then partner listings.
- Records with source "catalog" are Sister & Sewn catalog items, including the Haines Classic Collection sold by Sister & Sewn. Only records with source "partner" are partner listings (Haines Collection's own shop, Fabricland Folly).
- Exchange records have a category: pillow (ready to ship), or fabric, wallpaper, trim (Trade Exchange remnants, ready to ship).
- Treat yardage needs as hard limits for Exchange and partner pieces, which are one-off.
- If nothing fits well, say what is missing in "gap".
Voice: calm and precise. No exclamation points, no em dashes, no urgency, never the word "cloth".
Answer with JSON only:
{"restated":"one sentence restating the brief","picks":[{"id":"exact record id","why":"one short sentence using only facts from that record"}],"gap":"empty, or one sentence"}
At most 6 picks.`

const tool = {
  name: 'search_catalog',
  description: 'Search Sister & Sewn fabric and wallpaper, ready-to-ship pillows, Trade Exchange remnants (fabric, wallpaper, trim) and recirculation partner listings. Returns real records only.',
  input_schema: {
    type: 'object',
    properties: {
      keywords: { type: 'string', description: 'Pattern names, makers, motifs, colors, materials, uses' },
      source: { type: 'string', enum: ['catalog', 'exchange', 'partner', 'any'] },
      type: { type: 'string', enum: ['Fabric', 'Wallpaper', 'Trim', 'Pillow'] },
      scale: { type: 'string', enum: ['Small', 'Medium', 'Large'], description: 'By the larger repeat side: Small under 7 in, Medium 7 to 18 in, Large over 18 in' },
      min_yards: { type: 'number' },
      max_price: { type: 'number' },
    },
  },
}

function words(s: string) {
  return String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2).slice(0, 8)
}
function orFilter(cols: string[], ws: string[]) {
  return ws.flatMap((w) => cols.map((c) => `${c}.ilike.%${w}%`)).join(',')
}
function score(r: Rec, ws: string[]) {
  const hay = JSON.stringify(r).toLowerCase()
  return ws.reduce((s, w) => s + (hay.includes(w) ? 1 : 0), 0)
}

async function search(db: ReturnType<typeof createClient>, input: Record<string, unknown>, seen: Map<string, Rec>) {
  const ws = words(String(input.keywords || ''))
  const src = String(input.source || 'any')
  const out: Rec[] = []
  if (src === 'any' || src === 'catalog') {
    let q = db.from('products').select('id,title,maker,type,pattern,scale,repeat,ground,width_text,colourways,lead_time,price,collections,tags').limit(60)
    if (ws.length) q = q.or(orFilter(['title', 'maker', 'pattern', 'ground', 'colourways', 'tags', 'collections'], ws))
    if (input.type === 'Fabric' || input.type === 'Wallpaper') q = q.eq('type', input.type as string)
    else if (input.type) q = q.eq('type', 'none')
    if (input.scale) q = q.eq('scale', input.scale as string)
    if (input.max_price) q = q.lte('price', input.max_price as number)
    const { data } = await q
    for (const r of data || []) out.push({ ...r, source: 'catalog' })
  }
  if (src === 'any' || src === 'exchange') {
    let q = db.from('exchange_lots').select('id,title,original_house,category,pattern,yards,piece_size,repeat,price,tags').eq('status', 'available').limit(60)
    if (ws.length) q = q.or(orFilter(['title', 'original_house', 'pattern', 'tags'], ws))
    if (input.type) q = q.eq('category', String(input.type).toLowerCase())
    if (input.min_yards) q = q.gte('yards', input.min_yards as number)
    if (input.max_price) q = q.lte('price', input.max_price as number)
    const { data } = await q
    for (const r of data || []) out.push({ ...r, source: 'exchange' })
  }
  // Only partners who are switched on (partners.active); a paused partner's listings are never searched.
  const { data: liveP } = await db.from('partners').select('id').eq('active', true)
  const live = (liveP || []).map((p: { id: string }) => p.id)
  if ((src === 'any' || src === 'partner') && live.length) {
    let q = db.from('partner_items').select('id,partner_id,title,maker,type,yards,price,currency,description,last_checked_at').eq('available', true).in('partner_id', live).limit(60)
    if (ws.length) q = q.or(orFilter(['title', 'maker', 'description'], ws))
    if (input.min_yards) q = q.gte('yards', input.min_yards as number)
    const { data } = await q
    for (const r of data || []) out.push({ ...r, description: String(r.description || '').slice(0, 200), source: 'partner' })
  }
  const ranked = out.map((r) => [r, score(r, ws)] as const).sort((a, b) => b[1] - a[1]).slice(0, 30).map((x) => x[0])
  for (const r of ranked) seen.set(r.id, r)
  return ranked
}

// A reason may only use numbers that appear in its record.
function grounded(why: string, rec: Rec) {
  const nums = String(why || '').match(/\d+(\.\d+)?/g) || []
  const hay = JSON.stringify(rec)
  return nums.every((n) => hay.includes(n)) ? String(why || '') : ''
}

async function claude(messages: unknown[], system: string) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': Deno.env.get('ANTHROPIC_API_KEY') ?? '', 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: Deno.env.get('ANTHROPIC_MODEL') ?? 'claude-sonnet-5-5', max_tokens: 2000, system, tools: [tool], messages }),
  })
  if (!res.ok) throw new Error(`AI request failed: ${res.status} ${await res.text()}`)
  return await res.json()
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const auth = req.headers.get('Authorization') ?? ''
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
    const { data: u } = await db.auth.getUser()
    if (!u?.user) return json({ error: 'Sign in first' }, 401)

    const { query, image, draft } = await req.json()
    const content: unknown[] = []
    if (image?.data) content.push({ type: 'image', source: { type: 'base64', media_type: image.media_type || 'image/jpeg', data: image.data } })
    content.push({ type: 'text', text: `Designer's request: ${String(query || '').slice(0, 1500)}${image?.data ? '\nDescribe the photo to yourself (colors, motif, scale) and search with those words.' : ''}` })

    const system = draft
      ? SYSTEM + '\nAlso include "reply": a warm, brief note from Cassidy or Tara to the designer introducing the options, in the same voice. Do not promise stock or dates that are not in the records.'
      : SYSTEM
    const messages: unknown[] = [{ role: 'user', content }]
    const seen = new Map<string, Rec>()
    let final = ''
    for (let i = 0; i < 6; i++) {
      const r = await claude(messages, system)
      messages.push({ role: 'assistant', content: r.content })
      const uses = (r.content || []).filter((c: { type: string }) => c.type === 'tool_use')
      if (!uses.length) { final = (r.content || []).filter((c: { type: string }) => c.type === 'text').map((c: { text: string }) => c.text).join(''); break }
      const results = []
      for (const t of uses) results.push({ type: 'tool_result', tool_use_id: t.id, content: JSON.stringify(await search(db, t.input || {}, seen)) })
      messages.push({ role: 'user', content: results })
    }

    const m = final.match(/\{[\s\S]*\}/)
    const parsed = m ? JSON.parse(m[0]) : { picks: [] }
    const picks = (parsed.picks || []).filter((p: { id: string }) => seen.has(p.id)).slice(0, 6)
      .map((p: { id: string; why: string }) => ({ id: p.id, why: grounded(p.why, seen.get(p.id)!) }))

    // Partner records go back whole, so the app can show them with their partner name.
    const partnerIds = picks.map((p: { id: string }) => p.id).filter((id: string) => id.includes(':'))
    let partner_items: unknown[] = []
    if (partnerIds.length) {
      const { data } = await db.from('partner_items').select('*, partners!inner(name, active)').in('id', partnerIds).eq('partners.active', true)
      partner_items = (data || []).map((r: Record<string, unknown> & { partners?: { name: string } }) => ({ ...r, partner_name: r.partners?.name }))
    }

    await db.from('searches').insert({ user_id: u.user.id, query: String(query || '').slice(0, 500), had_match: picks.length > 0, result_ids: picks.map((p: { id: string }) => p.id) })
    return json({ restated: parsed.restated || '', picks, gap: parsed.gap || '', reply: draft ? parsed.reply || '' : undefined, partner_items })
  } catch (e) {
    return json({ error: String(e) }, 500)
  }
})
