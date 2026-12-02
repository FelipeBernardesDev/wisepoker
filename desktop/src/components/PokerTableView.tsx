import { useEffect, useMemo, useRef, useState } from 'react'
import { Coins, History, LogOut, Volume2, VolumeX, Wifi, WifiOff } from 'lucide-react'
import { desktopApi, getTableWsUrl, type HandHistoryItem, type PokerTable, type UserProfile } from '@/lib/api'
import { soundManager, type SoundEffect } from '@/lib/sounds'
import { PlayingCard } from './PlayingCard'

interface PokerTableViewProps {
  tableId: string
  user: UserProfile
  onCloseTable?: () => void
}

function getSeatPosition(seatIndex: number, maxPlayers: number): { top: string; left: string } {
  const angle = Math.PI / 2 + (2 * Math.PI * seatIndex) / maxPlayers
  const rx = 42
  const ry = 37
  const left = 50 + rx * Math.cos(angle)
  const top = 50 + ry * Math.sin(angle)
  return { top: `${top}%`, left: `${left}%` }
}

const ACTION_SOUND: Record<string, SoundEffect> = {
  FOLD: 'fold',
  CHECK: 'check',
  CALL: 'call',
  BET: 'bet',
  RAISE: 'raise',
  ALL_IN: 'all-in',
  TIMEOUT: 'fold',
}

