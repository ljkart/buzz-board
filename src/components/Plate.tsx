interface Props {
  src: string
  credit: string
}

/** A story image, taken from a post or the linked article. Stories without one stay type-only. */
export function Plate({ src, credit }: Props) {
  return (
    <figure className="plate">
      <img className="plate__art" src={src} alt="" loading="lazy" referrerPolicy="no-referrer" />
      <figcaption className="plate__credit">{credit}</figcaption>
    </figure>
  )
}
