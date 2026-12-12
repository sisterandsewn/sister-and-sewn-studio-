import { Link } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { parseCSV, fmtDate } from '../lib/util.js'

const num = (v) => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v))
const txt = (v) => (v === '' || v == null ? null : String(v))

function toProduct(r) {
  return {
    id: 'p' + r.shopify_product_id, shopify_product_id: r.shopify_product_id, handle: txt(r.handle),
    title: String(r.title || '').replace(/\s*-\s*(Fabric|Wallpaper)$/, ''), type: txt(r.type), maker: txt(r.maker),
    pattern: txt(r.pattern), scale: txt(r.scale), repeat: txt(r.repeat), repeat_type: txt(r.repeat_type), ground: txt(r.ground),
    width_in: num(r.width_in), content: txt(r.content), lead_time: txt(r.lead_time), sold_by_the_yard: r.sold_by_the_yard === 'true',
    price: num(r.price), sample_price: num(r.sample_price), sku: txt(r.sku), image_url: txt(r.image_url),
    product_url: txt(r.product_url), collections: txt(r.collections), tags: txt(r.tags), updated_at: new Date().toISOString(),
  }
}
function toLot(r) {
  return {
    id: 'e' + r.shopify_product_id, shopify_product_id: r.shopify_product_id, handle: txt(r.handle), title: r.title,
    original_house: txt(r.original_house), type: txt(r.type), pattern: txt(r.pattern), scale: txt(r.scale),
    yards: num(r.yards), piece_size: txt(r.piece_size), repeat: txt(r.repeat), price: num(r.price),
    quantity_available: num(r.quantity_available), image_url: txt(r.image_url), product_url: txt(r.product_url),
    collections: txt(r.collections), tags: txt(r.tags), status: r.status === 'available' ? 'available' : 'check',
    updated_at: new Date().toISOString(),
  }
}

// Trade First: new accounts wait here until staff approve them.
function TradeAccess() {
  const [rows, setRows] = useState([])
  const load = () => supabase.from('profiles').select('id, email, full_name, studio_name, website, trade_status, created_at')
    .neq('trade_status', 'approved').order('created_at', { ascending: false }).then(({ data }) => setRows(data || []))
  useEffect(() => { load() }, [])
  async function set(id, trade_status) { await supabase.from('profiles').update({ trade_status }).eq('id', id); load() }
  const waiting = rows.filter((r) => r.trade_status === 'pending')
  return (
    <>
      <p className="lbl">Trade First approvals</p>
      {!waiting.length && <p className="note">No one is waiting for approval.</p>}
      {waiting.map((r) => (
        <div className="record-row" key={r.id} style={{ alignItems: 'flex-start' }}>
          <div style={{ flex: 1 }}>
            <div className="tw" style={{ color: 'var(--soft)' }}>Signed up {fmtDate(r.created_at)}</div>
            <div className="serif" style={{ fontSize: 22 }}>{r.full_name || 'Name not provided'}{r.studio_name ? ` · ${r.studio_name}` : ''}</div>
            <div className="note">{r.email}{r.website ? ` · ${r.website}` : ''}</div>
          </div>
          <div className="acts" style={{ borderTop: 0, marginTop: 0 }}>
            <button className="link" onClick={() => set(r.id, 'approved')}>Approve</button>
            <button className="link" onClick={() => set(r.id, 'none')}>Decline</button>
          </div>
        </div>
      ))}
    </>
  )
}

