import { Plus, Trash2, Copy } from 'lucide-react'
import { money, quote, inputMoney } from './model.ts'
import { useApp, Row } from './ui.tsx'

export type Offer = { products: number[]; cash: string }
export const blank = (): Offer => ({ products: [], cash: '' })
export function Trade({ offers, set }: { offers: Offer[]; set: (v: Offer[]) => void }) {
  const { panel, products, notice } = useApp()
  const amount = (offer: Offer) =>
    offer.products.reduce((sum, id) => sum + (quote(products.get(id)) || 0), inputMoney(offer.cash) || 0)
  const gap = amount(offers[0]) - amount(offers[1])
  const update = (i: number, o: Offer) => set(offers.map((v, j) => (i === j ? o : v)))
  async function copy() {
    const text = offers
      .map(
        (o, i) =>
          (i === 0 ? 'Giving' : 'Receiving') +
          ' · ' +
          money(amount(o)) +
          '\n' +
          o.products
            .map((id) => {
              const p = products.get(id)!
              return p.name + ' ' + p.number + ' · ' + p.set + ' · ' + money(quote(p))
            })
            .join('\n') +
          '\nCash ' +
          money(inputMoney(o.cash) || 0),
      )
      .join('\n\n')
    try {
      await navigator.clipboard.writeText(text)
      notice('Trade summary copied')
    } catch {
      notice('Clipboard unavailable')
    }
  }
  const incomplete = offers.some(
    (o) => (o.cash && inputMoney(o.cash) == null) || o.products.some((id) => quote(products.get(id)) == null),
  )
  return (
    <>
      <h1>Trade desk</h1>
      <a className="secondary" href={import.meta.env.BASE_URL + 'trade?classic'}>
        Friends & offers
      </a>
      <p>Compare both sides at current market prices. Your collection stays unchanged.</p>
      <div className="trade">
        {offers.map((o, i) => (
          <section className="surface" key={i}>
            <div className="sectionHead">
              <h2>{i === 0 ? 'You give' : 'You get'}</h2>
              <b>{money(amount(o))}</b>
            </div>
            {o.products.map((id, j) => (
              <div className="actions" key={j}>
                <Row p={products.get(id)!} />
                <button
                  className="icon"
                  title="Remove"
                  onClick={() => update(i, { ...o, products: o.products.filter((_, k) => k !== j) })}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
            <button className="secondary block" onClick={() => panel(i === 0 ? 'tradeGive' : 'tradeGet')}>
              <Plus size={16} /> Add product
            </button>
            <label>
              Cash ($)
              <input
                inputMode="decimal"
                placeholder="0.00"
                value={o.cash}
                onChange={(e) => update(i, { ...o, cash: e.currentTarget.value })}
              />
            </label>
          </section>
        ))}
      </div>
      <h2 className="block">
        {incomplete
          ? 'Missing price or invalid cash'
          : !gap
            ? 'Even trade'
            : money(Math.abs(gap)) + (gap > 0 ? ' in their favor' : ' in your favor')}
      </h2>
      <div className="actions block">
        <button className="primary" disabled={!!incomplete} onClick={copy}>
          <Copy size={16} />
          Copy proposal
        </button>
        <button className="secondary" onClick={() => set([blank(), blank()])}>
          Clear
        </button>
      </div>
    </>
  )
}

