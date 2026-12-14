import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowRight, Layers, MoreHorizontal, Plus, Search, Star } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { Button, IconButton } from '@/components/ui/Button'
import { Input, SegmentedControl } from '@/components/ui/Field'
import { EmptyState, PageHeader } from '@/components/ui/Primitives'
import { DeckGlyph } from '@/components/deck/DeckGlyph'
import { categoriesRepo } from '@/db/repositories'
import { useAppData } from '@/hooks/useAppData'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { formatRelative } from '@/lib/dates'
import type { Deck } from '@/types'
import { DeckFormSheet } from './DeckFormSheet'
import { DeckMenuSheet } from './DeckMenuSheet'

type Filter = 'active' | 'favorites' | 'archived'
type Sort = 'recent' | 'title' | 'due'

function DeckCard({
  deck,
  total,
  due,
  onMenu,
}: {
  deck: Deck
  total: number
  due: number
  onMenu: () => void
}) {
  return (
    <article className="group relative overflow-hidden rounded-card border border-line bg-surface shadow-soft transition hover:-translate-y-0.5 hover:shadow-lift">
      <Link to={`/decks/${deck.id}/cards`} className="block p-5 pr-12">
        <div className="flex items-start gap-3">
          <DeckGlyph icon={deck.icon} color={deck.color} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-[16px] font-semibold tracking-tight text-ink">{deck.title}</h2>
              {deck.isFavorite ? <Star size={14} className="shrink-0 fill-current text-accent" /> : null}
            </div>
            <p className="mt-1 line-clamp-2 min-h-[2.4em] text-[13px] leading-relaxed text-muted">
              {deck.description || 'No description'}
            </p>
          </div>
        </div>
        <div className="mt-5 flex items-center justify-between gap-3 text-xs text-muted">
          <span>{total} {total === 1 ? 'card' : 'cards'}</span>
          {due > 0 ? (
            <span className="rounded-pill bg-accent-soft px-2.5 py-1 font-semibold text-accent">{due} due</span>
          ) : (
            <span className="flex items-center gap-1">Ready <ArrowRight size={13} /></span>
          )}
        </div>
        <p className="mt-3 text-[11px] text-muted">Studied {formatRelative(deck.lastStudiedAt).toLowerCase()}</p>
      </Link>
      <IconButton label={`Options for ${deck.title}`} onClick={onMenu} className="absolute right-3 top-3">
        <MoreHorizontal size={19} />
      </IconButton>
    </article>
  )
}

export function DecksScreen() {
  const { decks, stats } = useAppData()
  const categories = useLiveQuery(() => categoriesRepo.all(), [], [])
  const [searchParams, setSearchParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>('active')
  const [sort, setSort] = useState<Sort>('recent')
  const [categoryId, setCategoryId] = useState<string>('all')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Deck | null>(null)
  const [menuDeck, setMenuDeck] = useState<Deck | null>(null)
  const debouncedSearch = useDebouncedValue(search, 180)

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setEditing(null)
      setFormOpen(true)
      setSearchParams({}, { replace: true })
    }
  }, [searchParams, setSearchParams])

  const visibleDecks = useMemo(() => {
    const query = debouncedSearch.trim().toLowerCase()
    return decks
      .filter((deck) => {
        if (filter === 'favorites') return deck.isFavorite && !deck.isArchived
        if (filter === 'archived') return deck.isArchived
        return !deck.isArchived
      })
      .filter((deck) => categoryId === 'all' || deck.categoryId === categoryId)
      .filter((deck) => !query || deck.title.toLowerCase().includes(query) || deck.description.toLowerCase().includes(query))
      .sort((a, b) => {
        if (sort === 'title') return a.title.localeCompare(b.title)
        if (sort === 'due') return (stats.deckStats[b.id]?.due ?? 0) - (stats.deckStats[a.id]?.due ?? 0)
        return b.updatedAt - a.updatedAt
      })
  }, [decks, debouncedSearch, filter, sort, categoryId, stats.deckStats])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Decks"
        subtitle="Organize what you want to remember."
        action={<Button icon={<Plus size={18} />} onClick={() => { setEditing(null); setFormOpen(true) }}>New deck</Button>}
      />

      <div className="space-y-3">
        <div className="relative">
          <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search decks"
            aria-label="Search decks"
            className="pl-11"
          />
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <SegmentedControl
            label="Deck filter"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'active', label: 'Active' },
              { value: 'favorites', label: 'Favorites' },
              { value: 'archived', label: 'Archived' },
            ]}
          />
          <div className="flex gap-2">
            <select
              aria-label="Filter by category"
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
              className="h-10 min-w-0 flex-1 rounded-control border border-line bg-surface px-3 text-[13px] text-ink sm:flex-none"
            >
              <option value="all">All folders</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>{category.name}</option>
              ))}
            </select>
            <select
              aria-label="Sort decks"
              value={sort}
              onChange={(event) => setSort(event.target.value as Sort)}
              className="h-10 min-w-0 flex-1 rounded-control border border-line bg-surface px-3 text-[13px] text-ink sm:flex-none"
            >
              <option value="recent">Recently changed</option>
              <option value="title">Title A–Z</option>
              <option value="due">Most due</option>
            </select>
          </div>
        </div>
      </div>

      {visibleDecks.length ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visibleDecks.map((deck) => (
            <DeckCard
              key={deck.id}
              deck={deck}
              total={stats.deckStats[deck.id]?.total ?? 0}
              due={stats.deckStats[deck.id]?.due ?? 0}
              onMenu={() => setMenuDeck(deck)}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Layers size={25} />}
          title={decks.length === 0 ? 'Your first deck starts here' : 'No decks match this view'}
          description={decks.length === 0
            ? 'Create a deck for a subject, language, or idea. You can add cards right away.'
            : 'Try a different search, folder, or filter.'}
          action={decks.length === 0 ? (
            <Button icon={<Plus size={18} />} onClick={() => { setEditing(null); setFormOpen(true) }}>Create a deck</Button>
          ) : undefined}
        />
      )}

      <DeckFormSheet open={formOpen} onClose={() => setFormOpen(false)} deck={editing} />
      <DeckMenuSheet
        deck={menuDeck}
        open={Boolean(menuDeck)}
        onClose={() => setMenuDeck(null)}
        onEdit={() => { setEditing(menuDeck); setMenuDeck(null); setFormOpen(true) }}
      />
    </div>
  )
}
