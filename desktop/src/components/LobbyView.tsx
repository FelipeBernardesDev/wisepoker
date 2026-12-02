import { useEffect, useState, type FormEvent } from 'react'
import {
  AppWindow,
  Coins,
  Gift,
  LogOut,
  Plus,
  RefreshCw,
  Spade,
  Users,
  Wallet,
} from 'lucide-react'
import {
  desktopApi,
  type HandHistoryItem,
  type PokerTable,
  type UserProfile,
  type WalletAccount,
} from '@/lib/api'

interface LobbyViewProps {
  user: UserProfile
  onLogout: () => void
  onOpenTableTab: (table: PokerTable) => void
}

export function LobbyView({ user, onLogout, onOpenTableTab }: LobbyViewProps) {
  const [tables, setTables] = useState<PokerTable[]>([])
  const [selectedTable, setSelectedTable] = useState<PokerTable | null>(null)
  const [recentHands, setRecentHands] = useState<HandHistoryItem[]>([])
  const [accounts, setAccounts] = useState<WalletAccount[]>([])
  const [loading, setLoading] = useState(true)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [showCreateModal, setShowCreateModal] = useState(false)

  // Create table form state
  const [newName, setNewName] = useState('NLH 10/20 Mesa Principal')
  const [smallBlind, setSmallBlind] = useState(10)
  const [bigBlind, setBigBlind] = useState(20)
  const [minBuyIn, setMinBuyIn] = useState(400)
  const [maxBuyIn, setMaxBuyIn] = useState(2000)
  const [maxPlayers, setMaxPlayers] = useState(6)

  const loadData = async () => {
    setLoading(true)
    try {
      const [tablesRes, walletRes] = await Promise.all([
        desktopApi.tables.list(),
        desktopApi.wallet.get(),
      ])
      setTables(tablesRes.tables)
      setAccounts(walletRes.wallet.accounts)
      if (tablesRes.tables.length > 0 && !selectedTable) {
        setSelectedTable(tablesRes.tables[0])
      }
    } catch (err: any) {
      setFeedback(err.message || 'Erro ao carregar lobby')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  useEffect(() => {
    if (!selectedTable) {
      setRecentHands([])
      return
    }
    desktopApi.tables
      .hands(selectedTable.id, 1, 5)
      .then((res) => setRecentHands(res.hands))
      .catch(() => setRecentHands([]))
  }, [selectedTable?.id])

  const handleClaim = async () => {
    try {
      const res = await desktopApi.wallet.claim()
      setFeedback(`+${Number(res.amount).toLocaleString('pt-BR')} fichas PLAY resgatadas!`)
      await loadData()
    } catch (err: any) {
      setFeedback(err.message)
    }
  }

  const handleCreateTable = async (e: FormEvent) => {
    e.preventDefault()
    try {
      const res = await desktopApi.tables.create({
        name: newName,
        currency: 'PLAY',
        config: {
          smallBlind: Number(smallBlind),
          bigBlind: Number(bigBlind),
          minBuyIn: Number(minBuyIn),
          maxBuyIn: Number(maxBuyIn),
          maxPlayers: Number(maxPlayers),
          actionTimeoutSeconds: 15,
        },
      })
      setShowCreateModal(false)
      setSelectedTable(res.table)
      await loadData()
    } catch (err: any) {
      setFeedback(err.message)
    }
  }

  const openInSeparateWindow = (table: PokerTable) => {
    if (window.wisepokerDesktop?.openTableWindow) {
      window.wisepokerDesktop.openTableWindow(table.id, table.name)
    } else {
      onOpenTableTab(table)
    }
  }

  const mainPlay = accounts.find((a) => a.type === 'MAIN' && a.currency === 'PLAY')
  const inPlay = accounts.find((a) => a.type === 'IN_PLAY' && a.currency === 'PLAY')

  return (
    <div className="flex h-full flex-col bg-zinc-950">
      {/* PokerStars-style Top Toolbar */}
      <header className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900 px-5 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-700">
            <Spade className="h-5 w-5 text-white" />
          </div>
          <div>
            <div className="text-sm font-bold text-white">WisePoker Lobby</div>
            <div className="text-[11px] text-zinc-400">
              Conectado como <span className="font-semibold text-emerald-400">{user.userName}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-4 rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-1.5 text-xs">
            <div className="flex items-center gap-1.5">
              <Wallet className="h-3.5 w-3.5 text-emerald-400" />
              <span className="text-zinc-400">Caixa:</span>
              <span className="font-bold text-white">
                {Number(mainPlay?.balance ?? 0).toLocaleString('pt-BR')}
              </span>
            </div>
            <div className="h-3.5 w-px bg-zinc-800" />
            <div className="flex items-center gap-1.5">
              <Coins className="h-3.5 w-3.5 text-amber-400" />
              <span className="text-zinc-400">Em Jogo:</span>
              <span className="font-bold text-amber-300">
                {Number(inPlay?.balance ?? 0).toLocaleString('pt-BR')}
              </span>
            </div>
          </div>

          <button
            onClick={handleClaim}
            className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold text-zinc-950 transition hover:bg-amber-400"
          >
            <Gift className="h-3.5 w-3.5" />
            Fichas Grátis
          </button>

          {user.role === 'ADMIN' && (
            <button
              onClick={() => setShowCreateModal(true)}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-emerald-500"
            >
              <Plus className="h-3.5 w-3.5" />
              Nova Mesa
            </button>
          )}

          <button
            onClick={loadData}
            title="Atualizar Lobby"
            className="rounded-lg border border-zinc-800 bg-zinc-950 p-2 text-zinc-400 hover:text-white"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            onClick={onLogout}
            title="Sair"
            className="rounded-lg border border-zinc-800 bg-zinc-950 p-2 text-zinc-400 hover:border-red-900 hover:text-red-400"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {feedback && (
        <div className="flex items-center justify-between border-b border-emerald-500/30 bg-emerald-500/10 px-5 py-2 text-xs text-emerald-300">
          <span>{feedback}</span>
          <button onClick={() => setFeedback(null)} className="font-bold hover:text-white">
            ✕
          </button>
        </div>
      )}

      {/* Main Split View: Tables List (Left) + Table Details (Right) */}
      <div className="flex flex-1 overflow-hidden">
        <div className="flex-1 overflow-y-auto border-r border-zinc-800">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 border-b border-zinc-800 bg-zinc-900/95 text-[11px] uppercase tracking-wider text-zinc-400">
              <tr>
                <th className="px-5 py-3">Mesa</th>
                <th className="px-4 py-3">Blinds</th>
                <th className="px-4 py-3">Buy-in</th>
                <th className="px-4 py-3">Assentos</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {tables.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-sm text-zinc-500">
                    Nenhuma mesa disponível no momento.
                  </td>
                </tr>
              ) : (
                tables.map((table) => {
                  const isSelected = selectedTable?.id === table.id
                  return (
                    <tr
                      key={table.id}
                      onClick={() => setSelectedTable(table)}
                      onDoubleClick={() => onOpenTableTab(table)}
                      className={`cursor-pointer transition ${
                        isSelected ? 'bg-emerald-500/10' : 'hover:bg-zinc-900/70'
                      }`}
                    >
                      <td className="px-5 py-3.5 font-semibold text-white">{table.name}</td>
                      <td className="px-4 py-3.5 text-zinc-300">
                        {table.config.smallBlind}/{table.config.bigBlind} {table.currency}
                      </td>
                      <td className="px-4 py-3.5 text-zinc-400">
                        {table.config.minBuyIn} - {table.config.maxBuyIn}
                      </td>
                      <td className="px-4 py-3.5 text-zinc-300">
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5 text-zinc-500" />
                          {table.config.maxPlayers} max
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            table.status === 'ACTIVE'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : 'bg-zinc-800 text-zinc-300'
                          }`}
                        >
                          {table.status}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            onOpenTableTab(table)
                          }}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-500"
                        >
                          Abrir Mesa
                        </button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Right Sidebar: Selected Table Info & Recent Hands */}
        <aside className="flex w-80 flex-col justify-between bg-zinc-900/50 p-5">
          {selectedTable ? (
            <div className="space-y-5 overflow-y-auto">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-400">
                  Mesa Selecionada
                </span>
                <h2 className="mt-1 text-lg font-bold text-white">{selectedTable.name}</h2>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-2.5">
                    <div className="text-zinc-500">Blinds</div>
                    <div className="font-bold text-white">
                      {selectedTable.config.smallBlind}/{selectedTable.config.bigBlind}
                    </div>
                  </div>
                  <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-2.5">
                    <div className="text-zinc-500">Timeout</div>
                    <div className="font-bold text-white">
                      {selectedTable.config.actionTimeoutSeconds ?? 15}s
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <button
                  onClick={() => onOpenTableTab(selectedTable)}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-500"
                >
                  Entrar na Mesa (Aba)
                </button>
                {window.wisepokerDesktop?.isElectron && (
                  <button
                    onClick={() => openInSeparateWindow(selectedTable)}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-800"
                  >
                    <AppWindow className="h-3.5 w-3.5" />
                    Abrir em Nova Janela
                  </button>
                )}
              </div>

              <div>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-zinc-400">
                  Últimas Mãos
                </h3>
                {recentHands.length === 0 ? (
                  <p className="text-xs text-zinc-500">Nenhuma mão registrada ainda nesta mesa.</p>
                ) : (
                  <div className="space-y-2">
                    {recentHands.map((h) => (
                      <div
                        key={h.id}
                        className="rounded-lg border border-zinc-800 bg-zinc-950 p-2.5 text-xs"
                      >
                        <div className="flex justify-between font-semibold text-zinc-200">
                          <span>Mão #{h.handNumber}</span>
                          <span className="text-amber-400">Rake: {h.rakeAmount}</span>
                        </div>
                        <div className="mt-1 text-[11px] text-zinc-400">
                          Vencedores:{' '}
                          {h.winners
                            .map((w) => `Assento ${w.seat + 1} (+${w.amount})`)
                            .join(', ')}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-zinc-500">
              Selecione uma mesa para ver detalhes
            </div>
          )}
        </aside>
      </div>

      {/* Create Table Modal (Admin) */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl">
            <h2 className="text-lg font-bold text-white">Criar Nova Mesa</h2>
            <form onSubmit={handleCreateTable} className="mt-4 space-y-3 text-sm">
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Nome da Mesa</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Small Blind</label>
                  <input
                    type="number"
                    min={1}
                    value={smallBlind}
                    onChange={(e) => setSmallBlind(Number(e.target.value))}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Big Blind</label>
                  <input
                    type="number"
                    min={2}
                    value={bigBlind}
                    onChange={(e) => setBigBlind(Number(e.target.value))}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Min Buy-in</label>
                  <input
                    type="number"
                    min={10}
                    value={minBuyIn}
                    onChange={(e) => setMinBuyIn(Number(e.target.value))}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">Max Buy-in</label>
                  <input
                    type="number"
                    min={20}
                    value={maxBuyIn}
                    onChange={(e) => setMaxBuyIn(Number(e.target.value))}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-white"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Máximo de Jogadores</label>
                <input
                  type="number"
                  min={2}
                  max={10}
                  value={maxPlayers}
                  onChange={(e) => setMaxPlayers(Number(e.target.value))}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-lg border border-zinc-700 px-4 py-2 text-xs text-zinc-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500"
                >
                  Criar Mesa
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
