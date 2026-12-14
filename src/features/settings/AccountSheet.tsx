import { useEffect, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/Field'
import { Sheet } from '@/components/ui/Sheet'
import { conflictsForUser, resolveSyncConflict } from '@/lib/supabase/syncEngine'
import { formatDateTime } from '@/lib/dates'
import { useAuth } from '@/providers/AuthProvider'
import { useSyncStatus } from '@/providers/SyncProvider'
import { useToast } from '@/providers/ToastProvider'
import type { SyncConflict } from '@/types'

export function AccountSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const auth = useAuth()
  const sync = useSyncStatus()
  const { showToast } = useToast()
  const [conflicts, setConflicts] = useState<SyncConflict[]>([])
  const [mode, setMode] = useState<'sign-in' | 'sign-up' | 'reset'>('sign-in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (!open) return
    setError('')
    setNotice('')
    setDisplayName(auth.displayName)
    setEmail(auth.user?.email ?? '')
  }, [open, auth.displayName, auth.user?.email])

  useEffect(() => {
    if (!open || !auth.user) {
      setConflicts([])
      return
    }
    let cancelled = false
    void conflictsForUser(auth.user.id).then((items) => {
      if (!cancelled) setConflicts(items)
    })
    return () => { cancelled = true }
  }, [open, auth.user?.id, sync.conflictCount])

  async function chooseConflict(conflict: SyncConflict, choice: 'local' | 'remote') {
    setBusy(true)
    setError('')
    try {
      await resolveSyncConflict(conflict, choice)
      setConflicts((previous) => previous.filter((item) => item.id !== conflict.id))
      await sync.syncNow()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not resolve this conflict')
    } finally {
      setBusy(false)
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (mode === 'sign-in') {
        await auth.signIn(email, password)
        showToast('Signed in')
      } else if (mode === 'sign-up') {
        if (password.length < 8) throw new Error('Use a password with at least 8 characters')
        const result = await auth.signUp(email, password, displayName)
        setNotice(result.confirmationRequired
          ? 'Check your email to confirm the account. Your local data will be migrated after your first sign-in.'
          : 'Account created. Your existing local data is being verified for migration.')
      } else {
        await auth.sendPasswordReset(email)
        setNotice('If that address has an account, password reset instructions have been sent.')
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not complete the request')
    } finally {
      setBusy(false)
    }
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (displayName.trim() !== auth.displayName) await auth.updateDisplayName(displayName)
      if (email.trim() !== auth.user?.email) await auth.updateEmail(email)
      showToast('Account details saved')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update account details')
    } finally {
      setBusy(false)
    }
  }

  async function runAccountAction(action: () => Promise<void>, success: string) {
    setBusy(true)
    setError('')
    try {
      await action()
      showToast(success)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not complete the request')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Account & sync" description="Your data stays available locally, even when you’re offline." wide>
      {!auth.configured ? (
        <div className="space-y-3 rounded-card border border-line bg-app p-4">
          <p className="text-sm font-semibold text-ink">Cloud accounts aren’t configured in this build.</p>
          <p className="text-sm leading-relaxed text-muted">
            Local decks and study remain available. Add the Supabase project URL and public client key to the deployment environment after applying the SQL migration to enable accounts.
          </p>
        </div>
      ) : auth.user ? (
        <div className="space-y-5">
          <form onSubmit={(event) => void saveProfile(event)} className="space-y-4">
            <Field label="Display name">
              <Input value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={60} autoComplete="name" />
            </Field>
            <Field label="Email address" hint="Supabase may ask you to confirm an email change.">
              <Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required />
            </Field>
            <Button type="submit" disabled={busy}>Save account details</Button>
          </form>

          <section className="space-y-2 rounded-card border border-line bg-app p-4">
            <p className="text-sm font-semibold text-ink">Local data migration</p>
            {auth.migrationStatus === 'running' ? <p className="text-sm text-muted">Uploading and verifying your local library. Your device copy is kept.</p> : null}
            {auth.migrationStatus === 'complete' ? <p className="text-sm text-muted">Migration verified. Your original local data remains on this device.</p> : null}
            {auth.migrationStatus === 'error' ? (
              <>
                <p className="text-sm text-danger">{auth.migrationError}</p>
                <Button variant="secondary" size="sm" disabled={busy} onClick={() => void runAccountAction(auth.retryGuestMigration, 'Local data migration verified')}>
                  Retry migration
                </Button>
              </>
            ) : null}
            <div className="mt-3 space-y-2 border-t border-line pt-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-ink">
                    {sync.status === 'syncing' ? 'Syncing…' : sync.status === 'synced' ? 'Synced' : sync.status === 'offline' ? 'Offline' : sync.status === 'error' ? 'Needs attention' : sync.pendingCount ? 'Changes waiting to sync' : 'Ready to sync'}
                  </p>
                  <p className="text-xs text-muted">
                    {sync.lastSyncedAt ? `Last synced ${formatDateTime(sync.lastSyncedAt)}` : 'Your local changes are saved on this device.'}
                    {sync.pendingCount ? ` · ${sync.pendingCount} pending` : ''}
                  </p>
                </div>
                <Button size="sm" variant="secondary" disabled={sync.status === 'syncing' || sync.status === 'offline'} onClick={() => void sync.syncNow()}>
                  Sync now
                </Button>
              </div>
              {sync.error ? <p className="text-xs text-danger">{sync.error}</p> : null}
              {conflicts.length ? (
                <div className="space-y-2 pt-2">
                  <p className="text-sm font-semibold text-ink">Resolve changes from another device</p>
                  {conflicts.map((conflict) => (
                    <div key={conflict.id} className="rounded-control border border-line bg-surface p-3">
                      <p className="text-xs text-muted">{conflict.entityType.replace('_', ' ')} · {conflict.entityId}</p>
                      <p className="mt-1 text-sm text-ink">Choose which version to keep. Your local copy remains available either way.</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Button size="sm" variant="secondary" disabled={busy} onClick={() => void chooseConflict(conflict, 'remote')}>Use other device</Button>
                        <Button size="sm" disabled={busy} onClick={() => void chooseConflict(conflict, 'local')}>Keep this device</Button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </section>

          <form
            onSubmit={(event) => {
              event.preventDefault()
              if (newPassword.length < 8) {
                setError('Use a password with at least 8 characters')
                return
              }
              void runAccountAction(auth.updatePassword.bind(null, newPassword), 'Password updated')
              setNewPassword('')
            }}
            className="flex flex-wrap items-end gap-2"
          >
            <Field label="New password" className="min-w-[220px] flex-1">
              <Input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} minLength={8} autoComplete="new-password" />
            </Field>
            <Button type="submit" variant="secondary" disabled={busy || !newPassword}>Update password</Button>
          </form>

          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={busy} onClick={() => void runAccountAction(() => auth.sendPasswordReset(auth.user!.email ?? ''), 'Password reset email requested')}>
              Send reset email
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => void runAccountAction(auth.signOut, 'Signed out on this device')}>
              Sign out
            </Button>
            {confirmDelete ? (
              <div className="w-full space-y-3 rounded-card border border-danger/30 bg-danger/5 p-4">
                <p className="text-sm leading-relaxed text-ink">Permanently delete your cloud account and cloud data? The local copy on this device will remain.</p>
                <div className="flex gap-2">
                  <Button variant="danger" disabled={busy} onClick={() => void runAccountAction(auth.deleteAccount, 'Cloud account deleted')}>Delete cloud account</Button>
                  <Button variant="secondary" onClick={() => setConfirmDelete(false)}>Cancel</Button>
                </div>
              </div>
            ) : (
              <Button variant="danger" disabled={busy} onClick={() => setConfirmDelete(true)}>Delete account</Button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex gap-2">
            <Button variant={mode === 'sign-in' ? 'primary' : 'secondary'} size="sm" onClick={() => { setMode('sign-in'); setError(''); setNotice('') }}>Sign in</Button>
            <Button variant={mode === 'sign-up' ? 'primary' : 'secondary'} size="sm" onClick={() => { setMode('sign-up'); setError(''); setNotice('') }}>Create account</Button>
            <Button variant={mode === 'reset' ? 'primary' : 'secondary'} size="sm" onClick={() => { setMode('reset'); setError(''); setNotice('') }}>Reset password</Button>
          </div>
          <form onSubmit={(event) => void submit(event)} className="space-y-4">
            {mode === 'sign-up' ? (
              <Field label="Display name">
                <Input value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={60} autoComplete="name" required />
              </Field>
            ) : null}
            <Field label="Email address">
              <Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required />
            </Field>
            {mode !== 'reset' ? (
              <Field label="Password" hint={mode === 'sign-up' ? 'At least 8 characters.' : undefined}>
                <Input type="password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'} required />
              </Field>
            ) : null}
            <Button type="submit" disabled={busy}>
              {busy ? 'Please wait…' : mode === 'sign-in' ? 'Sign in' : mode === 'sign-up' ? 'Create account' : 'Send reset link'}
            </Button>
          </form>
        </div>
      )}
      {error ? <p role="alert" className="mt-4 text-sm text-danger">{error}</p> : null}
      {!auth.user && auth.migrationError ? <p role="alert" className="mt-4 text-sm text-danger">{auth.migrationError}</p> : null}
      {notice ? <p role="status" className="mt-4 text-sm text-muted">{notice}</p> : null}
    </Sheet>
  )
}
