import { useRef, useState, useEffect } from 'react'
import { Scan, Sun, X, ZoomIn, ZoomOut } from 'lucide-react'
import type { Product } from './model.ts'
import { finish } from './model.ts'
import { Photo, useApp } from './ui.tsx'
import './inspect.css'

export function Inspect({ p, printing }: { p: Product; printing: string }) {
  const modal = useRef<HTMLDialogElement>(null),
    art = useRef<HTMLDivElement>(null)
  const { book, save } = useApp()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const still = !!book.still || reduced
  const setStill = (preference: boolean) => save({ ...book, still: preference })
  const [zoom, setZoom] = useState(false)
  const kind =
    p.type === 'sealed'
      ? 'box'
      : /reverse/i.test(printing)
        ? 'reverse'
        : /non.?holo/i.test(printing)
          ? 'paper'
          : /gold|hyper rare/i.test(p.rarity)
            ? 'gold'
            : /holo|foil/i.test(printing)
              ? 'foil'
              : 'paper'
  const touches = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef(0)
  const distance = () => {
    const [a, b] = [...touches.current.values()]
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  function settle() {
    const el = art.current!
    el.removeAttribute('style')
    el.classList.remove('lit')
  }
  function inspect(e: React.PointerEvent<HTMLDivElement>) {
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (touches.current.size === 2) {
      if (distance() > pinch.current * 1.15) setZoom(true)
      if (distance() < pinch.current * 0.85) setZoom(false)
      return
    }
    if (still || zoom) return
    const r = e.currentTarget.getBoundingClientRect()
    const axis = (v: number) => Math.max(-1, Math.min(1, v * 2 - 1))
    const x = axis((e.clientX - r.left) / r.width),
      y = axis((e.clientY - r.top) / r.height)
    const el = art.current!
    el.classList.add('lit')
    el.style.transform = 'rotateX(' + -13 * y + 'deg) rotateY(' + 16 * x + 'deg)'
    el.style.setProperty('--x', 50 + x * 46 + '%')
    el.style.setProperty('--y', 50 + y * 46 + '%')
    el.style.setProperty('--sweep', (x * 0.64 + y * 0.36) * 56 + '%')
  }
  useEffect(() => {
    settle()
  }, [still, zoom])
  useEffect(() => {
    const el = modal.current!
    return () => {
      el.close()
    }
  }, [])
  return (
    <>
      <button
        className="inspectOpen"
        aria-label="Inspect artwork"
        onClick={() => {
          modal.current!.showModal()
          if (!still) {
            const start = art.current!.getBoundingClientRect()
            const from = modal.current!.previousElementSibling!.querySelector('img')?.getBoundingClientRect()
            if (from)
              art.current!.animate(
                [
                  {
                    transform:
                      'translate(' +
                      (from.x + from.width / 2 - start.x - start.width / 2) +
                      'px,' +
                      (from.y + from.height / 2 - start.y - start.height / 2) +
                      'px) scale(' +
                      from.width / start.width +
                      ') rotate(-3deg)',
                  },
                  { transform: 'none' },
                ],
                { duration: 320, easing: 'cubic-bezier(.22,.8,.22,1)' },
              )
          }
        }}
      >
        <Photo p={p} big />
        <span>
          <Scan size={16} /> Inspect
        </span>
      </button>
      <dialog
        ref={modal}
        className="inspection"
        aria-label="Artwork viewer"
        onCancel={(e) => e.stopPropagation()}
        onClose={() => {
          setZoom(false)
          settle()
          touches.current.clear()
        }}
      >
        <header>
          <div>
            <strong>{p.name}</strong>
            <small>{[p.set, p.number, finish(printing)].filter(Boolean).join('  ·  ')}</small>
          </div>
          <button aria-label="Close viewer" onClick={() => modal.current?.close()}>
            <X />
          </button>
        </header>
        <div
          className={'lightTable' + (zoom ? ' enlarged' : '')}
          onClick={(e) => {
            if (e.target === e.currentTarget) modal.current?.close()
          }}
        >
          <div
            className="sleeve"
            onDblClick={() => setZoom(!zoom)}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
              if (touches.current.size === 2) pinch.current = distance()
              inspect(e)
            }}
            onPointerMove={inspect}
            onPointerLeave={settle}
            onLostPointerCapture={(e) => {
              touches.current.delete(e.pointerId)
              settle()
            }}
          >
            <div className={'turnCard ' + kind} ref={art}>
              <Photo p={p} big />
              <i />
              <b />
            </div>
          </div>
        </div>
        <footer>
          <button disabled={reduced || zoom} aria-pressed={!still} onClick={() => setStill(!still)}>
            <Sun size={17} />
            {still ? 'Still' : 'Tilt'}
          </button>
          <small>
            {zoom
              ? 'Scroll to inspect'
              : still
                ? 'Still view'
                : kind === 'box'
                  ? 'Drag to tilt'
                  : 'Drag to tilt · Simulated light'}
          </small>
          <button onClick={() => setZoom(!zoom)}>
            {zoom ? <ZoomOut size={17} /> : <ZoomIn size={17} />}
            {zoom ? '1×' : '2×'}
          </button>
        </footer>
      </dialog>
    </>
  )
}
