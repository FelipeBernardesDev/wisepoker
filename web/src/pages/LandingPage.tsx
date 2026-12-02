import { Link } from 'react-router-dom'
import { ArrowRight, Download, ShieldCheck, Spade, Trophy, Wallet, Zap } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'

export function LandingPage() {
  const { user } = useAuth()

  return (
    <div className="relative overflow-hidden">
      {/* Background radial glow */}
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-emerald-500/10 blur-[120px]" />

      {/* Hero Section */}
      <section className="mx-auto max-w-6xl px-4 pb-20 pt-20 sm:px-6 lg:pt-28">
        <div className="mx-auto max-w-3xl text-center">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-300">
            <Spade className="h-3.5 w-3.5" />
            Plataforma Oficial de Poker Desktop
          </div>

          <h1 className="text-4xl font-extrabold tracking-tight text-white sm:text-6xl">
            Jogue Poker em Tempo Real com{' '}
            <span className="bg-gradient-to-r from-emerald-400 to-amber-300 bg-clip-text text-transparent">
              Precisão Profissional
            </span>
          </h1>

          <p className="mt-6 text-lg leading-relaxed text-zinc-400">
            Crie sua conta no portal WisePoker, resgate fichas grátis todos os dias, gerencie sua
            carteira e jogue no nosso cliente desktop dedicado para Windows, macOS e Linux.
          </p>

          <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
            {user ? (
              <Link
                to="/dashboard"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-7 py-3.5 text-base font-semibold text-white shadow-lg shadow-emerald-950/60 transition hover:bg-emerald-500 sm:w-auto"
              >
                <Wallet className="h-5 w-5" />
                Acessar Minha Carteira
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <Link
                to="/register"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-7 py-3.5 text-base font-semibold text-white shadow-lg shadow-emerald-950/60 transition hover:bg-emerald-500 sm:w-auto"
              >
                Criar Conta Grátis
                <ArrowRight className="h-4 w-4" />
              </Link>
            )}

            <Link
              to="/download"
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-7 py-3.5 text-base font-semibold text-amber-300 transition hover:bg-amber-500/20 sm:w-auto"
            >
              <Download className="h-5 w-5" />
              Baixar WisePoker Desktop
            </Link>
          </div>
        </div>

        {/* Mockup Preview Card */}
        <div className="mt-16 rounded-2xl border border-zinc-800/90 bg-zinc-900/70 p-2 shadow-2xl shadow-black/60">
          <div className="rounded-xl border border-zinc-800 bg-gradient-to-b from-zinc-900 to-zinc-950 p-6 sm:p-10">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full bg-red-500/70" />
                <span className="h-3 w-3 rounded-full bg-amber-500/70" />
                <span className="h-3 w-3 rounded-full bg-emerald-500/70" />
                <span className="ml-3 text-xs font-medium text-zinc-400">
                  WisePoker Desktop Client v1.0
                </span>
              </div>
              <span className="rounded-md bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-400">
                WebSocket Live
              </span>
            </div>

            <div className="mt-8 flex flex-col items-center justify-center rounded-full border-4 border-amber-900/50 bg-gradient-to-b from-emerald-900/70 to-emerald-950/90 py-14 shadow-inner">
              <div className="text-xs font-semibold uppercase tracking-widest text-emerald-300/80">
                Pote Total: 2.450 PLAY
              </div>
              <div className="mt-4 flex gap-2.5">
                {[
                  { rank: 'A', suit: '♠', red: false },
                  { rank: 'K', suit: '♥', red: true },
                  { rank: 'Q', suit: '♠', red: false },
                  { rank: 'J', suit: '♦', red: true },
                  { rank: '10', suit: '♠', red: false },
                ].map((c, idx) => (
                  <div
                    key={idx}
                    className="flex h-16 w-12 flex-col items-center justify-center rounded-lg border border-zinc-300 bg-white shadow-md sm:h-20 sm:w-14"
                  >
                    <span
                      className={`text-sm font-bold sm:text-base ${
                        c.red ? 'text-red-600' : 'text-zinc-900'
                      }`}
                    >
                      {c.rank}
                    </span>
                    <span
                      className={`text-base sm:text-lg ${
                        c.red ? 'text-red-600' : 'text-zinc-900'
                      }`}
                    >
                      {c.suit}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-5 text-xs text-emerald-200/70">
                Royal Flush — Mesas Cash & Multi-Mesas no App Desktop
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="border-t border-zinc-800/80 bg-zinc-950/50 py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid gap-6 md:grid-cols-3">
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6">
              <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400">
                <Zap className="h-5 w-5" />
              </div>
              <h3 className="text-lg font-bold text-white">Tempo Real com Baixa Latência</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                Conexão WebSocket persistente com locks distribuídos em Redis para garantir ações
                instantâneas e sem conflitos de turno.
              </p>
            </div>

            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6">
              <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/10 text-amber-400">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <h3 className="text-lg font-bold text-white">Ledger de Partida Dobrada</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                Cada buy-in, cash-out e liquidação de mão é auditada com invariante de soma zero e
                reconciliação automática em segundo plano.
              </p>
            </div>

            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6">
              <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-sky-500/10 text-sky-400">
                <Trophy className="h-5 w-5" />
              </div>
              <h3 className="text-lg font-bold text-white">Cliente Desktop Estilo PokerStars</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                Lobby completo com filtros de mesas, histórico de mãos e suporte a múltiplas mesas
                simultâneas no seu PC.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
