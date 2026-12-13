import { useState } from 'react'
import { useStudio } from '../App.jsx'
import Swatch from './Swatch.jsx'
import OrderBox from './OrderBox.jsx'
import { fmtDate, money, tradeTerms, priceUnit, perYard, fmtYards, wholePiece, byTheYard, pillowSize } from '../lib/util.js'

// "Tequila: raspberry red and saffron on butter yellow" lines become "Tequila · Kingfisher · ..."; a single colourway shows its colours.
function colourLine(text) {
  const lines = String(text).split('\n').filter(Boolean)
  if (lines.length === 1) return lines[0].replace(/^[^:]+:\s*/, '')
  return lines.map((l) => l.split(':')[0]).join(' · ')
}

// Retail, and for the trade the trade price. 'retail' mode leaves the trade price off, for showing a client.
function Price({ item, mode }) {
  if (item.src === 'partner') {
    return <div className="meta">{item.price ? `${money(item.price, item.currency || 'USD')} at ${item.partner_name}` : `Price at ${item.partner_name}`}</div>
  }
  if (item.price == null || item.price === '') return <div className="meta">Price not provided</div>
  const unit = priceUnit(item)
  const t = tradeTerms(item)
  const tradeOn = mode === 'trade' && t.kind === 'price'
  // A whole remnant leads with its per-yard price; the piece price follows.
  if (wholePiece(item)) {
    return (
      <div className="price">
        {tradeOn && <div className="trade">{money(perYard(item, t.trade))} / yd <span>trade, {t.pct}% off</span></div>}
        <div className="retail">{mode === 'trade' ? 'Retail ' : ''}{money(perYard(item, item.price))} / yd</div>
        <div className="retail">Sold as one piece: {fmtYards(item.yards)} yd for {money(tradeOn ? t.trade : item.price)}{tradeOn ? ' trade' : ''}</div>
      </div>
    )
  }
  return (
    <div className="price">
      {tradeOn && <div className="trade">{money(t.trade)}{unit} <span>trade, {t.pct}% off</span></div>}
      <div className="retail">{mode === 'trade' ? 'Retail ' : ''}{money(item.price)}{unit}</div>
      {mode === 'trade' && t.kind === 'quote' && <div className="retail">Ordered by quote</div>}
    </div>
  )
}

// Yards on hand: stock count for pieces sold by the yard, otherwise the recorded length.
const byTheYardYards = (item) => (byTheYard(item) && Number(item.quantity_available) > 0 ? Number(item.quantity_available) : Number(item.yards) || 0)

