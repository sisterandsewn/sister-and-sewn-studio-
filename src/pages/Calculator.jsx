import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useStudio } from '../App.jsx'
import OrderBox from '../components/OrderBox.jsx'
import { PIECES, fabricEstimate, wallpaperEstimate, verticalRepeat, isHalfDrop } from '../lib/calc.js'

const fmt = (n) => (Math.round(n * 10) / 10).toLocaleString()

// How much do I need? Fabric by the piece and window, wallpaper by the wall. Starting points for the workroom or installer.
export default function Calculator() {
  const { items, askDesk } = useStudio()
  const [params, setParams] = useSearchParams()
  const designs = useMemo(() => Object.values(items).filter((i) => i.src === 'catalog')
    .sort((a, b) => `${a.title} ${a.type}`.localeCompare(`${b.title} ${b.type}`)), [items])
  const item = items[params.get('item')] || null
  const [mode, setMode] = useState(item?.type === 'Wallpaper' ? 'wall' : 'fabric')
  const [msg, setMsg] = useState('')

  const rep = item ? verticalRepeat(item.repeat) : null
  const choose = (id) => {
    const next = new URLSearchParams(params); if (id) next.set('item', id); else next.delete('item'); setParams(next, { replace: true })
    const it = items[id]; if (it) setMode(it.type === 'Wallpaper' ? 'wall' : 'fabric')
  }

  return (
    <main>
      <h1>How much do I <span className="hl">need</span>?</h1>
      <p className="lede">Estimates to start from. Your workroom or installer has the final say, so confirm with them before you order.</p>

      <label className="field">Design
        <select value={item?.id || ''} onChange={(e) => choose(e.target.value)}>
          <option value="">No design chosen</option>
          {designs.map((d) => <option key={d.id} value={d.id}>{d.title} · {d.type}{d.maker ? ` · ${d.maker}` : ''}</option>)}
        </select>
      </label>
      {item && <p className="meta">Repeat {item.repeat ? String(item.repeat).split(' (')[0] : 'not provided'}{isHalfDrop(item) ? ' · half drop' : ''}{item.width_text ? ` · ${item.width_text} wide` : ''}</p>}

      <div className="chips" role="tablist">
        <button className={mode === 'fabric' ? 'on' : ''} role="tab" aria-selected={mode === 'fabric'} onClick={() => setMode('fabric')}>Fabric</button>
        <button className={mode === 'wall' ? 'on' : ''} role="tab" aria-selected={mode === 'wall'} onClick={() => setMode('wall')}>Wallpaper</button>
      </div>

      {mode === 'fabric'
        ? <FabricCalc item={item?.type === 'Wallpaper' ? null : item} rep={item?.type === 'Wallpaper' ? null : rep} onQuote={async () => setMsg(await askDesk(item, 'yardage'))} />
        : <WallCalc item={item?.type === 'Wallpaper' ? item : null} rep={item?.type === 'Wallpaper' ? rep : null} />}
      {msg && <p className="note" role="status">{msg}</p>}
    </main>
  )
}

