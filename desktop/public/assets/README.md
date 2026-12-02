# Assets do WisePoker Desktop

Coloque suas imagens e áudios nas pastas abaixo seguindo exatamente os nomes listados.
Enquanto um arquivo não for colocado, o aplicativo usa automaticamente um fallback visual em CSS/ícones (e ignora áudios ausentes sem quebrar).

---

## 1. Cartas (`desktop/public/assets/cards/`)
Formato recomendado: **`.png`** (fundo transparente ou borda arredondada) — proporção `5:7` (ex: `200x280px`).

- **Verso da carta:** `back.png`
- **52 cartas:** `<RANK><NAIPE>.png`
  - **Ranks:** `2`, `3`, `4`, `5`, `6`, `7`, `8`, `9`, `T` (10), `J`, `Q`, `K`, `A`
  - **Naipes:** `S` (Espadas ♠), `H` (Copas ♥), `D` (Ouros ♦), `C` (Paus ♣)
  - **Exemplos:** `AS.png` (Ás de Espadas), `KH.png` (Rei de Copas), `TD.png` (10 de Ouros), `2C.png` (2 de Paus).

---

## 2. Mesa e Fichas (`desktop/public/assets/table/`)
- `table-felt.png` — Textura completa da mesa oval (ex: `1600x900px`, PNG/WebP).
- `dealer-button.png` — Botão de Dealer (`D`) (ex: `64x64px`, PNG transparente).
- `chip.png` — Ficha padrão exibida ao lado do pote e das apostas (ex: `64x64px`, PNG transparente).

---

## 3. Avatares (`desktop/public/assets/avatars/`)
- `default-avatar.png` — Avatar padrão para jogadores sem foto de perfil (ex: `128x128px`, PNG).

---

## 4. Áudios / Efeitos Sonoros (`desktop/public/assets/sounds/`)
Formato recomendado: **`.mp3`** curtos (0.2s a 1.5s, normalizados).

- `deal.mp3` — Distribuir cartas no início da mão
- `check.mp3` — Jogador dá Check (toque na mesa)
- `call.mp3` — Jogador dá Call (fichas)
- `bet.mp3` — Jogador faz Bet (fichas)
- `raise.mp3` — Jogador faz Raise (fichas)
- `fold.mp3` — Jogador dá Fold (carta descartada)
- `all-in.mp3` — Jogador vai All-In
- `win.mp3` — Vitória / pote recolhido
- `your-turn.mp3` — Alerta suave quando chega a sua vez de agir