// One product, Exchange piece or partner item. Every fact comes from the record.
export default function ProductCard({ item, why, projectId, clientMode, onRemove }) {
  const { holds, session, saveToProject, placeHold, requestPillow, askDesk, releaseHold, priceMode } = useStudio()
  const [msg, setMsg] = useState('')
  const src = item.src
  const hold = holds[item.id]
  const held = hold && new Date(hold.ends_at) > new Date()
  const mine = held && hold.user_id === session.user.id

  const pillow = src === 'exchange' && item.category === 'pillow'
  const label = pillow ? 'Ready to ship · Pillow'
    : src === 'exchange' ? `The Exchange · ${item.maker || ''}`
    : src === 'partner' ? `Listed by ${item.partner_name}` : item.maker
  const details = [
    src === 'catalog' && item.ground,
    src === 'catalog' && item.width_text && `${item.width_text} wide`,
    // Scale is shown only where a repeat backs it: many Exchange records carry a scale with no repeat.
    item.scale && (src !== 'exchange' || item.repeat) && `${item.scale} scale`,
    item.repeat && `repeat ${String(item.repeat).split(' (')[0]}`,
  ].filter(Boolean).join(' · ')

  async function save() { setMsg(await saveToProject(item.id, projectId) ? 'Saved' : 'Could not save') }
  async function reserveIt() { setMsg(await requestPillow(item.id)) }
  async function holdIt() { const e = await placeHold(item.id); setMsg(e || '') }
  async function ask(kind) { setMsg(await askDesk(item, kind)) }

  return (
    <article className="card">
      <Swatch item={item} />
      <div className="mk">{clientMode ? item.maker || '' : label}</div>
      <h3>{item.title}</h3>
      {!clientMode && (details || src === 'catalog') && <div className="meta">{details || 'Details not provided'}</div>}
      {src === 'catalog' && item.colourways && <div className="meta">{colourLine(item.colourways)}</div>}
      <div>
        {src === 'catalog' && item.lead_time && !clientMode && <span className="badge">Made to order · {item.lead_time}</span>}
        {pillow && <span className="badge ok">{pillowSize(item.piece_size) || 'Size not provided'}</span>}
        {src === 'exchange' && !pillow && <span className="badge ok">{byTheYardYards(item) > 0 ? `${fmtYards(byTheYardYards(item))} yd available` : item.piece_size || 'One piece'}</span>}
        {src === 'exchange' && !pillow && <span className="badge">Ready to ship</span>}
        {src === 'partner' && <span className="badge">Checked {fmtDate(item.last_checked_at)}</span>}
        {src === 'exchange' && /(^|; )studio-release-01(;|$)/.test(item.tags || '') && <span className="badge">Studio Release sale</span>}
        {held && hold.reason === 'pillow_requested' && <span className="badge">{mine ? 'Reserve requested' : 'Reserve pending'}</span>}
        {held && hold.reason === 'pillow' && <span className="badge">{mine ? 'Reserved for you' : 'Reserved'} until {fmtDate(hold.ends_at)}</span>}
        {held && !String(hold.reason).startsWith('pillow') && <span className="badge">{mine ? 'Your hold' : 'Held'} until {fmtDate(hold.ends_at)}</span>}
      </div>
      <div className="card-foot">
      {!clientMode && priceMode !== 'hidden' && <Price item={item} mode={priceMode} />}
      {why && <div className="why">{why}</div>}
      {!clientMode && (
        <div className="acts">
          {/* Two main actions stay visible; everything else sits under More. */}
          <div className="acts-main">
            {src === 'exchange' && !pillow && !held && !onRemove && <button className="link" onClick={holdIt}>Hold 3 business days</button>}
            {pillow && !held && !onRemove && <button className="link" onClick={reserveIt} title="We confirm, then it is yours for 2 business days.">Request to reserve</button>}
            {mine && <button className="link" onClick={() => releaseHold(item.id)}>Release</button>}
            {onRemove ? <button className="link" onClick={onRemove}>Remove</button> : <button className="link" onClick={save}>Save</button>}
          </div>
          <details className="more">
            <summary>More</summary>
            <div className="more-list">
              {src === 'exchange' && !pillow && !onRemove && <button className="link" onClick={() => ask('sample')}>Ask about a sample</button>}
              {src === 'exchange' && !pillow && !onRemove && ['fabric', 'trim'].includes(item.category) && item.product_url?.startsWith('https://') &&
                <a href={item.product_url} target="_blank" rel="noreferrer" title="Trade members can make an offer on sisterandsewn.com.">Make an offer</a>}
              {src === 'exchange' && !onRemove &&
                <button className="link" onClick={() => ask(pillow ? 'pillow' : 'yardage')} title="More may be available, though not always.">Need more? Place a sourcing request</button>}
              {src === 'catalog' && /haines/i.test(String(item.maker || '')) && !onRemove && (!Array.isArray(item.variants) || !item.variants.length) &&
                <button className="link" onClick={() => ask('yardage')}>Request a quote</button>}
              {(item.product_url || item.listing_url)?.startsWith('https://') &&
                <a href={item.product_url || item.listing_url} target="_blank" rel="noreferrer">{src === 'partner' ? `View at ${item.partner_name}` : 'View on sisterandsewn.com'}</a>}
            </div>
          </details>
        </div>
      )}
      {!clientMode && (src === 'catalog' || (src === 'exchange' && (!held || mine))) && <OrderBox item={item} onQuote={() => ask('yardage')} />}
      {msg && <div className="note" role="status">{msg}</div>}
      </div>
    </article>
  )
}
