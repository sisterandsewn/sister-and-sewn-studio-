import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { NavLink, Route, Routes, Navigate, useLocation } from 'react-router-dom'
import { supabase, configured } from './lib/supabase.js'
import SignIn from './pages/SignIn.jsx'
import SetPin from './pages/SetPin.jsx'
import { cameFromCode, clearCodeSignIn, pinSkipped, skipPin, unskipPin } from './lib/pin.js'
import Today from './pages/Today.jsx'
import Ask from './pages/Ask.jsx'
import Projects from './pages/Projects.jsx'
import Exchange from './pages/Exchange.jsx'
import Desk from './pages/Desk.jsx'
import Admin from './pages/Admin.jsx'
import ClientView from './pages/ClientView.jsx'
import Makers from './pages/Makers.jsx'
import Collections from './pages/Collections.jsx'
import Pillows from './pages/Pillows.jsx'
import LookingFor from './pages/LookingFor.jsx'
import Pending from './pages/Pending.jsx'
import Review from './pages/Review.jsx'
import Art from './pages/Art.jsx'

// The Art section is off for now (Dec 2026). Set to true to bring back its tab, header link and page.
const SHOW_ART = false
// Makers kept off the Studio until they say yes (Fabricland Folly). Remove a name to bring its designs back.
// Haines Collection stays: Sister & Sewn represents those designs (Cassidy, Dec 12 2026).
const PAUSED_MAKERS = /fabricland/i
import Calculator from './pages/Calculator.jsx'
import Wordmark from './components/Wordmark.jsx'

const Ctx = createContext(null)
export const useStudio = () => useContext(Ctx)

