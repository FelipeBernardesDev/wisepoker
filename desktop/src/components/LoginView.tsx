import { useState, type FormEvent } from 'react'
import { ExternalLink, LogIn, Spade } from 'lucide-react'
import { desktopApi, type UserProfile } from '@/lib/api'

export function LoginView({ onSuccess }: { onSuccess: (user: UserProfile) => void }) {
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const res = await desktopApi.auth.login({
        identifier: identifier.trim(),
        password,
      })
      onSuccess(res.user)
    } catch (err: any) {
      setError(err.message || 'Credenciais inválidas')
    } finally {
      setLoading(false)
    }
  }

  const openPortalRegister = () => {
    const url = 'http://localhost:5173/register'
    if (window.wisepokerDesktop?.openExternal) {
      window.wisepokerDesktop.openExternal(url)
    } else {
      window.open(url, '_blank')
    }
  }

  return (
    <div className="flex h-screen w-screen items-center justify-center bg-gradient-to-b from-zinc-900 via-zinc-950 to-black px-4">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900/80 p-8 shadow-2xl">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-emerald-700 shadow-lg shadow-emerald-950/60">
            <Spade className="h-7 w-7 text-white" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">
            Wise<span className="text-emerald-400">Poker</span> Desktop
          </h1>
          <p className="mt-1 text-xs text-zinc-400">
            Entre com sua conta WisePoker para acessar o Lobby e as Mesas
          </p>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Usuário ou E-mail
            </label>
            <input
              type="text"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="seu_usuario"
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Senha
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-emerald-500"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white transition hover:bg-emerald-500 disabled:opacity-50"
          >
            <LogIn className="h-4 w-4" />
            {loading ? 'Conectando...' : 'Entrar no Lobby'}
          </button>
        </form>

        <div className="mt-6 border-t border-zinc-800 pt-5 text-center">
          <p className="text-xs text-zinc-400">Não tem conta ainda?</p>
          <button
            type="button"
            onClick={openPortalRegister}
            className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 hover:underline"
          >
            Criar conta no Portal Web
            <ExternalLink className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  )
}