function FabricCalc({ item, rep, onQuote }) {
  const [qty, setQty] = useState({})
  const [windows, setWindows] = useState([])
  const est = fabricEstimate(qty, windows, rep)
  const groups = [...new Set(PIECES.map((p) => p.group))]
  const setW = (i, k, v) => setWindows((ws) => ws.map((w, j) => (j === i ? { ...w, [k]: v } : w)))

  return (
    <section className="calc">
      <p className="meta">Based on 54-inch fabric{rep ? `, with a ${fmt(rep)} in repeat` : ', with a small repeat'}.{est.extra ? ` Upholstery and pillows include ${Math.round(est.extra * 100)}% more to match the repeat.` : ''}</p>
      {groups.map((g) => (
        <div key={g} className="calc-group">
          <p className="lbl">{g}</p>
          {PIECES.filter((p) => p.group === g).map((p) => (
            <label key={p.id} className="calc-row">
              <span>{p.name}</span>
              <input type="number" inputMode="numeric" min="0" step="1" placeholder="0" value={qty[p.id] || ''}
                onChange={(e) => setQty((q) => ({ ...q, [p.id]: e.target.value }))} aria-label={`How many: ${p.name}`} />
            </label>
          ))}
        </div>
      ))}
      <div className="calc-group">
        <p className="lbl">Windows</p>
        {windows.map((w, i) => (
          <div key={i} className="calc-window">
            <select value={w.kind} onChange={(e) => setW(i, 'kind', e.target.value)} aria-label="Treatment">
              <option value="drapery">Drapery, pair of panels</option><option value="cafe">Café curtain</option><option value="roman">Roman shade</option>
            </select>
            <label className="field">Width, in<input type="number" inputMode="decimal" min="0" value={w.width} onChange={(e) => setW(i, 'width', e.target.value)} /></label>
            <label className="field">Finished drop, in<input type="number" inputMode="decimal" min="0" value={w.drop} onChange={(e) => setW(i, 'drop', e.target.value)} /></label>
            <label className="field">Windows<input type="number" inputMode="numeric" min="1" value={w.count} onChange={(e) => setW(i, 'count', e.target.value)} /></label>
            <button className="link" onClick={() => setWindows((ws) => ws.filter((_, j) => j !== i))}>Remove</button>
          </div>
        ))}
        <button className="link" onClick={() => setWindows((ws) => [...ws, { kind: 'drapery', width: '', drop: '', count: 1 }])}>Add a window</button>
        <p className="meta">Width is the rod or window width. Drapery uses 2½ times fullness, café curtains twice, and each cut is rounded up to the repeat.</p>
      </div>

      <Result order={est.order} unit="yards" lines={est.lines.map((l) => `${l.name}: ${fmt(l.yd)} yd`)}
        note={est.order ? `Rounded up to whole yards, with our 2-yard minimum.` : ''} />
      {est.order > 0 && (item
        ? <OrderBox key={`${item.id}-${est.order}`} item={item} yards={est.order} onQuote={onQuote} />
        : <p className="note">Choose a design above to add this to your cart.</p>)}
    </section>
  )
}

function WallCalc({ item, rep }) {
  const [f, setF] = useState({ wallFeet: '', heightFeet: '', paperIn: '' })
  const paperIn = f.paperIn || (item?.width_in ? String(item.width_in) : '')
  const est = wallpaperEstimate({ wallFeet: f.wallFeet, heightFeet: f.heightFeet, paperIn, rep, halfDrop: isHalfDrop(item) })
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))
  return (
    <section className="calc">
      <div className="calc-window">
        <label className="field">Total wall width, ft<input type="number" inputMode="decimal" min="0" value={f.wallFeet} onChange={set('wallFeet')} /></label>
        <label className="field">Wall height, ft<input type="number" inputMode="decimal" min="0" value={f.heightFeet} onChange={set('heightFeet')} /></label>
        <label className="field">Paper width, in<input type="number" inputMode="decimal" min="0" value={paperIn} onChange={set('paperIn')}
          placeholder={item?.width_in ? '' : 'Not provided'} /></label>
      </div>
      <p className="meta">Add the widths of every wall you are papering, and leave doors and windows in: the extra covers matching. {item && !item.width_in ? 'This design’s paper width is not in our records yet, so enter it from the spec sheet or ask the Desk. ' : ''}{rep ? `Each strip is rounded up to the ${fmt(rep)} in repeat${isHalfDrop(item) ? ', plus half a repeat for the half drop' : ''}.` : 'No repeat entered, so strips are cut to the wall height.'}</p>
      <Result order={est?.order || 0} unit="linear yards"
        lines={est ? [`${est.strips} strips of ${fmt(est.stripIn)} in`, `${fmt(est.yards)} linear yd before waste`] : []}
        note={est ? 'Includes 10% for waste and trimming, rounded up to whole linear yards.' : 'Enter the wall width, height and paper width.'} />
      {est && (item
        ? <OrderBox key={`${item.id}-${est.order}`} item={item} yards={est.order} />
        : <p className="note">Choose a wallpaper above to add this to your cart.</p>)}
    </section>
  )
}

function Result({ order, unit, lines, note }) {
  return (
    <div className="calc-result" aria-live="polite">
      <p className="lbl">You need about</p>
      <p className="calc-total">{order ? `${order} ${unit}` : 'Enter your measurements'}</p>
      {lines.length > 0 && <ul className="calc-lines">{lines.map((l) => <li key={l}>{l}</li>)}</ul>}
      {note && <p className="meta">{note}</p>}
    </div>
  )
}
