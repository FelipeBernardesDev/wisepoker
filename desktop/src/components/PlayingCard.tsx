export interface CardLike {
  rank?: string | number
  suit?: string
}

const SUIT_SYMBOL: Record<string, { symbol: string; red: boolean }> = {
  s: { symbol: '♠', red: false },
  spades: { symbol: '♠', red: false },
  '♠': { symbol: '♠', red: false },
  h: { symbol: '♥', red: true },
  hearts: { symbol: '♥', red: true },
  '♥': { symbol: '♥', red: true },
  d: { symbol: '♦', red: true },
  diamonds: { symbol: '♦', red: true },
  '♦': { symbol: '♦', red: true },
  c: { symbol: '♣', red: false },
  clubs: { symbol: '♣', red: false },
  '♣': { symbol: '♣', red: false },
}

function parseCard(card: string | CardLike | null | undefined): { rank: string; symbol: string; red: boolean } | null {
  if (!card) return null
  if (typeof card === 'string') {
    if (card === '??' || card.length < 2) return null
    const suitChar = card.slice(-1).toLowerCase()
    const rank = card.slice(0, -1).toUpperCase()
    const suitInfo = SUIT_SYMBOL[suitChar] ?? { symbol: suitChar, red: false }
    return { rank: rank === 'T' ? '10' : rank, ...suitInfo }
  }
  const rank = String(card.rank ?? '').toUpperCase()
  const suitKey = String(card.suit ?? '').toLowerCase()
  const suitInfo = SUIT_SYMBOL[suitKey] ?? { symbol: suitKey, red: false }
  if (!rank) return null
  return { rank: rank === 'T' ? '10' : rank, ...suitInfo }
}

export function PlayingCard({
  card,
  hidden = false,
  size = 'md',
}: {
  card?: string | CardLike | null
  hidden?: boolean
  size?: 'sm' | 'md' | 'lg'
}) {
  const sizeClass =
    size === 'sm'
      ? 'h-11 w-8 text-xs'
      : size === 'lg'
        ? 'h-20 w-14 text-base'
        : 'h-14 w-10 text-sm'

  const parsed = hidden ? null : parseCard(card)

  if (hidden || !parsed) {
    return (
      <div
        className={`${sizeClass} flex items-center justify-center rounded-md border border-sky-300/30 bg-gradient-to-br from-sky-800 to-indigo-950 shadow-md`}
      >
        <div className="h-[78%] w-[74%] rounded-sm border border-sky-300/30 bg-sky-900/50" />
      </div>
    )
  }

  return (
    <div
      className={`${sizeClass} flex flex-col items-center justify-center rounded-md border border-zinc-300 bg-white font-bold shadow-md`}
    >
      <span className={`leading-none ${parsed.red ? 'text-red-600' : 'text-zinc-900'}`}>
        {parsed.rank}
      </span>
      <span className={`leading-none ${parsed.red ? 'text-red-600' : 'text-zinc-900'}`}>
        {parsed.symbol}
      </span>
    </div>
  )
}
