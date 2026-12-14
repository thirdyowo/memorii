import { useMemo } from 'react'
import { ArrowRight, BookOpen, Flame, Layers, Plus, Sparkles } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Button, IconButton } from '@/components/ui/Button'
import { EmptyState, Panel, ProgressBar } from '@/components/ui/Primitives'
import { DeckGlyph } from '@/components/deck/DeckGlyph'
import { useAppData } from '@/hooks/useAppData'
import { formatInterval, greeting } from '@/lib/dates'
import { Link } from 'react-router-dom'

export function HomeScreen() {
  const navigate = useNavigate()
  const { decks, cards, stats, settings } = useAppData()

  const continueDeck = useMemo(() => {
    const activeWithCards = decks.filter((deck) => !deck.isArchived && (stats.deckStats[deck.id]?.total ?? 0) > 0)
    const withDue = activeWithCards.filter((deck) => (stats.deckStats[deck.id]?.due ?? 0) > 0)
    if (!withDue.length) return activeWithCards.find((deck) => deck.lastStudiedAt) ?? activeWithCards[0] ?? null
    return withDue.sort((a, b) => (b.lastStudiedAt ?? 0) - (a.lastStudiedAt ?? 0))[0]
  }, [decks, stats.deckStats])

  const recentDecks = useMemo(
    () => [...decks]
      .filter((deck) => !deck.isArchived)
      .sort((a, b) => (b.lastStudiedAt ?? b.createdAt) - (a.lastStudiedAt ?? a.createdAt))
      .slice(0, 3),
    [decks],
  )

  const goal = settings?.dailyGoal ?? 20
  const goalProgress = Math.min(100, Math.round((stats.reviewsToday / goal) * 100))
  const nextCard = useMemo(
    () => {
      const activeDeckIds = new Set(decks.filter((deck) => !deck.isArchived).map((deck) => deck.id))
      return cards
        .filter((card) => activeDeckIds.has(card.deckId))
        .filter((card) => card.dueAt > Date.now())
        .sort((a, b) => a.dueAt - b.dueAt)[0] ?? null
    },
    [cards, decks],
  )

  return (
    <div className="space-y-7">
      <section className="relative overflow-hidden rounded-[22px] bg-accent p-6 text-accent-ink shadow-soft sm:p-8">
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -bottom-24 right-24 h-48 w-48 rounded-full bg-white/5" />
        <div className="relative">
          <p className="text-[13px] font-medium opacity-80">{greeting()}.</p>
          <h1 className="mt-2 max-w-lg text-balance text-[30px] font-semibold leading-[1.12] tracking-[-0.035em] sm:text-[38px]">
            {stats.dueCards > 0
              ? `${stats.dueCards} ${stats.dueCards === 1 ? 'card is' : 'cards are'} ready for you.`
              : stats.totalCards > 0
                ? 'You’re caught up on due cards. Keep going anytime.'
                : 'Let’s make something memorable.'}
          </h1>
          <p className="mt-3 max-w-md text-sm leading-relaxed opacity-80">
            {stats.dueCards > 0
              ? 'A few focused minutes is all it takes.'
              : stats.totalCards > 0 && nextCard
                ? `Your next scheduled review is ${formatInterval(nextCard.dueAt, Date.now())} from now — or revisit any card now.`
                : stats.totalCards > 0
                  ? 'You can revisit any card in your decks whenever you like.'
                  : 'Create a deck, add a few cards, and start studying.'}
          </p>

          <div className="mt-6 flex flex-wrap gap-2.5">
            {continueDeck ? (
              <Button
                size="lg"
                onClick={() => navigate((stats.deckStats[continueDeck.id]?.due ?? 0) > 0
                  ? `/study/${continueDeck.id}`
                  : `/study/${continueDeck.id}?mode=all`)}
                icon={<Sparkles size={18} />}
                className="border-0 bg-white text-accent hover:opacity-90"
              >
                {(stats.deckStats[continueDeck.id]?.due ?? 0) > 0 ? 'Continue studying' : 'Study any card'}
              </Button>
            ) : null}
            <Button
              size="lg"
              variant="secondary"
              onClick={() => navigate(continueDeck ? `/decks/${continueDeck.id}/cards?new=1` : '/decks?new=1')}
              icon={<Plus size={18} />}
              className={stats.dueCards > 0 ? 'border-white/25 bg-transparent text-white hover:bg-white/10' : 'border-0 bg-white text-accent'}
            >
              Add a card
            </Button>
          </div>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-3">
        <Panel className="flex items-center gap-4 p-5">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-accent-soft text-accent">
            <Flame size={21} />
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted">Study streak</p>
            <p className="mt-1 text-2xl font-semibold text-ink">{stats.streak} <span className="text-sm font-normal text-muted">days</span></p>
          </div>
        </Panel>
        <Panel className="p-5 sm:col-span-2">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted">Today’s goal</p>
              <p className="mt-1 text-2xl font-semibold text-ink">{stats.reviewsToday} <span className="text-sm font-normal text-muted">/ {goal} reviews</span></p>
            </div>
            <span className="text-sm font-semibold text-accent">{goalProgress}%</span>
          </div>
          <ProgressBar value={stats.reviewsToday} max={goal} className="mt-4" />
        </Panel>
      </div>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[17px] font-semibold tracking-tight text-ink">Recent decks</h2>
          <Link to="/decks" className="text-sm font-medium text-accent hover:underline">View all</Link>
        </div>
        {recentDecks.length ? (
          <div className="space-y-2">
            {recentDecks.map((deck) => {
              const stat = stats.deckStats[deck.id]
              return (
                <Link
                  key={deck.id}
                  to={`/decks/${deck.id}/cards`}
                  className="flex items-center gap-3 rounded-card border border-line bg-surface p-3 shadow-soft transition hover:border-accent/40"
                >
                  <DeckGlyph icon={deck.icon} color={deck.color} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink">{deck.title}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      {stat?.due ? `${stat.due} due · ` : ''}{stat?.total ?? 0} cards
                    </p>
                  </div>
                  {stat?.total ? (
                    <Button
                      size="sm"
                      onClick={(event) => {
                        event.preventDefault()
                        navigate(stat.due ? `/study/${deck.id}` : `/study/${deck.id}?mode=all`)
                      }}
                    >
                      {stat.due ? 'Study due' : 'Study'}
                    </Button>
                  ) : (
                    <IconButton label={`Open ${deck.title}`} onClick={(event) => { event.preventDefault(); navigate(`/decks/${deck.id}/cards`) }}>
                      <ArrowRight size={18} />
                    </IconButton>
                  )}
                </Link>
              )
            })}
          </div>
        ) : (
          <EmptyState
            icon={<Layers size={25} />}
            title="No decks yet"
            description="Start with one small deck. You can always add more cards later."
            action={<Button icon={<Plus size={18} />} onClick={() => navigate('/decks?new=1')}>Create a deck</Button>}
          />
        )}
      </section>

      {stats.totalCards === 0 ? (
        <p className="flex items-center gap-2 text-xs text-muted">
          <BookOpen size={15} /> Everything is stored privately on this device.
        </p>
      ) : null}
    </div>
  )
}