export function PokerTableView({ tableId, user, onCloseTable }: PokerTableViewProps) {
  const [table, setTable] = useState<PokerTable | null>(null)
  const [state, setState] = useState<any>(null)
  const [wsConnected, setWsConnected] = useState(false)
  const [banner, setBanner] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [muted, setMuted] = useState(() => soundManager.isMuted())

  // Asset fallback flags
  const [feltImgFailed, setFeltImgFailed] = useState(false)
  const [dealerImgFailed, setDealerImgFailed] = useState(false)
  const [chipImgFailed, setChipImgFailed] = useState(false)
  const [avatarImgFailed, setAvatarImgFailed] = useState(false)

  // Buy-in modal
  const [buyInSeat, setBuyInSeat] = useState<number | null>(null)
  const [buyInAmount, setBuyInAmount] = useState<number>(400)
  const [submittingBuyIn, setSubmittingBuyIn] = useState(false)

  // Bet/Raise slider
  const [raiseAmount, setRaiseAmount] = useState<number>(40)

  // Hand history drawer
  const [showHistory, setShowHistory] = useState(false)
  const [hands, setHands] = useState<HandHistoryItem[]>([])

  const wsRef = useRef<WebSocket | null>(null)
  const prevIsMyTurnRef = useRef(false)

  useEffect(() => {
    let active = true

    desktopApi.tables
      .state(tableId)
      .then((res) => {
        if (!active) return
        setTable(res.table)
        setState(res.state)
        setBuyInAmount(res.table.config.minBuyIn)
      })
      .catch((err) => {
        if (active) setErrorMsg(err.message || 'Erro ao carregar mesa')
      })

    const ws = new WebSocket(getTableWsUrl(tableId))
    wsRef.current = ws

    ws.onopen = () => {
      if (active) setWsConnected(true)
    }

    ws.onclose = () => {
      if (active) setWsConnected(false)
    }

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data)
        if (msg.type === 'TABLE_CONNECTED' || msg.type === 'TABLE_STATE' || msg.type === 'TABLE_UPDATED') {
          setState(msg.state)
        } else if (msg.type === 'HAND_DEALT') {
          soundManager.play('deal')
        } else if (msg.type === 'ACTION_EXECUTED') {
          const sfx = ACTION_SOUND[msg.action?.type]
          if (sfx) soundManager.play(sfx)
        } else if (msg.type === 'HAND_FINISHED') {
          soundManager.play('win')
          const winnersText = (msg.winners ?? [])
            .map((w: any) => `Assento ${w.seat + 1} ganhou ${w.amount}`)
            .join(' • ')
          setBanner(winnersText || 'Mão finalizada!')
          setTimeout(() => setBanner(null), 4500)
        } else if (msg.type === 'ACTION_REJECTED') {
          setErrorMsg(msg.error || 'Ação rejeitada')
          setTimeout(() => setErrorMsg(null), 3500)
        } else if (msg.type === 'ERROR') {
          setErrorMsg(msg.message)
          setTimeout(() => setErrorMsg(null), 3500)
        }
      } catch {
        // ignore invalid payload
      }
    }

    const pingInterval = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'PING' }))
      }
    }, 20000)

    return () => {
      active = false
      clearInterval(pingInterval)
      ws.close()
    }
  }, [tableId])

  const maxPlayers = table?.config.maxPlayers ?? state?.maxPlayers ?? 6
  const players: any[] = state?.players ?? Array.from({ length: maxPlayers }, () => null)

  const mySeatIndex = useMemo(
    () => players.findIndex((p) => p && p.id === user.id),
    [players, user.id],
  )
  const myPlayer = mySeatIndex >= 0 ? players[mySeatIndex] : null
  const isMyTurn = state?.actionTo !== null && state?.actionTo !== undefined && state.actionTo === mySeatIndex

  // Play alert sound when turn switches to local player
  useEffect(() => {
    if (isMyTurn && !prevIsMyTurnRef.current) {
      soundManager.play('your-turn')
    }
    prevIsMyTurnRef.current = isMyTurn
  }, [isMyTurn])

  const totalPot = useMemo(() => {
    if (!state?.pots || !Array.isArray(state.pots)) return 0
    return state.pots.reduce((sum: number, p: any) => sum + (p.amount ?? 0), 0)
  }, [state?.pots])

  const highestBet = useMemo(() => {
    if (!state?.currentBets) return 0
    const values = Object.values(state.currentBets) as number[]
    return values.length > 0 ? Math.max(0, ...values) : 0
  }, [state?.currentBets])

  const myCurrentBet = useMemo(() => {
    if (mySeatIndex < 0 || !state?.currentBets) return 0
    return state.currentBets[mySeatIndex] ?? 0
  }, [mySeatIndex, state?.currentBets])

  const toCall = Math.max(0, highestBet - myCurrentBet)
  const minRaise = Math.max(state?.minRaise ?? table?.config.bigBlind ?? 20, highestBet + (table?.config.bigBlind ?? 20))

  useEffect(() => {
    if (isMyTurn && myPlayer) {
      setRaiseAmount(Math.min(myPlayer.stack + myCurrentBet, minRaise))
    }
  }, [isMyTurn, minRaise, myPlayer?.stack, myCurrentBet])

  const sendAction = (action: string, amount?: number) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      setErrorMsg('WebSocket desconectado')
      return
    }
    wsRef.current.send(
      JSON.stringify({
        type: 'ACTION',
        action,
        ...(amount !== undefined ? { amount } : {}),
      }),
    )
  }

  const handleBuyIn = async () => {
    if (buyInSeat === null) return
    setSubmittingBuyIn(true)
    setErrorMsg(null)
    try {
      await desktopApi.tables.buyIn(tableId, {
        amount: buyInAmount,
        seat: buyInSeat,
      })
      setBuyInSeat(null)
    } catch (err: any) {
      setErrorMsg(err.message || 'Erro ao fazer buy-in')
    } finally {
      setSubmittingBuyIn(false)
    }
  }

  const handleLeave = async () => {
    setErrorMsg(null)
    try {
      await desktopApi.tables.leave(tableId)
      if (onCloseTable) onCloseTable()
    } catch (err: any) {
      setErrorMsg(err.message || 'Não foi possível sair da mesa')
    }
  }

  const toggleHistory = async () => {
    if (!showHistory) {
      try {
        const res = await desktopApi.tables.hands(tableId, 1, 20)
        setHands(res.hands)
      } catch {
        setHands([])
      }
    }
    setShowHistory((v) => !v)
  }

  return (
    <div className="relative flex h-full flex-col bg-zinc-950">
      {/* Table Top Bar */}
      <header className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/90 px-4 py-2.5">
        <div className="flex items-center gap-3">
          <span className="text-sm font-bold text-white">{table?.name ?? 'Carregando mesa...'}</span>
          {table && (
            <span className="rounded bg-zinc-800 px-2 py-0.5 text-[11px] font-semibold text-zinc-300">
              {table.config.smallBlind}/{table.config.bigBlind} {table.currency}
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium ${
              wsConnected ? 'bg-emerald-500/15 text-emerald-400' : 'bg-red-500/15 text-red-400'
            }`}
          >
            {wsConnected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            {wsConnected ? 'Live' : 'Offline'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setMuted(soundManager.toggleMute())}
            title={muted ? 'Ativar som' : 'Silenciar som'}
            className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800"
          >
            {muted ? <VolumeX className="h-3.5 w-3.5 text-red-400" /> : <Volume2 className="h-3.5 w-3.5 text-emerald-400" />}
          </button>

          <button
            onClick={toggleHistory}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
          >
            <History className="h-3.5 w-3.5" />
            Histórico
          </button>

          {myPlayer && (
            <button
              onClick={handleLeave}
              className="flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-500/20"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sair da Mesa (Cash Out)
            </button>
          )}
        </div>
      </header>

      {errorMsg && (
        <div className="absolute left-1/2 top-14 z-40 -translate-x-1/2 rounded-xl border border-red-500/50 bg-red-950/95 px-4 py-2 text-xs font-semibold text-red-200 shadow-xl">
          {errorMsg}
        </div>
      )}

      {banner && (
        <div className="absolute left-1/2 top-14 z-40 -translate-x-1/2 rounded-xl border border-amber-400/50 bg-amber-950/95 px-5 py-2 text-xs font-bold text-amber-200 shadow-xl">
          🏆 {banner}
        </div>
      )}

      {/* Poker Table Arena */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_center,_#18181b_0%,_#09090b_100%)] p-6">
        <div className="relative h-[460px] w-full max-w-[880px]">
          {/* Outer Wooden Rail + Emerald Felt (with optional custom image) */}
          <div className="absolute inset-8 overflow-hidden rounded-[220px] border-[14px] border-amber-950/90 bg-[radial-gradient(ellipse_at_center,_#065f46_0%,_#064e3b_55%,_#022c22_100%)] shadow-[0_25px_70px_rgba(0,0,0,0.85),inset_0_0_40px_rgba(0,0,0,0.6)]">
            {!feltImgFailed && (
              <img
                src="./assets/table/table-felt.png"
                alt=""
                onError={() => setFeltImgFailed(true)}
                className="pointer-events-none absolute inset-0 h-full w-full object-cover"
              />
            )}

            <div className="relative z-10 flex h-full flex-col items-center justify-center">
              {/* Pot */}
              <div className="mb-3 flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-black/55 px-4 py-1 text-xs font-bold text-amber-300">
                {!chipImgFailed ? (
                  <img
                    src="./assets/table/chip.png"
                    alt=""
                    onError={() => setChipImgFailed(true)}
                    className="h-4 w-4 object-contain"
                  />
                ) : (
                  <Coins className="h-3.5 w-3.5" />
                )}
                Pote: {totalPot.toLocaleString('pt-BR')} {table?.currency ?? 'PLAY'}
              </div>

              {/* Community Board Cards */}
              <div className="flex min-h-[82px] items-center justify-center gap-2">
                {state?.board && state.board.length > 0 ? (
                  state.board.map((card: any, idx: number) => (
                    <PlayingCard key={idx} card={card} size="lg" />
                  ))
                ) : (
                  <div className="text-xs font-medium uppercase tracking-widest text-emerald-200/40">
                    {state?.handNumber > 0 ? 'Pré-Flop' : 'Aguardando Jogadores'}
                  </div>
                )}
              </div>

              {state?.handNumber > 0 && (
                <div className="mt-2 text-[10px] font-semibold uppercase tracking-widest text-emerald-200/50">
                  Mão #{state.handNumber} {state.street ? `• ${state.street}` : ''}
                </div>
              )}
            </div>
          </div>

          {/* Player Seats */}
          {Array.from({ length: maxPlayers }).map((_, seatIdx) => {
            const p = players[seatIdx]
            const pos = getSeatPosition(seatIdx, maxPlayers)
            const isDealer = state?.buttonSeat === seatIdx && state?.handNumber > 0
            const isTurn = state?.actionTo === seatIdx
            const bet = state?.currentBets?.[seatIdx] ?? 0
            const holeCards = p?.holeCards ?? p?.cards ?? []

            return (
              <div
                key={seatIdx}
                style={{ top: pos.top, left: pos.left }}
                className="absolute z-20 -translate-x-1/2 -translate-y-1/2"
              >
                {p ? (
                  <div className="flex flex-col items-center">
                    {/* Hole cards */}
                    {holeCards.length > 0 && !p.folded && (
                      <div className="-mb-2 flex gap-1">
                        {holeCards.map((c: any, idx: number) => (
                          <PlayingCard
                            key={idx}
                            card={c}
                            hidden={p.id !== user.id && (!state?.winners || state.winners.length === 0)}
                            size="sm"
                          />
                        ))}
                      </div>
                    )}

                    {/* Player Box */}
                    <div
                      className={`relative flex min-w-[134px] items-center gap-2 rounded-xl border px-2.5 py-2 shadow-lg transition ${
                        isTurn
                          ? 'border-amber-400 bg-zinc-900 ring-2 ring-amber-400/40'
                          : p.folded
                            ? 'border-zinc-800 bg-zinc-950/80 opacity-50'
                            : p.id === user.id
                              ? 'border-emerald-500/60 bg-zinc-900'
                              : 'border-zinc-700 bg-zinc-900/95'
                      }`}
                    >
                      {!avatarImgFailed && (
                        <img
                          src="./assets/avatars/default-avatar.png"
                          alt=""
                          onError={() => setAvatarImgFailed(true)}
                          className="h-8 w-8 rounded-full border border-zinc-700 object-cover"
                        />
                      )}

                      <div className="min-w-0 flex-1 text-left">
                        <div className="truncate text-xs font-bold text-white">{p.name}</div>
                        <div className="text-[11px] font-semibold text-emerald-400">
                          {Number(p.stack).toLocaleString('pt-BR')}
                        </div>
                        {p.allIn && (
                          <div className="text-[9px] font-black uppercase text-amber-400">
                            ALL-IN
                          </div>
                        )}
                      </div>

                      {isDealer && (
                        dealerImgFailed ? (
                          <span className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full border border-amber-300 bg-amber-500 text-[10px] font-black text-zinc-950 shadow">
                            D
                          </span>
                        ) : (
                          <img
                            src="./assets/table/dealer-button.png"
                            alt="D"
                            onError={() => setDealerImgFailed(true)}
                            className="absolute -right-2.5 -top-2.5 h-6 w-6 object-contain drop-shadow"
                          />
                        )
                      )}
                    </div>

                    {bet > 0 && (
                      <div className="mt-1 flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[10px] font-bold text-amber-300">
                        {!chipImgFailed && (
                          <img
                            src="./assets/table/chip.png"
                            alt=""
                            className="h-3 w-3 object-contain"
                          />
                        )}
                        {bet}
                      </div>
                    )}
                  </div>
                ) : (
                  <button
                    disabled={Boolean(myPlayer)}
                    onClick={() => {
                      setBuyInSeat(seatIdx)
                      setBuyInAmount(table?.config.minBuyIn ?? 400)
                    }}
                    className="rounded-xl border border-dashed border-zinc-600 bg-zinc-900/80 px-4 py-2.5 text-xs font-semibold text-zinc-300 transition hover:border-emerald-400 hover:text-emerald-300 disabled:cursor-default disabled:opacity-40"
                  >
                    + Sentar ({seatIdx + 1})
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* Bottom Action Bar (PokerStars style) */}
      <footer className="flex min-h-[76px] items-center justify-between border-t border-zinc-800 bg-zinc-900 px-6 py-3">
        <div className="text-xs text-zinc-400">
          {myPlayer ? (
            <span>
              Seu Stack:{' '}
              <strong className="text-emerald-400">
                {Number(myPlayer.stack).toLocaleString('pt-BR')}
              </strong>
            </span>
          ) : (
            <span>Clique em um assento vazio para entrar na mesa</span>
          )}
        </div>

        {isMyTurn && myPlayer ? (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => sendAction('FOLD')}
              className="rounded-xl bg-red-600/90 px-5 py-2.5 text-xs font-bold uppercase tracking-wide text-white transition hover:bg-red-500"
            >
              Fold
            </button>

            {toCall === 0 ? (
              <button
                onClick={() => sendAction('CHECK')}
                className="rounded-xl bg-sky-600 px-5 py-2.5 text-xs font-bold uppercase tracking-wide text-white transition hover:bg-sky-500"
              >
                Check
              </button>
            ) : (
              <button
                onClick={() => sendAction('CALL')}
                className="rounded-xl bg-sky-600 px-5 py-2.5 text-xs font-bold uppercase tracking-wide text-white transition hover:bg-sky-500"
              >
                Call {toCall}
              </button>
            )}

            <div className="flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5">
              <input
                type="range"
                min={minRaise}
                max={myPlayer.stack + myCurrentBet}
                value={raiseAmount}
                onChange={(e) => setRaiseAmount(Number(e.target.value))}
                className="w-28 accent-emerald-500"
              />
              <button
                onClick={() =>
                  sendAction(highestBet > 0 ? 'RAISE' : 'BET', raiseAmount)
                }
                className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-500"
              >
                {highestBet > 0 ? 'Raise' : 'Bet'} {raiseAmount}
              </button>
              <button
                onClick={() => sendAction('ALL_IN')}
                className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-zinc-950 transition hover:bg-amber-400"
              >
                All-In
              </button>
            </div>
          </div>
        ) : (
          <div className="text-xs font-medium text-zinc-500">
            {state?.actionTo !== null && state?.actionTo !== undefined
              ? `Vez do Assento ${state.actionTo + 1}`
              : 'Aguardando próxima mão...'}
          </div>
        )}
      </footer>

      {/* Buy-in Modal */}
      {buyInSeat !== null && table && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-white">Buy-in • Assento {buyInSeat + 1}</h3>
            <p className="mt-1 text-xs text-zinc-400">
              Escolha quantas fichas transferir da sua carteira principal:
            </p>

            <div className="mt-5">
              <div className="flex justify-between text-xs text-zinc-400">
                <span>Mín: {table.config.minBuyIn}</span>
                <span className="text-base font-extrabold text-emerald-400">{buyInAmount}</span>
                <span>Máx: {table.config.maxBuyIn}</span>
              </div>
              <input
                type="range"
                min={table.config.minBuyIn}
                max={table.config.maxBuyIn}
                step={table.config.bigBlind}
                value={buyInAmount}
                onChange={(e) => setBuyInAmount(Number(e.target.value))}
                className="mt-3 w-full accent-emerald-500"
              />
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                onClick={() => setBuyInSeat(null)}
                className="rounded-lg border border-zinc-700 px-4 py-2 text-xs text-zinc-300"
              >
                Cancelar
              </button>
              <button
                onClick={handleBuyIn}
                disabled={submittingBuyIn}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {submittingBuyIn ? 'Entrando...' : 'Confirmar Buy-in'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hand History Drawer */}
      {showHistory && (
        <aside className="absolute right-0 top-12 z-30 h-[calc(100%-3rem)] w-80 overflow-y-auto border-l border-zinc-800 bg-zinc-900/95 p-4 shadow-2xl">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-white">
              Histórico de Mãos
            </h3>
            <button onClick={() => setShowHistory(false)} className="text-xs text-zinc-400">
              ✕
            </button>
          </div>
          {hands.length === 0 ? (
            <p className="text-xs text-zinc-500">Nenhuma mão registrada ainda.</p>
          ) : (
            <div className="space-y-2.5">
              {hands.map((h) => (
                <div key={h.id} className="rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-xs">
                  <div className="flex justify-between font-bold text-zinc-200">
                    <span>Mão #{h.handNumber}</span>
                    <span className="text-amber-400">Rake {h.rakeAmount}</span>
                  </div>
                  <div className="mt-1 text-[11px] text-zinc-400">
                    {h.winners.map((w) => `Assento ${w.seat + 1}: +${w.amount}`).join(', ')}
                  </div>
                </div>
              ))}
            </div>
          )}
        </aside>
      )}
    </div>
  )
}
