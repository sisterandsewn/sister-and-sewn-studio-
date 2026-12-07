import { useEffect, useState } from 'react'
import { useStudio } from '../App.jsx'
import { supabase } from '../lib/supabase.js'
import ProductCard from '../components/ProductCard.jsx'

// The people behind the patterns. Words come from each maker's collection on sisterandsewn.com.
export default function Makers() {
  const { items } = useStudio()
  const [makers, setMakers] = useState([])
  useEffect(() => {
    supabase.from('makers').select('*').eq('published', true).order('sort').then(({ data }) => setMakers(data || []))
  }, [])

  const designs = (m) => {
    const seen = new Set()
    return Object.values(items).filter((r) => r.src === 'catalog' && (r.collections || '').includes(m.collection_title))
      .filter((r) => !seen.has(r.title) && seen.add(r.title))
  }

  return (
    <main>
      <h1>The makers</h1>
      <p className="lede">The maker should remain visible in the work. Every pattern here carries the name, the place and the hand behind it.</p>
      {makers.map((m, i) => {
        const list = designs(m)
        return (
          <section key={m.id} className={`maker ${i % 2 ? 'flip' : ''}`}>
            <div className="maker-text">
              <p className="mk" style={{ marginTop: 0 }}>{m.place}</p>
              <h2 className="maker-name">{m.name}</h2>
              <p className="meta" style={{ fontSize: 15 }}>{m.people}</p>
              <p className="maker-story">{m.story}</p>
              {m.collection_url && <a className="quiet" href={m.collection_url} target="_blank" rel="noreferrer">See the collection on sisterandsewn.com</a>}
            </div>
            <div className="rail">
              {list.slice(0, 8).map((r) => <div className="rail-item" key={r.id}><ProductCard item={r} /></div>)}
              {!list.length && <p className="note">Designs appear here once the catalog is imported.</p>}
            </div>
          </section>
        )
      })}
    </main>
  )
}
