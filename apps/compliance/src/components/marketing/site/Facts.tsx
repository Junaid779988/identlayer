/**
 * Three short facts in 4 + 4 + 4, each a title and one sentence, over a
 * hairline. Used on the home page, the inspection page and "How it works".
 */
import { Reveal } from '../motion/Reveal'

export function Facts({ items }: { items: readonly { title: string; body: string }[] }) {
  return (
    <ul className="mk-facts">
      {items.map((item, index) => (
        <Reveal as="li" key={item.title} step={Math.min(3, index) as 0 | 1 | 2 | 3} className="mk-fact">
          <h3>{item.title}</h3>
          <p>{item.body}</p>
        </Reveal>
      ))}
    </ul>
  )
}
