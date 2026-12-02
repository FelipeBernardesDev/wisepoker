export type SoundEffect =
  | 'deal'
  | 'check'
  | 'call'
  | 'bet'
  | 'raise'
  | 'fold'
  | 'all-in'
  | 'win'
  | 'your-turn'

const STORAGE_KEY = 'wisepoker:muted'

class SoundManager {
  private muted: boolean = false
  private cache = new Map<SoundEffect, HTMLAudioElement>()

  constructor() {
    if (typeof window !== 'undefined') {
      this.muted = localStorage.getItem(STORAGE_KEY) === 'true'
    }
  }

  public isMuted(): boolean {
    return this.muted
  }

  public toggleMute(): boolean {
    this.muted = !this.muted
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, String(this.muted))
    }
    return this.muted
  }

  public play(effect: SoundEffect): void {
    if (this.muted || typeof window === 'undefined') return

    try {
      let audio = this.cache.get(effect)
      if (!audio) {
        audio = new Audio(`./assets/sounds/${effect}.mp3`)
        audio.volume = 0.65
        this.cache.set(effect, audio)
      }

      // Clone or rewind so rapid consecutive sounds don't cut each other off
      const instance = audio.cloneNode(true) as HTMLAudioElement
      instance.volume = audio.volume
      instance.play().catch(() => {
        // Ignore if audio file hasn't been added yet or browser blocks autoplay
      })
    } catch {
      // Ignore audio errors
    }
  }
}

export const soundManager = new SoundManager()
