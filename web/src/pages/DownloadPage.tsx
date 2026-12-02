import { Download, Monitor, Shield, Terminal } from 'lucide-react'

export function DownloadPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6">
      <div className="text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-400">
          <Monitor className="h-7 w-7" />
        </div>
        <h1 className="text-3xl font-extrabold text-white sm:text-4xl">
          Baixar WisePoker Desktop
        </h1>
        <p className="mt-3 text-base text-zinc-400">
          Aplicativo nativo para PC estilo PokerStars, com lobby em tempo real, múltiplas mesas e
          histórico de mãos.
        </p>
      </div>

      <div className="mt-12 grid gap-6 md:grid-cols-3">
        <div className="flex flex-col justify-between rounded-2xl border border-emerald-500/40 bg-zinc-900/70 p-6">
          <div>
            <span className="rounded-md bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300">
              Recomendado
            </span>
            <h2 className="mt-4 text-xl font-bold text-white">Windows (64-bit)</h2>
            <p className="mt-1 text-sm text-zinc-400">Windows 10 / 11 • Instalador .exe</p>
          </div>
          <a
            href="#build-desktop"
            className="mt-6 flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500"
          >
            <Download className="h-4 w-4" />
            WisePoker-Setup.exe
          </a>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6">
          <div>
            <span className="rounded-md bg-zinc-800 px-2.5 py-1 text-xs font-semibold text-zinc-300">
              Apple Silicon & Intel
            </span>
            <h2 className="mt-4 text-xl font-bold text-white">macOS</h2>
            <p className="mt-1 text-sm text-zinc-400">macOS 12+ • Universal .dmg</p>
          </div>
          <a
            href="#build-desktop"
            className="mt-6 flex items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2.5 text-sm font-semibold text-zinc-200 transition hover:bg-zinc-700"
          >
            <Download className="h-4 w-4" />
            WisePoker.dmg
          </a>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6">
          <div>
            <span className="rounded-md bg-zinc-800 px-2.5 py-1 text-xs font-semibold text-zinc-300">
              AppImage
            </span>
            <h2 className="mt-4 text-xl font-bold text-white">Linux</h2>
            <p className="mt-1 text-sm text-zinc-400">Ubuntu / Fedora / Arch • x64</p>
          </div>
          <a
            href="#build-desktop"
            className="mt-6 flex items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2.5 text-sm font-semibold text-zinc-200 transition hover:bg-zinc-700"
          >
            <Download className="h-4 w-4" />
            WisePoker.AppImage
          </a>
        </div>
      </div>

      <div id="build-desktop" className="mt-12 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          <Terminal className="h-4 w-4 text-emerald-400" />
          Executar ou gerar o instalador localmente
        </div>
        <p className="mt-2 text-sm text-zinc-400">
          O aplicativo desktop está na pasta <code className="text-emerald-300">desktop/</code> do
          repositório:
        </p>
        <pre className="mt-4 overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-950 p-4 text-xs text-zinc-300">
{`# Rodar o app Electron em modo desenvolvimento
pnpm --dir desktop dev

# Gerar o instalador (.exe / .dmg / .AppImage)
pnpm --dir desktop dist`}
        </pre>
        <div className="mt-4 flex items-center gap-2 text-xs text-zinc-500">
          <Shield className="h-4 w-4 text-emerald-500" />
          Autenticação integrada com cookies seguros e WebSocket em tempo real.
        </div>
      </div>
    </div>
  )
}
