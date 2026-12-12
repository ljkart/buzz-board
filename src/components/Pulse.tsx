const WORDS = ['', 'Quiet', 'Some talk', 'Discussed', 'Widely discussed', 'Everywhere']

/** How much a story is being discussed across platforms: five small bars and one word. Quiet on purpose. */
export function Pulse({ level }: { level: number }) {
  const shown = Math.max(1, Math.min(5, Math.round(level)))
  return (
    <span className="pulse" title="How much this is being discussed across platforms">
      <span className="pulse__bars" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((n) => (
          <i key={n} data-on={n <= shown || undefined} />
        ))}
      </span>
      {WORDS[shown]}
    </span>
  )
}
