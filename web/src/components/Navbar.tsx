import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Download, LogOut, Spade, User, Wallet } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'

export function Navbar() {
  const { user, logout } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()

  const handleLogout = async () => {
    await logout()
    navigate('/')
  }

  const navLinkClass = (path: string) =>
    `text-sm font-medium transition-colors ${
      location.pathname === path ? 'text-emerald-400' : 'text-zinc-300 hover:text-white'
    }`

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-zinc-950/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link to="/" className="flex items-center gap-2.5 group">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-700 shadow-lg shadow-emerald-950/50">
            <Spade className="h-5 w-5 text-white" />
          </div>
          <span className="text-lg font-bold tracking-tight text-white">
            Wise<span className="text-emerald-400">Poker</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-7 md:flex">
          <Link to="/" className={navLinkClass('/')}>
            Início
          </Link>
          <Link to="/download" className={navLinkClass('/download')}>
            Baixar App PC
          </Link>
          {user && (
            <Link to="/dashboard" className={navLinkClass('/dashboard')}>
              Minha Conta & Carteira
            </Link>
          )}
        </nav>

        <div className="flex items-center gap-3">
          {user ? (
            <>
              <Link
                to="/dashboard"
                className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-sm font-medium text-zinc-200 hover:border-zinc-700 hover:text-white"
              >
                <Wallet className="h-4 w-4 text-emerald-400" />
                <span>{user.userName}</span>
              </Link>
              <button
                onClick={handleLogout}
                title="Sair"
                className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-1.5 text-sm text-zinc-400 transition hover:border-red-900/60 hover:text-red-400"
              >
                <LogOut className="h-4 w-4" />
                <span className="hidden sm:inline">Sair</span>
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="rounded-lg px-3.5 py-2 text-sm font-medium text-zinc-300 transition hover:text-white"
              >
                Entrar
              </Link>
              <Link
                to="/register"
                className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-md shadow-emerald-950/50 transition hover:bg-emerald-500"
              >
                <User className="h-4 w-4" />
                Criar Conta
              </Link>
              <Link
                to="/download"
                className="hidden items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-sm font-semibold text-amber-300 transition hover:bg-amber-500/20 sm:flex"
              >
                <Download className="h-4 w-4" />
                Jogar no PC
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  )
}