export default function App() {
  const loc = useLocation()
  const [session, setSession] = useState(undefined)
  const [profile, setProfile] = useState(null)
  const [items, setItems] = useState({})       // id -> product, Exchange lot or partner item
  const [holds, setHolds] = useState({})       // lot id -> hold
  const [projects, setProjects] = useState([]) // with project_items
  const [orders, setOrders] = useState([])     // the designer's own Shopify orders, with lines and shipments
  const [error, setError] = useState('')
  const [pinScreen, setPinScreen] = useState(null) // null | 'set' | 'change'

  useEffect(() => {
    if (!configured) return
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  // Once per sign-in: offer a PIN to anyone without one, and to anyone who just signed in with an emailed code.
  const uid = session?.user?.id
  useEffect(() => {
    if (!uid) { setPinScreen(null); return }
    const hasPin = session.user.user_metadata?.pin_set === true
    if (cameFromCode() || (!hasPin && !pinSkipped(uid))) setPinScreen('set')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid])
  const pinDone = () => { unskipPin(uid); clearCodeSignIn(); setPinScreen(null) }
  const pinLater = () => {
    if (session?.user?.user_metadata?.pin_set !== true) skipPin(uid)
    clearCodeSignIn(); setPinScreen(null)
  }

  const loadProjects = useCallback(async () => {
    const { data, error: e } = await supabase.from('projects')
      .select('*, project_items(*), notes(*)').order('created_at', { ascending: false })
    if (e) { setError('Could not load your projects.'); return }
    setProjects(data || [])
    // Partner pieces saved to projects are not in the preloaded catalog: fetch them.
    const pids = [...new Set((data || []).flatMap((p) => (p.project_items || []).map((i) => i.item_id)).filter((id) => id.includes(':')))]
    if (pids.length) {
      const { data: pis } = await supabase.from('partner_items').select('*, partners(name)').in('id', pids)
      setItems((m) => {
        const n = { ...m }
        for (const r of pis || []) n[r.id] = { ...r, src: 'partner', partner_name: r.partners?.name }
        return n
      })
    }
  }, [])

  // Orders and memos placed on sisterandsewn.com with the same email as the Studio sign-in.
  // Until the orders tables exist this quietly stays empty.
  const loadOrders = useCallback(async (uid) => {
    if (!uid) return
    const { data, error: e } = await supabase.from('shop_orders')
      .select('*, shop_order_lines(*), shop_shipments(*)').eq('user_id', uid)
      .order('placed_at', { ascending: false }).limit(200)
    if (!e) setOrders(data || [])
  }, [])

  const loadHolds = useCallback(async () => {
    const { data } = await supabase.from('holds').select('*').gt('ends_at', new Date().toISOString())
    setHolds(Object.fromEntries((data || []).map((h) => [h.lot_id, h])))
  }, [])

  useEffect(() => {
    if (!session) return
    ;(async () => {
      const uid = session.user.id
      const [{ data: p }, { data: prods }, { data: lots }] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', uid).single(),
        supabase.from('products').select('*'),
        supabase.from('exchange_lots').select('*').eq('status', 'available'),
      ])
      setProfile(p || { id: uid, email: session.user.email, trade_status: 'pending' })
      const map = {}
      for (const r of prods || []) if (!PAUSED_MAKERS.test(String(r.maker || ''))) map[r.id] = { ...r, src: 'catalog' }
      for (const r of lots || []) map[r.id] = { ...r, src: 'exchange', maker: r.original_house }
      setItems(map)
      loadProjects(); loadHolds(); loadOrders(uid)
    })()
    const ch = supabase.channel('holds').on('postgres_changes', { event: '*', schema: 'public', table: 'holds' }, loadHolds).subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [session, loadProjects, loadHolds, loadOrders])

  const reloadOrders = useCallback(() => loadOrders(session?.user?.id), [loadOrders, session])

  const addItems = useCallback((list) => setItems((m) => {
    const n = { ...m }; for (const r of list) n[r.id] = r; return n
  }), [])

  const saveToProject = useCallback(async (itemId, projectId) => {
    let pid = projectId || projects[0]?.id
    if (!pid) {
      const { data } = await supabase.from('projects').insert({ name: 'Saved' }).select().single()
      pid = data?.id
    }
    if (!pid) return false
    const { error: e } = await supabase.from('project_items').upsert({ project_id: pid, item_id: itemId }, { onConflict: 'project_id,item_id' })
    await loadProjects()
    reloadOrders() // a saved piece can pick up its order lines
    return !e
  }, [projects, loadProjects, reloadOrders])

  const placeHold = useCallback(async (lotId, reason) => {
    const { error: e } = await supabase.rpc('place_hold', { p_lot: lotId, p_reason: reason })
    await loadHolds()
    return e ? e.message : ''
  }, [loadHolds])

  // Ready-to-ship pillows: the designer asks, staff approve in the Desk, then it is reserved 2 business days.
  const requestPillow = useCallback(async (lotId) => {
    const { error: e } = await supabase.rpc('request_pillow_reserve', { p_lot: lotId })
    await loadHolds()
    return e ? e.message : 'Requested. We will confirm here in the Studio, usually the same business day. Once confirmed it is yours for 2 business days.'
  }, [loadHolds])

  // Sample and extra-yardage inquiries go to the Desk like any other request.
  const askDesk = useCallback(async (item, kind) => {
    const brief = kind === 'yardage' ? `Sourcing request, more of: ${item.title}` : kind === 'pillow' ? `Sourcing request, pillow: ${item.title}` : `Sample inquiry: ${item.title}`
    const { error: e } = await supabase.from('sourcing_requests').insert({ brief, shown_ids: [item.id] })
    if (e) return 'That did not send. Try again in a moment.'
    if (kind === 'pillow') return 'Sent to the Desk. We will let you know what we can make and the price.'
    return kind === 'yardage'
      ? 'Sent to the Desk. More of this may be available, though not always, as some are discontinued. We will let you know what we can find.'
      : 'Sent to the Desk. Not every piece can be sampled, but we can often arrange one.'
  }, [])

  const releaseHold = useCallback(async (lotId) => {
    await supabase.from('holds').delete().eq('lot_id', lotId); await loadHolds()
  }, [loadHolds])

  // Prices: 'trade' (trade and retail), 'retail' (retail only), 'hidden' (none), for showing the screen to a client.
  const [priceMode, setPriceModeState] = useState(() => { try { return localStorage.getItem('ss-price-mode') || 'trade' } catch { return 'trade' } })
  const setPriceMode = useCallback((m) => { setPriceModeState(m); try { localStorage.setItem('ss-price-mode', m) } catch { /* private mode */ } }, [])
  const staff = profile && (profile.role === 'staff' || profile.role === 'admin')
  const value = useMemo(() => ({ session, profile, staff, items, addItems, holds, projects, loadProjects, saveToProject, placeHold, requestPillow, askDesk, releaseHold, priceMode, orders, reloadOrders }),
    [session, profile, staff, items, addItems, holds, projects, loadProjects, saveToProject, placeHold, requestPillow, askDesk, releaseHold, priceMode, orders, reloadOrders])

  if (loc.pathname.startsWith('/c/')) return <Routes><Route path="/c/:token" element={<ClientView />} /></Routes>
  if (!configured) return <div className="center"><div><h1>Almost ready</h1><p className="note">Add the Supabase address and key to the environment settings. See README.md.</p></div></div>
  if (session === undefined) return <div className="center note">Opening the Studio…</div>
  if (!session) return <SignIn />
  if (pinScreen) return <SetPin changing={session.user.user_metadata?.pin_set === true} onDone={pinDone} onSkip={pinLater} />
  if (profile === null) return <div className="center note">Opening the Studio…</div>
  if (!staff && profile.trade_status !== 'approved') return <Pending profile={profile} />

  return (
    <Ctx.Provider value={value}>
      {/* Computers: a slim left sidebar. Phones keep the bottom bar. */}
      <aside className="side" aria-label="Studio sections">
        <NavLink to="/" className="brand" aria-label="Sister & Sewn Studio, the collections"><Wordmark /></NavLink>
        <nav>
          <NavLink to="/" end>Collections</NavLink>
          <NavLink to="/exchange">Exchange</NavLink>
          <NavLink to="/pillows">Pillows</NavLink>
          <NavLink to="/today">Today</NavLink>
          <NavLink to="/ask">Ask</NavLink>
          <NavLink to="/looking-for">Looking for</NavLink>
          <NavLink to="/projects">Projects</NavLink>
          {SHOW_ART && <NavLink to="/art">Art</NavLink>}
        </nav>
        <nav className="side-tools">
          <NavLink to="/calculate">Calculators</NavLink>
          {staff && <NavLink to="/desk">Desk</NavLink>}
          {staff && <NavLink to="/admin">Admin</NavLink>}
        </nav>
      </aside>
      <div className="shell">
      <header className="top">
        <NavLink to="/" className="brand top-brand" aria-label="Sister & Sewn Studio, the collections"><Wordmark /></NavLink>
        <span className="row" style={{ alignItems: 'center' }}>
          <label className="pricemode" title="Choose what prices show, for example when a client is looking at your screen">
            <span className="sr">Prices</span>
            <select value={priceMode} onChange={(e) => setPriceMode(e.target.value)} aria-label="Prices">
              <option value="trade">Trade + retail</option>
              <option value="retail">Retail only</option>
              <option value="hidden">Hide prices</option>
            </select>
          </label>
          {SHOW_ART && <NavLink to="/art" className="quiet top-link">Art</NavLink>}
          <NavLink to="/calculate" className="quiet top-link">Calculators</NavLink>
          {staff && <NavLink to="/desk" className="quiet top-link">Desk</NavLink>}
          {staff && <NavLink to="/admin" className="quiet top-link">Admin</NavLink>}
          <button className="link" onClick={() => setPinScreen('change')}>{session.user.user_metadata?.pin_set ? 'Change PIN' : 'Set PIN'}</button>
          <button className="link" onClick={() => supabase.auth.signOut()}>Sign out</button>
        </span>
      </header>
      {error && <p className="note" style={{ textAlign: 'center' }}>{error}</p>}
      <Routes>
        <Route path="/" element={<Collections />} />
        <Route path="/today" element={<Today />} />
        <Route path="/ask" element={<Ask />} />
        <Route path="/projects" element={<Projects />} />
        <Route path="/exchange" element={<Exchange />} />
        <Route path="/pillows" element={<Pillows />} />
        <Route path="/looking-for" element={<LookingFor />} />
        <Route path="/ready" element={<Navigate to="/exchange" replace />} />
        <Route path="/collections" element={<Navigate to="/" replace />} />
        <Route path="/makers" element={<Makers />} />
        <Route path="/calculate" element={<Calculator />} />
        {SHOW_ART && <Route path="/art" element={<Art />} />}
        <Route path="/desk" element={staff ? <Desk /> : <Navigate to="/" />} />
        <Route path="/admin" element={staff ? <Admin /> : <Navigate to="/" />} />
        <Route path="/review" element={staff ? <Review /> : <Navigate to="/" />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
      </div>
      <nav className="tabs">
        <NavLink to="/" end>Collections</NavLink>
        <NavLink to="/exchange">Exchange</NavLink>
        <NavLink to="/pillows">Pillows</NavLink>
        <NavLink to="/today">Today</NavLink>
        <NavLink to="/ask">Ask</NavLink>
        <NavLink to="/projects">Projects</NavLink>
      </nav>
    </Ctx.Provider>
  )
}
