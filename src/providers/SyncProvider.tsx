import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { db } from '@/db/database'
import { conflictsForUser, queuedCount, syncAccount } from '@/lib/supabase/syncEngine'
import { getSupabaseClient } from '@/lib/supabase/client'
import { useAuth } from './AuthProvider'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'

export type SyncStatus = 'idle' | 'offline' | 'pending' | 'syncing' | 'synced' | 'error'

interface SyncContextValue {
  status: SyncStatus
  pendingCount: number
  conflictCount: number
  lastSyncedAt: number | null
  error: string | null
  syncNow: () => Promise<void>
}

const SyncContext = createContext<SyncContextValue | null>(null)

export function SyncProvider({ children }: { children: ReactNode }) {
  const { user, configured, migrationStatus } = useAuth()
  const online = useOnlineStatus()
  const [status, setStatus] = useState<SyncStatus>('idle')
  const [pendingCount, setPendingCount] = useState(0)
  const [conflictCount, setConflictCount] = useState(0)
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const syncNow = useCallback(async () => {
    if (!user || migrationStatus !== 'complete') return
    const client = await getSupabaseClient()
    if (!client) return
    if (!online) {
      setStatus('offline')
      return
    }
    setStatus('syncing')
    setError(null)
    try {
      await syncAccount(client, user.id, true)
      const [pending, conflicts, meta] = await Promise.all([
        queuedCount(user.id),
        conflictsForUser(user.id),
        db.syncMetadata.get(user.id),
      ])
      setPendingCount(pending)
      setConflictCount(conflicts.length)
      setLastSyncedAt(meta?.lastSyncedAt ?? null)
      setStatus(pending ? 'pending' : conflicts.length ? 'error' : 'synced')
      if (conflicts.length) setError(`${conflicts.length} change${conflicts.length === 1 ? '' : 's'} need conflict resolution`)
    } catch (cause) {
      const [pending, conflicts] = await Promise.all([queuedCount(user.id), conflictsForUser(user.id)])
      setPendingCount(pending)
      setConflictCount(conflicts.length)
      setStatus('error')
      setError(cause instanceof Error ? cause.message : 'Sync will retry when you’re online')
    }
  }, [user, migrationStatus, online])

  useEffect(() => {
    if (!configured || !user) {
      setStatus('idle')
      setPendingCount(0)
      setConflictCount(0)
      setLastSyncedAt(null)
      return
    }
    if (migrationStatus !== 'complete') return

    let cancelled = false
    let removeChannel: (() => void) | null = null
    const refresh = () => { void syncNow() }
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    window.addEventListener('online', refresh)
    window.addEventListener('memorii:sync-needed', refresh)
    document.addEventListener('visibilitychange', onVisible)
    void getSupabaseClient().then((client) => {
      if (!client || cancelled) return
      const channel = client.channel(`memorii-sync-${user.id}`)
        .on('postgres_changes', {
          event: 'INSERT',
          schema: 'public',
          table: 'sync_events',
          filter: `owner_id=eq.${user.id}`,
        }, refresh)
        .subscribe()
      removeChannel = () => { void client.removeChannel(channel) }
    })
    refresh()
    return () => {
      cancelled = true
      window.removeEventListener('online', refresh)
      window.removeEventListener('memorii:sync-needed', refresh)
      document.removeEventListener('visibilitychange', onVisible)
      removeChannel?.()
    }
  }, [configured, user?.id, migrationStatus, syncNow])

  useEffect(() => {
    if (user && !online) setStatus('offline')
  }, [online, user])

  const value = useMemo(() => ({ status, pendingCount, conflictCount, lastSyncedAt, error, syncNow }), [status, pendingCount, conflictCount, lastSyncedAt, error, syncNow])
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>
}

export function useSyncStatus(): SyncContextValue {
  const context = useContext(SyncContext)
  if (!context) throw new Error('useSyncStatus must be used inside SyncProvider')
  return context
}
