import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { migrateGuestData } from '@/lib/supabase/guestMigration'
import { setActiveSyncUser } from '@/lib/supabase/outbox'
import { getSupabaseClient, requireSupabaseClient, supabaseConfigured } from '@/lib/supabase/client'

export type MigrationStatus = 'idle' | 'running' | 'complete' | 'error'

const DEVICE_ACCOUNT_KEY = 'memorii-device-account'

interface AuthContextValue {
  configured: boolean
  session: Session | null
  user: User | null
  displayName: string
  migrationStatus: MigrationStatus
  migrationError: string | null
  signUp: (email: string, password: string, displayName: string) => Promise<{ confirmationRequired: boolean }>
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  sendPasswordReset: (email: string) => Promise<void>
  updatePassword: (password: string) => Promise<void>
  updateEmail: (email: string) => Promise<void>
  updateDisplayName: (displayName: string) => Promise<void>
  deleteAccount: () => Promise<void>
  retryGuestMigration: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

function accountMatchesThisDevice(userId: string): boolean {
  try {
    const boundAccount = localStorage.getItem(DEVICE_ACCOUNT_KEY)
    return !boundAccount || boundAccount === userId
  } catch {
    return true
  }
}

function bindDeviceToAccount(userId: string): void {
  try { localStorage.setItem(DEVICE_ACCOUNT_KEY, userId) } catch { /* local-only access remains available */ }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [displayName, setDisplayName] = useState('')
  const [migrationStatus, setMigrationStatus] = useState<MigrationStatus>('idle')
  const [migrationError, setMigrationError] = useState<string | null>(null)
  const migratedUserRef = useRef<string | null>(null)

  const runMigration = useCallback(async (userId: string) => {
    if (migratedUserRef.current === userId) return
    const client = await getSupabaseClient()
    if (!client) return
    migratedUserRef.current = userId
    setMigrationStatus('running')
    setMigrationError(null)
    try {
      await migrateGuestData(client, userId)
      bindDeviceToAccount(userId)
      setMigrationStatus('complete')
    } catch (error) {
      migratedUserRef.current = null
      setMigrationStatus('error')
      setMigrationError(error instanceof Error ? error.message : 'Could not verify local data migration')
    }
  }, [])

  useEffect(() => {
    let alive = true
    let unsubscribe: (() => void) | null = null
    void getSupabaseClient().then(async (client) => {
      if (!client || !alive) return
      const { data: subscription } = client.auth.onAuthStateChange((_event, nextSession) => {
        if (!alive) return
        if (nextSession?.user.id && !accountMatchesThisDevice(nextSession.user.id)) {
          setSession(null)
          setActiveSyncUser(null)
          setMigrationStatus('error')
          setMigrationError('This browser contains local data bound to a different account. Export a backup and clear this site’s data before using another account here.')
          queueMicrotask(() => { void client.auth.signOut({ scope: 'local' }) })
          return
        }
        setSession(nextSession)
        setActiveSyncUser(nextSession?.user.id ?? null)
        if (nextSession?.user.id) {
          setDisplayName(String(nextSession.user.user_metadata?.display_name ?? ''))
          queueMicrotask(() => { void runMigration(nextSession.user.id) })
        } else {
          setDisplayName('')
          migratedUserRef.current = null
          setMigrationStatus('idle')
        }
      })
      unsubscribe = () => subscription.subscription.unsubscribe()
      const { data, error } = await client.auth.getSession()
      if (!alive) return
      if (error) {
        setMigrationError(error.message)
        return
      }
      if (data.session?.user.id && !accountMatchesThisDevice(data.session.user.id)) {
        setSession(null)
        setActiveSyncUser(null)
        setMigrationStatus('error')
        setMigrationError('This browser contains local data bound to a different account. Export a backup and clear this site’s data before using another account here.')
        void client.auth.signOut({ scope: 'local' })
        return
      }
      setSession(data.session)
      setActiveSyncUser(data.session?.user.id ?? null)
      if (data.session?.user.id) {
        setDisplayName(String(data.session.user.user_metadata?.display_name ?? ''))
        void runMigration(data.session.user.id)
      }
    }).catch((error: unknown) => {
      if (alive) setMigrationError(error instanceof Error ? error.message : 'Could not initialize cloud accounts')
    })
    return () => {
      alive = false
      unsubscribe?.()
    }
  }, [runMigration])

  const signUp = useCallback(async (email: string, password: string, name: string) => {
    const client = await requireSupabaseClient()
    const { data, error } = await client.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { display_name: name.trim() }, emailRedirectTo: window.location.origin },
    })
    if (error) throw error
    if (data.user && data.session) await runMigration(data.user.id)
    return { confirmationRequired: Boolean(data.user && !data.session) }
  }, [runMigration])

  const signIn = useCallback(async (email: string, password: string) => {
    const client = await requireSupabaseClient()
    const { error } = await client.auth.signInWithPassword({ email: email.trim(), password })
    if (error) throw error
  }, [])

  const signOut = useCallback(async () => {
    const client = await getSupabaseClient()
    if (!client) return
    const { error } = await client.auth.signOut({ scope: 'local' })
    if (error) throw error
  }, [])

  const sendPasswordReset = useCallback(async (email: string) => {
    const client = await requireSupabaseClient()
    const { error } = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin })
    if (error) throw error
  }, [])

  const updatePassword = useCallback(async (password: string) => {
    const client = await requireSupabaseClient()
    const { error } = await client.auth.updateUser({ password })
    if (error) throw error
  }, [])

  const updateEmail = useCallback(async (email: string) => {
    const client = await requireSupabaseClient()
    const { error } = await client.auth.updateUser({ email: email.trim() })
    if (error) throw error
  }, [])

  const updateDisplayName = useCallback(async (name: string) => {
    const client = await requireSupabaseClient()
    if (!session?.user) throw new Error('Sign in to update your profile')
    const value = name.trim()
    const { error: authError } = await client.auth.updateUser({ data: { display_name: value } })
    if (authError) throw authError
    const { error: profileError } = await client.from('profiles').upsert({ id: session.user.id, display_name: value })
    if (profileError) throw profileError
    setDisplayName(value)
  }, [session?.user])

  const deleteAccount = useCallback(async () => {
    const client = await requireSupabaseClient()
    if (!session?.user) throw new Error('Sign in to delete your account')
    const { error } = await client.rpc('delete_my_account')
    if (error) throw error
    await client.auth.signOut({ scope: 'local' })
  }, [session?.user])

  const retryGuestMigration = useCallback(async () => {
    if (!session?.user.id) throw new Error('Sign in to migrate local data')
    migratedUserRef.current = null
    await runMigration(session.user.id)
  }, [runMigration, session?.user.id])

  const value = useMemo<AuthContextValue>(() => ({
    configured: supabaseConfigured,
    session,
    user: session?.user ?? null,
    displayName,
    migrationStatus,
    migrationError,
    signUp,
    signIn,
    signOut,
    sendPasswordReset,
    updatePassword,
    updateEmail,
    updateDisplayName,
    deleteAccount,
    retryGuestMigration,
  }), [session, displayName, migrationStatus, migrationError, signUp, signIn, signOut, sendPasswordReset, updatePassword, updateEmail, updateDisplayName, deleteAccount, retryGuestMigration])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
