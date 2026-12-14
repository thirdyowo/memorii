import { useEffect, useMemo, useState } from 'react'
import { Check, Copy, QrCode, Share2 } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/Button'
import { Sheet } from '@/components/ui/Sheet'
import { formatDateTime } from '@/lib/dates'
import { createDeckShare, listDeckShareLinks, revokeDeckShare, type DeckShareLink } from '@/lib/supabase/sharing'
import { useAuth } from '@/providers/AuthProvider'
import { useToast } from '@/providers/ToastProvider'
import type { Deck } from '@/types'

export function ShareDeckSheet({ deck, open, onClose }: { deck: Deck | null; open: boolean; onClose: () => void }) {
  const auth = useAuth()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const [links, setLinks] = useState<DeckShareLink[]>([])
  const [activeUrl, setActiveUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const shareUrl = useMemo(() => activeUrl, [activeUrl])

  async function refresh() {
    if (!deck || !auth.user) return
    const result = await listDeckShareLinks(deck.id)
    setLinks(result)
  }

  useEffect(() => {
    if (!open || !deck || !auth.user) return
    let cancelled = false
    setError('')
    void listDeckShareLinks(deck.id)
      .then((result) => { if (!cancelled) setLinks(result) })
      .catch((cause) => { if (!cancelled) setError(cause instanceof Error ? cause.message : 'Could not load share links') })
    return () => { cancelled = true }
  }, [open, deck?.id, auth.user?.id])

  const selectedDeck = deck
  if (!selectedDeck) return null

  async function createLink() {
    setBusy(true)
    setError('')
    try {
      const created = await createDeckShare(selectedDeck!.id)
      const url = `${window.location.origin}${window.location.pathname}#/share/${encodeURIComponent(created.token)}`
      setActiveUrl(url)
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create a share link')
    } finally {
      setBusy(false)
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl)
      showToast('Share link copied')
    } catch {
      showToast('Clipboard access is unavailable in this browser', 'error')
    }
  }

  async function shareLink() {
    if (!navigator.share) return copyLink()
    try {
      await navigator.share({ title: selectedDeck!.title, text: `Study “${selectedDeck!.title}” with me`, url: shareUrl })
    } catch (cause) {
      if ((cause as Error)?.name !== 'AbortError') showToast('Could not open the share sheet', 'error')
    }
  }

  async function revoke(link: DeckShareLink) {
    setBusy(true)
    setError('')
    try {
      await revokeDeckShare(link.id)
      if (activeUrl) setActiveUrl('')
      await refresh()
      showToast('Share link revoked')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not revoke this link')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Share deck" description="Share a read-only preview. Importing creates a separate copy." wide>
      {!auth.configured ? (
        <p className="rounded-control bg-app p-4 text-sm text-muted">Cloud sharing needs a configured Supabase project. You can still export a .memorii deck file from the deck menu.</p>
      ) : !auth.user ? (
        <div className="space-y-3 rounded-control bg-app p-4">
          <p className="text-sm text-muted">Sign in to create and revoke link shares. Recipients can preview and import without an account.</p>
          <Button onClick={() => { onClose(); navigate('/settings') }}>Open account settings</Button>
        </div>
      ) : (
        <div className="space-y-5">
          <Button disabled={busy} onClick={() => void createLink()} icon={<Share2 size={17} />}>
            {busy ? 'Working…' : 'Create share link'}
          </Button>
          {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}

          {shareUrl ? (
            <div className="grid gap-4 rounded-card border border-line bg-app p-4 sm:grid-cols-[1fr_auto] sm:items-center">
              <div className="min-w-0 space-y-3">
                <label className="block text-xs font-semibold uppercase tracking-wide text-muted" htmlFor="share-url">Share URL</label>
                <input id="share-url" readOnly value={shareUrl} className="w-full rounded-control border border-line bg-surface px-3 py-2 text-xs text-ink" />
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" icon={<Copy size={15} />} onClick={() => void copyLink()}>Copy</Button>
                  <Button size="sm" variant="secondary" icon={<Share2 size={15} />} onClick={() => void shareLink()}>Share</Button>
                </div>
              </div>
              <div className="mx-auto rounded-control bg-white p-2" aria-label="QR code for the share link">
                <QRCodeSVG value={shareUrl} size={132} level="M" includeMargin />
              </div>
            </div>
          ) : null}

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-ink">Links for this deck</h3>
            {links.length ? links.map((link) => (
              <div key={link.id} className="flex items-center gap-3 rounded-control border border-line p-3">
                <span className="min-w-0 flex-1 text-xs text-muted">
                  {link.revoked_at ? `Revoked ${formatDateTime(new Date(link.revoked_at).getTime())}` : `Active · created ${formatDateTime(new Date(link.created_at).getTime())}`}
                </span>
                {link.revoked_at ? <span className="text-xs text-muted">Revoked</span> : (
                  <Button size="sm" variant="danger" disabled={busy} icon={<Check size={14} />} onClick={() => void revoke(link)}>Revoke</Button>
                )}
              </div>
            )) : <p className="text-xs text-muted">No cloud share links yet.</p>}
          </section>
          <p className="flex items-center gap-2 text-xs text-muted"><QrCode size={14} /> Revoking a link blocks future previews; copies already imported are unaffected.</p>
        </div>
      )}
    </Sheet>
  )
}
