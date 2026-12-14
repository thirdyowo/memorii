import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Copy, MoreHorizontal, Pencil, Play, Plus, Search, Trash2, Upload } from 'lucide-react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Button, IconButton } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Input } from '@/components/ui/Field'
import { EmptyState, PageHeader, Panel } from '@/components/ui/Primitives'
import { Sheet } from '@/components/ui/Sheet'
import { DeckGlyph } from '@/components/deck/DeckGlyph'
import { useAppData } from '@/hooks/useAppData'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { cardsRepo, decksRepo } from '@/db/repositories'
import { STATE_NAMES } from '@/lib/fsrs/scheduler'
import { formatDate } from '@/lib/dates'
import { useToast } from '@/providers/ToastProvider'
import type { Flashcard } from '@/types'
import { CardEditorSheet } from './CardEditorSheet'

function CardMenuSheet({
  card,
  open,
  onClose,
  onEdit,
}: {
  card: Flashcard | null
  open: boolean
  onClose: () => void
  onEdit: () => void
}) {
  const { decks } = useAppData()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const [moveDeckId, setMoveDeckId] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (card) setMoveDeckId(card.deckId)
  }, [card])

  if (!card) return null

  return (
    <>
      <Sheet open={open} onClose={onClose} title="Card options">
        <div className="space-y-4">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                navigate(`/study/${card.deckId}?card=${encodeURIComponent(card.id)}`)
                onClose()
              }}
              className="flex w-full items-center gap-3 rounded-control px-3 py-3 text-sm font-medium text-ink hover:bg-app"
            >
              <Play size={18} /> Study this card
            </button>
            <button type="button" onClick={() => { onEdit(); onClose() }} className="flex w-full items-center gap-3 rounded-control px-3 py-3 text-sm font-medium text-ink hover:bg-app">
              <Pencil size={18} /> Edit card
            </button>
            <button
              type="button"
              onClick={async () => {
                await cardsRepo.duplicate(card.id)
                showToast('Card duplicated')
                onClose()
              }}
              className="flex w-full items-center gap-3 rounded-control px-3 py-3 text-sm font-medium text-ink hover:bg-app"
            >
              <Copy size={18} /> Duplicate card
            </button>
            <button type="button" onClick={() => setConfirmDelete(true)} className="flex w-full items-center gap-3 rounded-control px-3 py-3 text-sm font-medium text-danger hover:bg-app">
              <Trash2 size={18} /> Delete card
            </button>
          </div>
          <div className="border-t border-line pt-4">
            <label htmlFor="move-deck" className="text-[13px] font-semibold text-muted">Move to deck</label>
            <div className="mt-2 flex gap-2">
              <select
                id="move-deck"
                value={moveDeckId}
                onChange={(event) => setMoveDeckId(event.target.value)}
                className="h-11 min-w-0 flex-1 rounded-control border border-line bg-surface px-3 text-sm text-ink"
              >
                {decks.filter((deck) => !deck.isArchived).map((deck) => (
                  <option key={deck.id} value={deck.id}>{deck.title}</option>
                ))}
              </select>
              <Button
                variant="secondary"
                disabled={moveDeckId === card.deckId || !moveDeckId}
                onClick={async () => {
                  await cardsRepo.update(card.id, { deckId: moveDeckId })
                  showToast('Card moved')
                  onClose()
                }}
              >
                Move
              </Button>
            </div>
          </div>
        </div>
      </Sheet>
      <ConfirmDialog
        open={confirmDelete}
        title="Delete this card?"
        message="Its review history will also be removed. This cannot be undone."
        confirmLabel="Delete card"
        destructive
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          await cardsRepo.remove(card.id)
          showToast('Card deleted')
          onClose()
        }}
      />
    </>
  )
}

