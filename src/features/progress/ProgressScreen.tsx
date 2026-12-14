import { BarChart3, BookOpen, CheckCircle2, Clock3, Flame, Layers3, Target } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/Button'
import { DeckGlyph } from '@/components/deck/DeckGlyph'
import { EmptyState, PageHeader, Panel, ProgressBar, StatCard } from '@/components/ui/Primitives'
import { useAppData } from '@/hooks/useAppData'
import { RATING_META } from '@/constants'

export function ProgressScreen() {
  const navigate = useNavigate()
  const { decks, stats, settings } = useAppData()
  const goal = settings?.dailyGoal ?? 20
  const maxActivity = Math.max(1, ...stats.activity.map((point) => point.count))

  return (
    <div className="space-y-7">
      <PageHeader title="Progress" subtitle="A quiet look at how your studying is going." />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard label="Total cards" value={stats.totalCards} icon={<BookOpen size={17} />} />
        <StatCard label="Total reviews" value={stats.totalReviews} icon={<BarChart3 size={17} />} />
        <StatCard label="Cards due" value={stats.dueCards} icon={<Clock3 size={17} />} />
        <StatCard label="Remembered" value={stats.remembered} hint="Good or Easy reviews" icon={<CheckCircle2 size={17} />} />
        <StatCard label="Sessions" value={stats.sessions} icon={<Layers3 size={17} />} />
        <StatCard label="Current streak" value={`${stats.streak}d`} icon={<Flame size={17} />} />
      </div>

      <Panel className="p-5 sm:p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-[16px] font-semibold text-ink">Daily activity</h2>
            <p className="mt-1 text-xs text-muted">Reviews over the last 14 days</p>
          </div>
          <span className="text-xs text-muted">{stats.totalReviews} total</span>
        </div>
        <div className="mt-6 flex h-36 items-end gap-1.5 sm:gap-2" role="img" aria-label="Daily review activity chart">
          {stats.activity.map((point) => (
            <div key={point.day} className="flex h-full flex-1 flex-col items-center justify-end gap-2" title={`${point.count} reviews`}>
              <div
                className="w-full rounded-t-md bg-accent/80 transition-all"
                style={{ height: `${Math.max(point.count ? 6 : 2, (point.count / maxActivity) * 100)}%`, opacity: point.count ? 1 : 0.25 }}
              />
              <span className="text-[10px] text-muted">{point.label}</span>
            </div>
          ))}
        </div>
      </Panel>

      <Panel className="flex items-center gap-5 p-5 sm:p-6">
        <div className="relative flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-app">
          <svg viewBox="0 0 80 80" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
            <circle cx="40" cy="40" r="34" fill="none" stroke="var(--border)" strokeWidth="7" />
            <circle
              cx="40"
              cy="40"
              r="34"
              fill="none"
              stroke="var(--accent)"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={2 * Math.PI * 34}
              strokeDashoffset={2 * Math.PI * 34 * (1 - Math.min(1, stats.reviewsToday / goal))}
            />
          </svg>
          <Target size={20} className="text-accent" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-[16px] font-semibold text-ink">Today’s goal</h2>
          <p className="mt-1 text-sm text-muted">{stats.reviewsToday} of {goal} reviews completed</p>
          <ProgressBar value={stats.reviewsToday} max={goal} className="mt-3" />
        </div>
      </Panel>

      <section>
        <h2 className="mb-3 text-[17px] font-semibold tracking-tight text-ink">Deck progress</h2>
        {decks.filter((deck) => !deck.isArchived).length ? (
          <div className="space-y-2">
            {decks.filter((deck) => !deck.isArchived).map((deck) => {
              const stat = stats.deckStats[deck.id]
              const percent = stat?.total ? Math.round((stat.mastered / stat.total) * 100) : 0
              return (
                <Panel key={deck.id} className="p-4">
                  <div className="flex items-center gap-3">
                    <DeckGlyph icon={deck.icon} color={deck.color} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-ink">{deck.title}</p>
                      <p className="mt-0.5 text-xs text-muted">
                        {stat?.mastered ?? 0} mastered of {stat?.total ?? 0} · {stat?.due ?? 0} due
                      </p>
                    </div>
                    <span className="text-sm font-semibold text-accent">{percent}%</span>
                  </div>
                  <ProgressBar value={stat?.mastered ?? 0} max={stat?.total ?? 0} className="mt-3" />
                </Panel>
              )
            })}
          </div>
        ) : (
          <EmptyState
            icon={<BarChart3 size={25} />}
            title="No decks to measure yet"
            description="Create a deck and study a few cards to see your progress here."
            action={<Button onClick={() => navigate('/decks?new=1')}>Create a deck</Button>}
          />
        )}
      </section>

      {stats.totalReviews > 0 ? (
        <p className="text-center text-xs text-muted">
          Ratings are scheduled with FSRS · Again <span style={{ color: RATING_META[1].color }}>●</span> Hard <span style={{ color: RATING_META[2].color }}>●</span> Good <span style={{ color: RATING_META[3].color }}>●</span> Easy <span style={{ color: RATING_META[4].color }}>●</span>
        </p>
      ) : null}
    </div>
  )
}