export default function Admin() {
  const [log, setLog] = useState([])
  const [gaps, setGaps] = useState(null)
  const [partners, setPartners] = useState([])
  const say = (m) => setLog((l) => [m, ...l])

  async function loadGaps() {
    const [{ data: p }, { data: l }, { data: pt }] = await Promise.all([
      supabase.from('products').select('title, width_in, width_text, repeat, scale, ground, type').in('type', ['Fabric', 'Wallpaper']),
      supabase.from('exchange_lots').select('title, yards, piece_size, status'),
      supabase.from('partners').select('*'),
    ])
    setPartners(pt || [])
    setGaps({
      width: (p || []).filter((r) => !r.width_in && !r.width_text).length, repeat: (p || []).filter((r) => !r.repeat).length,
      scale: (p || []).filter((r) => !r.scale).length, content: (p || []).filter((r) => !r.ground).length,
      yards: (l || []).filter((r) => !r.yards && !r.piece_size).length, check: (l || []).filter((r) => r.status === 'check').length,
      total: (p || []).length,
    })
  }
  useEffect(() => { loadGaps() }, [])

  async function importFile(e, kind) {
    const file = e.target.files[0]; if (!file) return
    const rows = parseCSV(await file.text())
    const recs = rows.filter((r) => r.shopify_product_id).map(kind === 'products' ? toProduct : toLot)
    const table = kind === 'products' ? 'products' : 'exchange_lots'
    for (let i = 0; i < recs.length; i += 200) {
      const { error } = await supabase.from(table).upsert(recs.slice(i, i + 200), { onConflict: 'id' })
      if (error) { say(`Import stopped: ${error.message}`); return }
    }
    say(`Imported ${recs.length} rows into ${kind === 'products' ? 'the catalog' : 'the Exchange'}. Reload the app to see them.`)
    loadGaps()
  }

  async function syncShopify() {
    say('Reading the Shopify store…')
    const { data, error } = await supabase.functions.invoke('shopify-sync', { body: {} })
    if (error || data?.error) { say(`Shopify sync did not finish: ${data?.error || error.message}`); return }
    const live = (w) => Array.isArray(w) ? (w.length ? 'turned on' : 'already on') : w
    const orders = data.orders === undefined ? '' : typeof data.orders === 'number'
      ? ` Orders: ${data.orders} from the last 60 days, order updates ${live(data.order_updates_added)}.`
      : ` Orders: ${data.orders}. The Shopify app may need the read_orders permission.`
    say(`Shopify sync: ${data.catalog} catalog products, ${data.exchange} Exchange pieces. Live updates: ${live(data.webhooks_added)}.${orders} Reload the app to see changes.`)
    loadGaps()
  }

  // Haines Collection turns away server requests but allows browsers, so its feed is read here, from the staff member's browser.
  async function syncHaines() {
    const now = new Date().toISOString()
    const strip = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 1000)
    let count = 0
    for (let page = 1; page <= 60; page++) {
      const d = await fetch(`https://hainescollection.co.uk/products.json?limit=250&page=${page}`).then((r) => r.json())
      if (!d.products?.length) break
      const rows = d.products.map((p) => ({
        id: `haines:${p.id}`, partner_id: 'haines', external_id: String(p.id), title: p.title, maker: null,
        type: p.product_type || null, description: strip(p.body_html), yards: null, price: null, currency: null,
        price_note: 'Price at Haines Collection', image_url: p.images?.[0]?.src || null,
        listing_url: `https://hainescollection.co.uk/products/${p.handle}`,
        available: (p.variants || []).some((v) => v.available), last_checked_at: now,
      }))
      const { error } = await supabase.from('partner_items').upsert(rows, { onConflict: 'id' })
      if (error) throw new Error(error.message)
      count += rows.length
    }
    // Anything not seen in this run has sold or been removed.
    await supabase.from('partner_items').update({ available: false }).eq('partner_id', 'haines').lt('last_checked_at', now)
    return count
  }

  async function syncPartners() {
    say('Checking partner listings…')
    const on = (id) => partners.some((p) => p.id === id && p.active)
    let haines = 'paused'
    if (on('haines')) { try { haines = await syncHaines() } catch (e) { haines = `did not finish (${e.message})` } }
    const { data } = await supabase.functions.invoke('partner-sync', { body: { skip: ['haines'] } })
    const ebay = data?.fabricland_folly
    say(`Haines Collection: ${typeof haines === 'number' ? `${haines} listings checked` : haines}. Fabricland Folly: ${!on('fabricland-folly') ? 'paused' : typeof ebay === 'number' ? `${ebay} listings checked` : 'needs eBay developer keys for automatic updates'}.`)
    loadGaps()
  }

  return (
    <main>
      <h1>Admin</h1>
      <TradeAccess />
      <p className="lbl">Stock check</p>
      <p className="note"><Link to="/review">Go through the Exchange and pillows</Link> and mark what has sold elsewhere.</p>

      <p className="lbl">Sister &amp; Sewn store</p>
      <button onClick={syncShopify}>Sync from Shopify</button>
      <p className="note">Reads the catalog and the Exchange from Shopify. After the first run, Shopify sends every product and stock change here as it happens. Read only: nothing in the store is changed.</p>

      <p className="lbl">Import from Shopify exports (backup)</p>
      <div className="row">
        <div style={{ flex: 1 }}><label htmlFor="cp">Catalog CSV</label><input id="cp" type="file" accept=".csv" onChange={(e) => importFile(e, 'products')} /></div>
        <div style={{ flex: 1 }}><label htmlFor="ce">Exchange CSV</label><input id="ce" type="file" accept=".csv" onChange={(e) => importFile(e, 'lots')} /></div>
      </div>
      <p className="note">Use the files in the seed folder of the project. Importing again updates rows instead of duplicating them.</p>
      {log.map((m, i) => <p className="note" key={i}>{m}</p>)}

      <p className="lbl">Data to fill in</p>
      {gaps && <div className="panel">
        <div className="task"><span className="dot" /><span>{gaps.width} of {gaps.total} fabrics and wallpapers have no width</span></div>
        <div className="task"><span className="dot" /><span>{gaps.repeat} have no repeat, {gaps.scale} have no scale, {gaps.content} have no content</span></div>
        <div className="task"><span className="dot" /><span>{gaps.yards} Exchange pieces have no yardage or piece size; {gaps.check} need a stock check</span></div>
      </div>}

      <p className="lbl">Recirculation partners</p>
      {partners.map((p) => <div className="task" key={p.id}><span className="dot" style={{ background: 'var(--gold)' }} /><span>{p.name} · {p.feed} feed · {p.active ? 'active' : 'paused'}</span></div>)}
      <button style={{ marginTop: 14 }} onClick={syncPartners}>Sync partner listings now</button>
      <p className="note">Runs nightly once scheduled. Last change shown in each listing as its checked date. Today: {fmtDate(new Date())}</p>
    </main>
  )
}