export function DeckCardsScreen() {
  const { deckId = '' } = useParams()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { decks, cards, stats } = useAppData()
  const deck = decks.find((item) => item.id === deckId)
  const deckCards = useMemo(() => cards.filter((card) => card.deckId === deckId), [cards, deckId])
  const [search, setSearch] = useState('')
  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<Flashcard | null>(null)
  const [menuCard, setMenuCard] = useState<Flashcard | null>(null)
  const debouncedSearch = useDebouncedValue(search, 180)

  useEffect(() => {
    if (searchParams.get('new') === '1' && deck) {
      setEditing(null)
      setEditorOpen(true)
      setSearchParams({}, { replace: true })
    }
  }, [searchParams, deck, setSearchParams])

  const visible = useMemo(() => {
    const query = debouncedSearch.trim().toLowerCase()
    if (!query) return [...deckCards].sort((a, b) => b.createdAt - a.createdAt)
    return deckCards.filter((card) =>
      card.front.toLowerCase().includes(query) ||
      card.back.toLowerCase().includes(query) ||
      card.tags.some((tag) => tag.includes(query)),
    )
  }, [deckCards, debouncedSearch])

  if (!deck) {
    return (
      <EmptyState
        icon={<Search size={25} />}
        title="Deck not found"
        description="It may have been deleted from this device."
        action={<Button onClick={() => navigate('/decks')}>Back to decks</Button>}
      />
    )
  }

  const due = stats.deckStats[deck.id]?.due ?? 0

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <IconButton label="Back to decks" onClick={() => navigate('/decks')}>
          <ArrowLeft size={20} />
        </IconButton>
        <span className="text-sm text-muted">Decks</span>
      </div>

      <PageHeader
        title={deck.title}
        subtitle={deck.description || `${deckCards.length} ${deckCards.length === 1 ? 'card' : 'cards'} in this deck`}
        action={
          <>
            <Button variant="secondary" icon={<Upload size={17} />} onClick={() => navigate(`/data?deck=${deck.id}`)} className="hidden sm:inline-flex">
              Import
            </Button>
            {due > 0 ? (
              <Button
                variant="secondary"
                icon={<Play size={17} />}
                onClick={() => navigate(`/study/${deck.id}`)}
              >
                Due {due}
              </Button>
            ) : null}
            {deckCards.length > 0 ? (
              <Button
                icon={<Play size={17} />}
                onClick={() => navigate(`/study/${deck.id}?mode=all`)}
              >
                Study all {deckCards.length}
              </Button>
            ) : null}
          </>
        }
      />

      <Panel className="flex flex-wrap items-center gap-4 p-4">
        <DeckGlyph icon={deck.icon} color={deck.color} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-ink">{deckCards.length} cards · {due} due</p>
          <p className="mt-0.5 text-xs text-muted">Last studied {formatDate(deck.lastStudiedAt)}</p>
          {deck.sourceCreator ? <p className="mt-1 text-xs text-muted">Shared by {deck.sourceCreator} · independent copy</p> : null}
        </div>
        <Button size="sm" icon={<Plus size={17} />} onClick={() => { setEditing(null); setEditorOpen(true) }}>Add card</Button>
      </Panel>

      <div className="relative">
        <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search cards or tags"
          aria-label="Search cards"
          className="pl-11"
        />
      </div>

      {visible.length ? (
        <div className="space-y-2">
          {visible.map((card) => (
            <Panel key={card.id} className="relative p-4 pr-12">
              <p className="whitespace-pre-wrap text-[15px] font-medium leading-relaxed text-ink">{card.front}</p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-muted">{card.back}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-muted">
                <span className="rounded-pill bg-app px-2 py-1">{STATE_NAMES[card.state] ?? 'New'}</span>
                {card.tags.map((tag) => <span key={tag} className="rounded-pill bg-app px-2 py-1">#{tag}</span>)}
              </div>
              <IconButton label={`Options for card: ${card.front.slice(0, 30)}`} onClick={() => setMenuCard(card)} className="absolute right-2 top-2">
                <MoreHorizontal size={19} />
              </IconButton>
            </Panel>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Plus size={25} />}
          title={deckCards.length ? 'No cards match' : 'This deck is empty'}
          description={deckCards.length ? 'Try another search term.' : 'Add your first card, or import a CSV to get started quickly.'}
          action={
            deckCards.length ? undefined : (
              <div className="flex flex-wrap justify-center gap-2">
                <Button icon={<Plus size={17} />} onClick={() => { setEditing(null); setEditorOpen(true) }}>Add card</Button>
                <Button variant="secondary" icon={<Upload size={17} />} onClick={() => navigate(`/data?deck=${deck.id}`)}>Import CSV</Button>
              </div>
            )
          }
        />
      )}

      <CardEditorSheet
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        card={editing}
        defaultDeckId={deck.id}
      />
      <CardMenuSheet
        card={menuCard}
        open={Boolean(menuCard)}
        onClose={() => setMenuCard(null)}
        onEdit={() => { setEditing(menuCard); setEditorOpen(true) }}
      />
      {deck.isArchived ? (
        <Button
          variant="secondary"
          fullWidth
          onClick={async () => { await decksRepo.toggleArchive(deck.id); navigate('/decks') }}
        >
          Unarchive this deck
        </Button>
      ) : null}
    </div>
  )
}
