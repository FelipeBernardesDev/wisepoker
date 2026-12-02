import { useState } from 'react'

export interface CardLike {
  rank?: string | number
  suit?: string
}

const SUIT_SYMBOL: Record<string, { code: string; symbol: string; red: boolean }> = {
  s: { code: 'S', symbol: '♠', red: false },
  spades: { code: 'S', symbol: '♠', red: false },
  '♠': { code: 'S', symbol: '♠', red: false },
  h: { code: 'H', symbol: '♥', red: true },
  hearts: { code: 'H', symbol: '♥', red: true },
  '♥': { code: 'H', symbol: '♥', red: true },
  d: { code: 'D', symbol: '♦', red: true },
  diamonds: { code: 'D', symbol: '♦', red: true },
  '♦': { code: 'D', symbol: '♦', red: true },
  c: { code: 'C', symbol: '♣', red: false },
  clubs: { code: 'C', symbol: '♣', red: false },
  '♣': { code: 'C', symbol: '♣', red: false },
}

function parseCard(
  card: string | CardLike | null | undefined,
): { code: string; rank: string; symbol: string; red: boolean } | null {
  if (!card) return null
  if (typeof card === 'string') {
    if (card === '??' || card.length < 2) return null
    const suitChar = card.slice(-1).toLowerCase()
    const rawRank = card.slice(0, -1).toUpperCase()
    const rankCode = rawRank === '10' ? 'T' : rawRank
    const suitInfo = SUIT_SYMBOL[suitChar] ?? { code: suitChar.toUpperCase(), symbol: suitChar, red: false }
    return {
      code: `${rankCode}${suitInfo.code}`,
      rank: rankCode === 'T' ? '10' : rankCode,
      symbol: suitInfo.symbol,
      red: suitInfo.red,
    }
  }
  const rawRank = String(card.rank ?? '').toUpperCase()
  const rankCode = rawRank === '10' ? 'T' : rawRank
  const suitKey = String(card.suit ?? '').toLowerCase()
  const suitInfo = SUIT_SYMBOL[suitKey] ?? { code: suitKey.toUpperCase(), symbol: suitKey, red: false }
  if (!rankCode) return null
  return {
    code: `${rankCode}${suitInfo.code}`,
    rank: rankCode === 'T' ? '10' : rankCode,
    symbol: suitInfo.symbol,
    red: suitInfo.red,
  }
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
  const [imgFailed, setImgFailed] = useState(false)

  const sizeClass =
    size === 'sm'
      ? 'h-11 w-8 text-xs'
      : size === 'lg'
        ? 'h-20 w-14 text-base'
        : 'h-14 w-10 text-sm'

  const parsed = hidden ? null : parseCard(card)

  if (hidden || !parsed) {
    if (!imgFailed) {
      return (
        <img
          src="./assets/cards/back.png"
          alt="Carta oculta"
          onError={() => setImgFailed(true)}
          className={`${sizeClass} rounded-md object-cover shadow-md select-none`}
          draggable={false}
        />
      )
    }

    return (
      <div
        className={`${sizeClass} flex items-center justify-center rounded-md border border-sky-300/30 bg-gradient-to-br from-sky-800 to-indigo-950 shadow-md`}
      >
        <div className="h-[78%] w-[74%] rounded-sm border border-sky-300/30 bg-sky-900/50" />
      </div>
    )
  }

  if (!imgFailed) {
    return (
      <img
        src={`./assets/cards/${parsed.code}.png`}
        alt={`${parsed.rank}${parsed.symbol}`}
        onError={() => setImgFailed(true)}
        className={`${sizeClass} rounded-md object-cover shadow-md select-none`}
        draggable={false}
      />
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
