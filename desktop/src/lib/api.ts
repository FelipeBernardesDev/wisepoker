const isFileProtocol = typeof window !== 'undefined' && window.location.protocol === 'file:'
const API_ORIGIN =
  import.meta.env.VITE_API_URL || (isFileProtocol ? 'http://localhost:3000' : '')
const API_BASE = `${API_ORIGIN}/api/v1`

export function getTableWsUrl(tableId: string): string {
  if (API_ORIGIN) {
    const wsOrigin = API_ORIGIN.replace(/^http/, 'ws')
    return `${wsOrigin}/api/v1/tables/${tableId}/ws`
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${proto}//${window.location.host}/api/v1/tables/${tableId}/ws`
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  })

  if (res.status === 401 && !path.startsWith('/auth/')) {
    const refreshRes = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    })
    if (refreshRes.ok) {
      const retry = await fetch(`${API_BASE}${path}`, {
        ...options,
        credentials: 'include',
        headers: {
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
          ...options.headers,
        },
      })
      if (!retry.ok) {
        const err = await retry.json().catch(() => ({ message: 'Request failed' }))
        throw new Error(err.message || `HTTP ${retry.status}`)
      }
      return retry.status === 204 ? (undefined as T) : retry.json()
    }
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: 'Request failed' }))
    throw new Error(err.message || `HTTP ${res.status}`)
  }

  return res.status === 204 ? (undefined as T) : res.json()
}

export interface UserProfile {
  id: string
  userName: string
  email: string
  avatarUrl: string | null
  role: 'ADMIN' | 'PLAYER' | 'SYSTEM'
  status: string
}

export interface WalletAccount {
  id: string
  type: 'MAIN' | 'IN_PLAY' | 'HOUSE'
  currency: 'PLAY' | 'USD'
  balance: number
}

export interface TableConfig {
  smallBlind: number
  bigBlind: number
  minBuyIn: number
  maxBuyIn: number
  maxPlayers: number
  actionTimeoutSeconds?: number
}

export interface PokerTable {
  id: string
  name: string
  status: 'WAITING' | 'ACTIVE' | 'CLOSED'
  currency: 'PLAY' | 'USD'
  config: TableConfig
  createdAt: string
  updatedAt: string
}

export interface HandHistoryItem {
  id: string
  handId: string
  handNumber: number
  currency: 'PLAY' | 'USD'
  rakeAmount: number
  board: any[] | null
  pots: any[] | null
  winners: Array<{ seat: number; amount: number; hand?: string | null; handRank?: string | null }>
  players: any[]
  createdAt: string
}

export const desktopApi = {
  auth: {
    login: (data: { identifier: string; password: string }) =>
      request<{ user: UserProfile }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    logout: () => request<void>('/auth/logout', { method: 'POST' }),
    me: () => request<{ user: UserProfile }>('/users/me'),
  },
  wallet: {
    get: () => request<{ wallet: { accounts: WalletAccount[] } }>('/wallet'),
    claim: () =>
      request<{ amount: string; balance: string; nextClaimAt: string }>('/wallet/claim', {
        method: 'POST',
      }),
  },
  tables: {
    list: () => request<{ tables: PokerTable[] }>('/tables?limit=50'),
    get: (id: string) => request<{ table: PokerTable }>(`/tables/${id}`),
    create: (data: {
      name: string
      currency: 'PLAY' | 'USD'
      config: {
        smallBlind: number
        bigBlind: number
        minBuyIn: number
        maxBuyIn: number
        maxPlayers: number
        actionTimeoutSeconds: number
      }
    }) =>
      request<{ table: PokerTable }>('/tables', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    state: (id: string) => request<{ table: PokerTable; state: any }>(`/tables/${id}/state`),
    buyIn: (id: string, data: { amount: number; seat?: number }) =>
      request<{
        buyIn: {
          transactionId: string
          tableId: string
          seat: number
          amount: number
          mainBalance: number
          inPlayBalance: number
        }
      }>(`/tables/${id}/buy-in`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    leave: (id: string) =>
      request<{
        cashOut: {
          transactionId: string
          tableId: string
          amount: number
          mainBalance: number
          inPlayBalance: number
        }
      }>(`/tables/${id}/leave`, {
        method: 'POST',
      }),
    hands: (id: string, page = 1, limit = 15) =>
      request<{ hands: HandHistoryItem[] }>(`/tables/${id}/hands?page=${page}&limit=${limit}`),
  },
}
