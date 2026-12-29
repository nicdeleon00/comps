import { useState, useRef } from 'react'
import { ChevronLeft, ChevronRight, SquarePen } from 'lucide-react'
import { Photo, useApp } from './ui.tsx'
import type { Lot } from './model.ts'
import { money, quote } from './model.ts'
import './binder.css'

export function Binder({ lots, name }: { lots: Lot[]; name: string }) {
  const { products, edit, open } = useApp()
  const [index, set] = useState(0)
  const [turn, direction] = useState(1)
  const pages = Math.ceil(lots.length / 9)
  const page = Math.min(index, pages - 1)
  const start = useRef<number | null>(null)
  function move(n: number) {
    if (page + n < 0 || page + n >= pages) return
    direction(n)
    set(page + n)
  }
  return (
    <section
      className="binderDesk"
      aria-label="Binder pages"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') move(1)
        if (e.key === 'ArrowLeft') move(-1)
      }}
      onTouchStart={(e) => {
        start.current = e.touches[0].clientX
      }}
      onTouchEnd={(e) => {
        if (start.current !== null) {
          const distance = e.changedTouches[0].clientX - start.current
          if (Math.abs(distance) > 75) move(distance < 0 ? 1 : -1)
          start.current = null
        }
      }}
    >
      <div className="binderTop">
        <h2>{name}</h2>
        <div>
          <button title="Previous page" disabled={!page} onClick={() => move(-1)}>
            <ChevronLeft size={18} />
          </button>
          <span aria-live="polite">
            {String(page + 1).padStart(2, '0')} / {String(pages).padStart(2, '0')}
          </span>
          <button title="Next page" disabled={page === pages - 1} onClick={() => move(1)}>
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
      <div className="binderCover">
        <div className={'pocketPage ' + (turn < 0 ? 'back' : '')} key={page}>
          {Array.from({ length: 9 }, (_, i) => {
            const l = lots[page * 9 + i]
            const p = l && products.get(l.product)
            return (
              <div key={l?.id ?? i} className="pocket">
                {p ? (
                  <>
                    <button
                      className="pocketArt"
                      title={p.name + ' · ' + l.variant}
                      onClick={() => open(p, l.variant)}
                    >
                      <Photo p={p} big />
                      {l.count > 1 && <span>×{l.count}</span>}
                    </button>
                    <button className="pocketInfo" title={'Edit ' + p.name} onClick={() => edit(l)}>
                      <span>{l.grade || l.condition}</span>
                      {money(quote(p, l))}
                      <SquarePen size={13} />
                    </button>
                  </>
                ) : (
                  <span>{String(page * 9 + i + 1).padStart(2, '0')}</span>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
