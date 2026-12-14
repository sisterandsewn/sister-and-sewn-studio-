import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { cartUrl, FABRIC_MIN_YARDS, WALLPAPER_MIN_YARDS } from '../lib/calc.js'
import { byTheYard, byTheRoll } from '../lib/util.js'

const isHaines = (item) => /haines/i.test(String(item.maker || ''))

// Add to the sisterandsewn.com cart. The website stays the store: the designer signs in there and checks out,
// and trade pricing and free trade samples apply at checkout.
export default function OrderBox({ item, yards, onQuote }) {
  const src = item.src
  if (src === 'catalog') return <CatalogOrder item={item} yards={yards} onQuote={onQuote} />
  if (src === 'exchange' && item.variant_id) return <ExchangeOrder item={item} />
  return null
}

function CatalogOrder({ item, yards, onQuote }) {
  const variants = Array.isArray(item.variants) ? item.variants : []
  const colourways = useMemo(() => [...new Set(variants.map((v) => v.colourway).filter(Boolean))], [variants])
  const [colour, setColour] = useState(colourways[0] || '')
  const [kind, setKind] = useState(yards ? 'yard' : 'sample')
  const roll = byTheRoll(item)
  const wallMin = roll ? 1 : item.type === 'Wallpaper' ? WALLPAPER_MIN_YARDS : FABRIC_MIN_YARDS
  const [qty, setQty] = useState(roll ? 1 : Math.max(wallMin, Number(yards) || wallMin))
  if (isHaines(item)) {
    return (
      <div className="order">
        <p className="order-note">Ordered by quote. Ask the Desk for yardage or a sample.</p>
        <button type="button" className="pri" onClick={onQuote}>Request a quote</button>
      </div>
    )
  }
  if (!variants.length) return null
  const pick = (k) => variants.find((v) => v.kind === k && (!colourways.length || v.colourway === colour))
  const sample = pick('sample'), yard = pick('yard')
  const quote = isHaines(item)
  const wall = item.type === 'Wallpaper'
  const min = wallMin
  const unit = roll ? (Math.round(Number(qty) || 1) === 1 ? 'roll' : 'rolls') : wall ? 'linear yd' : 'yd'
  const rollSize = roll ? String(item.sold_by).replace(/^by the roll\s*/i, '').replace(/[()]/g, '') : ''
  const n = Math.max(min, Math.round(Number(qty) || min))
  const v = kind === 'sample' ? sample : yard

  return (
    <div className="order">
      {colourways.length > 1 && (
        <label className="field">Colorway
          <select value={colour} onChange={(e) => setColour(e.target.value)}>{colourways.map((c) => <option key={c}>{c}</option>)}</select>
        </label>
      )}
      <div className="order-choice" role="radiogroup" aria-label="Order">
        {sample && <button type="button" role="radio" aria-checked={kind === 'sample'} className={kind === 'sample' ? 'on' : ''} onClick={() => setKind('sample')}>Sample</button>}
        <button type="button" role="radio" aria-checked={kind === 'yard'} className={kind === 'yard' ? 'on' : ''} onClick={() => setKind('yard')}>{roll ? 'By the roll' : wall ? 'By the linear yard' : 'Yardage'}</button>
      </div>
      {kind === 'sample' && <p className="order-note">Free to the trade when you check out signed in to your trade account.</p>}
      {kind === 'yard' && !quote && roll && (
        <div className="order-qty">
          <label className="field">Rolls
            <input type="number" inputMode="numeric" min="1" step="1" value={qty} onChange={(e) => setQty(e.target.value)} />
          </label>
          <p className="order-note">Sold by the roll{rollSize ? `, ${rollSize}` : ''}. Ships from the UK, duties included. Your trade price applies at checkout.</p>
          {item.ship_note && <p className="order-note">{item.ship_note}</p>}
        </div>
      )}
      {kind === 'yard' && !quote && !roll && (
        <div className="order-qty">
          <label className="field">{wall ? 'Linear yards' : 'Yards'}
            <input type="number" inputMode="numeric" min={min} step="1" value={qty} onChange={(e) => setQty(e.target.value)} />
          </label>
          <Link className="quiet" to={`/calculate?item=${encodeURIComponent(item.id)}`}>How much do I need?</Link>
          <p className="order-note">{min}-{wall ? 'linear-yard' : 'yard'} minimum. Your trade price applies at checkout.</p>
        </div>
      )}
      {kind === 'yard' && quote
        ? <button type="button" className="pri" onClick={onQuote}>Request a quote</button>
        : v && v.available !== false
          ? <a className="btn pri" href={cartUrl(v.id, kind === 'sample' ? 1 : n)} target="_blank" rel="noreferrer">
              Add {kind === 'sample' ? 'sample' : `${n} ${unit}`} to cart
            </a>
          : <p className="order-note">Not available to order online right now. Ask the Desk.</p>}
    </div>
  )
}

function ExchangeOrder({ item }) {
  const max = Math.max(1, Number(item.quantity_available) || 1)
  const byYard = byTheYard(item) && max > 1
  const [qty, setQty] = useState(byYard ? max : 1)
  const n = Math.min(max, Math.max(1, Math.round(Number(qty) || 1)))
  return (
    <div className="order">
      {byYard && (
        <label className="field">Yards, up to {max}
          <input type="number" inputMode="numeric" min="1" max={max} step="1" value={qty} onChange={(e) => setQty(e.target.value)} />
        </label>
      )}
      <a className="btn pri" href={cartUrl(item.variant_id, n)} target="_blank" rel="noreferrer">Add {byYard ? `${n} yd ` : ''}to cart</a>
    </div>
  )
}
