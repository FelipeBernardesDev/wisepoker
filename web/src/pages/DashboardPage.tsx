import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { Coins, Download, Gift, RefreshCw, Wallet } from 'lucide-react'
import { api, type LedgerEntry, type WalletAccount } from '@/lib/api'
import { useAuth } from '@/contexts/AuthContext'

export function DashboardPage() {
  const { user, loading: authLoading } = useAuth()
  const [accounts, setAccounts] = useState<WalletAccount[]>([])
  const [entries, setEntries] = useState<LedgerEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [claimMsg, setClaimMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [claiming, setClaiming] = useState(false)

  const loadWallet = async () => {
    setLoading(true)
    try {
      const [walletRes, ledgerRes] = await Promise.all([api.wallet.get(), api.wallet.ledger(1, 15)])
      setAccounts(walletRes.wallet.accounts)
      setEntries(ledgerRes.ledger.entries)
    } catch {
      // handled by auth/empty states
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (user) {
      loadWallet()
    }
  }, [user])

  if (authLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-zinc-400">
        Carregando conta...
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  const handleClaim = async () => {
    setClaimMsg(null)
    setClaiming(true)
    try {
      const res = await api.wallet.claim()
      setClaimMsg({
        type: 'ok',
        text: `+${Number(res.amount).toLocaleString('pt-BR')} fichas PLAY creditadas na sua conta!`,
      })
      await loadWallet()
    } catch (err: any) {
      setClaimMsg({
        type: 'err',
        text: err.message || 'Não foi possível resgatar fichas agora',
      })
    } finally {
      setClaiming(false)
    }
  }

  const mainPlay = accounts.find((a) => a.type === 'MAIN' && a.currency === 'PLAY')
  const inPlay = accounts.find((a) => a.type === 'IN_PLAY' && a.currency === 'PLAY')

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-white">Olá, {user.userName}</h1>
          <p className="text-sm text-zinc-400">{user.email}</p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            onClick={handleClaim}
            disabled={claiming}
            className="flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-50"
          >
            <Gift className="h-4 w-4" />
            {claiming ? 'Resgatando...' : 'Resgatar Fichas Grátis'}
          </button>

          <Link
            to="/download"
            className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-sm font-semibold text-emerald-300 transition hover:bg-emerald-500/20"
          >
            <Download className="h-4 w-4" />
            Baixar Cliente PC
          </Link>
        </div>
      </div>

      {claimMsg && (
        <div
          className={`mt-5 rounded-xl border px-4 py-3 text-sm ${
            claimMsg.type === 'ok'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
              : 'border-red-500/40 bg-red-500/10 text-red-300'
          }`}
        >
          {claimMsg.text}
        </div>
      )}

      {/* Wallet Cards */}
      <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6">
          <div className="flex items-center justify-between text-zinc-400">
            <span className="text-xs font-semibold uppercase tracking-wider">Carteira Principal (PLAY)</span>
            <Wallet className="h-5 w-5 text-emerald-400" />
          </div>
          <div className="mt-3 text-3xl font-extrabold text-white">
            {Number(mainPlay?.balance ?? 0).toLocaleString('pt-BR')}
          </div>
          <p className="mt-1 text-xs text-zinc-500">Disponível para buy-in nas mesas</p>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6">
          <div className="flex items-center justify-between text-zinc-400">
            <span className="text-xs font-semibold uppercase tracking-wider">Em Jogo (IN_PLAY)</span>
            <Coins className="h-5 w-5 text-amber-400" />
          </div>
          <div className="mt-3 text-3xl font-extrabold text-white">
            {Number(inPlay?.balance ?? 0).toLocaleString('pt-BR')}
          </div>
          <p className="mt-1 text-xs text-zinc-500">Fichas atualmente alocadas em mesas</p>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-gradient-to-br from-emerald-950/60 to-zinc-900 p-6">
          <div className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
            Pronto para jogar?
          </div>
          <p className="mt-2 text-sm text-zinc-300">
            Abra o aplicativo <strong>WisePoker Desktop</strong> no seu PC e entre com o usuário{' '}
            <code className="rounded bg-zinc-800 px-1.5 py-0.5 text-emerald-300">
              {user.userName}
            </code>
            .
          </p>
        </div>
      </div>

      {/* Ledger */}
      <div className="mt-10 rounded-2xl border border-zinc-800 bg-zinc-900/60">
        <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-4">
          <h2 className="text-base font-bold text-white">Extrato do Ledger</h2>
          <button
            onClick={loadWallet}
            className="flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-white"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-zinc-800 text-xs uppercase text-zinc-500">
                <th className="px-6 py-3">Tipo</th>
                <th className="px-6 py-3">Conta</th>
                <th className="px-6 py-3">Valor</th>
                <th className="px-6 py-3">Data</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {entries.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-8 text-center text-zinc-500">
                    Nenhuma movimentação registrada ainda. Resgate suas fichas grátis acima!
                  </td>
                </tr>
              ) : (
                entries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-zinc-800/30">
                    <td className="px-6 py-3 font-medium text-zinc-200">{entry.type}</td>
                    <td className="px-6 py-3 text-zinc-400">
                      {entry.account.type} ({entry.account.currency})
                    </td>
                    <td
                      className={`px-6 py-3 font-semibold ${
                        entry.amount >= 0 ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {entry.amount >= 0 ? '+' : ''}
                      {entry.amount.toLocaleString('pt-BR')}
                    </td>
                    <td className="px-6 py-3 text-zinc-500">
                      {new Date(entry.createdAt).toLocaleString('pt-BR')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
