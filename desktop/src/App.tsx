import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { desktopApi, type PokerTable, type UserProfile } from '@/lib/api'
import { LoginView } from '@/components/LoginView'
import { LobbyView } from '@/components/LobbyView'
import { PokerTableView } from '@/components/PokerTableView'

function getHashTableId(): string | null {
  const hash = window.location.hash
  if (hash.startsWith('#table/')) {
    return hash.replace('#table/', '').trim() || null
  }
  return null
}

export function App() {
  const [user, setUser] = useState<UserProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [openTables, setOpenTables] = useState<PokerTable[]>([])
  const [activeTab, setActiveTab] = useState<string>('lobby')

  // Support dedicated Electron table windows opened via #table/:id
  const standaloneTableId = getHashTableId()

  useEffect(() => {
    desktopApi.auth
      .me()
      .then((res) => setUser(res.user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false))
  }, [])

  const handleOpenTableTab = (table: PokerTable) => {
    setOpenTables((prev) => (prev.some((t) => t.id === table.id) ? prev : [...prev, table]))
    setActiveTab(table.id)
  }

  const handleCloseTableTab = (tableId: string) => {
    setOpenTables((prev) => prev.filter((t) => t.id !== tableId))
    if (activeTab === tableId) {
      setActiveTab('lobby')
    }
  }

  const handleLogout = async () => {
    await desktopApi.auth.logout().catch(() => {})
    setUser(null)
    setOpenTables([])
    setActiveTab('lobby')
  }

  if (loading) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-zinc-950 text-sm text-zinc-400">
        Iniciando WisePoker Desktop...
      </div>
    )
  }

  if (!user) {
    return <LoginView onSuccess={(u) => setUser(u)} />
  }

  if (standaloneTableId) {
    return (
      <div className="h-screen w-screen overflow-hidden">
        <PokerTableView tableId={standaloneTableId} user={user} />
      </div>
    )
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-zinc-950">
      {/* Multi-Table Tab Bar (PokerStars style) */}
      {openTables.length > 0 && (
        <div className="flex items-center gap-1 border-b border-zinc-800 bg-zinc-950 px-3 pt-1.5">
          <button
            onClick={() => setActiveTab('lobby')}
            className={`rounded-t-lg px-4 py-1.5 text-xs font-bold transition ${
              activeTab === 'lobby'
                ? 'bg-zinc-900 text-emerald-400 border-t border-x border-zinc-800'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Lobby Principal
          </button>

          {openTables.map((t) => (
            <div
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`flex cursor-pointer items-center gap-2 rounded-t-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                activeTab === t.id
                  ? 'bg-zinc-900 text-white border-t border-x border-zinc-800'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <span>{t.name}</span>
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  handleCloseTableTab(t.id)
                }}
                className="rounded p-0.5 text-zinc-500 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="flex-1 overflow-hidden">
        {activeTab === 'lobby' ? (
          <LobbyView user={user} onLogout={handleLogout} onOpenTableTab={handleOpenTableTab} />
        ) : (
          <PokerTableView
            key={activeTab}
            tableId={activeTab}
            user={user}
            onCloseTable={() => handleCloseTableTab(activeTab)}
          />
        )}
      </div>
    </div>
  )
}

export default App
