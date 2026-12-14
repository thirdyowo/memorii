import { useEffect, useState } from 'react'
import { ArrowLeft, Download, Layers } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { Button } from '@/components/ui/Button'
import { EmptyState, PageHeader, Panel } from '@/components/ui/Primitives'
import { DeckGlyph } from '@/components/deck/DeckGlyph'
import { getSharedDeck, importSharedDeck, type SharedDeckPreview } from '@/lib/supabase/sharing'
import { useToast } from '@/providers/ToastProvider'

export function SharedDeckScreen() {
  const { token = '' } = useParams()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const [preview, setPreview] = useState<SharedDeckPreview | null>(null)
  const [loading, setLoading] = useState(true)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    void getSharedDeck(token)
      .then((result) => {
        if (!cancelled) setPreview(result)
      })
      .catch((cause) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'Could not load this shared deck')
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [token])

  async function handleImport() {
    if (!preview) return
    setImporting(true)
    try {
      const result = await importSharedDeck(preview)
      showToast(result.alreadyImported ? 'This deck is already in your library' : 'Deck imported as an independent copy')
      navigate(`/decks/${result.id}/cards`)
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : 'Could not import this deck', 'error')
    } finally {
      setImporting(false)
    }
  }

  if (loading) return <p className="py-16 text-center text-sm text-muted">Loading shared deck…</p>
  if (error || !preview) {
    return (
      <EmptyState
        icon={<Layers size={25} />}
        title="This share link isn’t available"
        description={error || 'The owner may have revoked it, or the link may be incorrect.'}
        action={<Button variant="secondary" icon={<ArrowLeft size={17} />} onClick={() => navigate('/')}>Back to Memorii</Button>}
      />
    )
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <PageHeader title="Shared deck" subtitle="Preview it, then import your own independent copy." />
      <Panel className="space-y-5 p-5 sm:p-7">
        <div className="flex items-center gap-3">
          <DeckGlyph icon={preview.deck.icon} color={preview.deck.color} size="md" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-xl font-semibold text-ink">{preview.deck.title}</h1>
            <p className="mt-1 text-xs text-muted">
              {preview.cards.length} {preview.cards.length === 1 ? 'card' : 'cards'}{preview.creator ? ` · shared by ${preview.creator}` : ''}
            </p>
          </div>
        </div>
        {preview.deck.description ? <p className="text-sm leading-relaxed text-muted">{preview.deck.description}</p> : null}
        <div className="space-y-2">
          {preview.cards.slice(0, 4).map((card, index) => (
            <div key={`${index}:${card.front}`} className="rounded-control border border-line bg-app p-3">
              <p className="whitespace-pre-wrap text-sm font-medium text-ink">{card.front}</p>
              <p className="mt-2 line-clamp-2 whitespace-pre-wrap text-sm text-muted">{card.back}</p>
              {card.tags.length ? <p className="mt-2 text-[11px] text-muted">{card.tags.map((tag) => `#${tag}`).join(' ')}</p> : null}
            </div>
          ))}
          {preview.cards.length > 4 ? <p className="text-xs text-muted">And {preview.cards.length - 4} more cards</p> : null}
        </div>
        <Button fullWidth disabled={importing || preview.cards.length === 0} icon={<Download size={17} />} onClick={() => void handleImport()}>
          {importing ? 'Importing…' : 'Import independent copy'}
        </Button>
        <p className="text-center text-xs text-muted">Editing your copy never changes the creator’s deck.</p>
      </Panel>
    </div>
  )
}
