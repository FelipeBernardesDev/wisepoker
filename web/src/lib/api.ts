export interface ApiError {
  message: string
  statusCode?: number
}

const API_BASE = '/api/v1'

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
  createdAt: string
}

export interface WalletAccount {
  id: string
  type: 'MAIN' | 'IN_PLAY' | 'HOUSE'
  currency: 'PLAY' | 'USD'
  balance: number
  createdAt: string
}

export interface LedgerEntry {
  id: string
  amount: number
  type: string
  referenceId: string | null
  account: {
    id: string
    type: 'MAIN' | 'IN_PLAY' | 'HOUSE'
    currency: 'PLAY' | 'USD'
  }
  createdAt: string
}

export const api = {
  auth: {
    register: (data: {
      userName: string
      email: string
      password: string
      confirmPassword: string
    }) =>
      request<{ user: UserProfile }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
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
    ledger: (page = 1, limit = 10) =>
      request<{
        ledger: {
          entries: LedgerEntry[]
          pagination: { page: number; limit: number; total: number; totalPages: number }
        }
      }>(`/wallet/ledger?page=${page}&limit=${limit}`),
  },
}
