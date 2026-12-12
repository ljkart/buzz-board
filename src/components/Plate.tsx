import { useState } from 'react'

interface Props {
  src: string
  credit: string
}

/**
 * A story image, taken from a post or the linked article. Stories without one stay type-only,
 * and so does a story whose image will not load: some sites refuse to serve theirs to other pages.
 */
export function Plate({ src, credit }: Props) {
  const [failed, setFailed] = useState(false)
  if (failed) return null
  return (
    <figure className="plate">
      <img
        className="plate__art"
        src={src}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
      <figcaption className="plate__credit">{credit}</figcaption>
    </figure>
  )
}
