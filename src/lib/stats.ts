import { addDays, dayKey, lastNDays, startOfDay } from '@/lib/dates'
import { isMastered } from '@/lib/fsrs/scheduler'
import type { Deck, DeckStats, Flashcard, ReviewLog, StudySession } from '@/types'

export interface ActivityPoint {
  day: number
  label: string
  count: number
}

export interface AppStats {
  totalCards: number
  totalReviews: number
  dueCards: number
  remembered: number
  sessions: number
  streak: number
  reviewsToday: number
  activity: ActivityPoint[]
  deckStats: Record<string, DeckStats>
}

export function computeStats(
  cards: Flashcard[],
  logs: ReviewLog[],
  sessions: StudySession[],
  decks: Deck[],
  now = Date.now(),
): AppStats {
  const todayKey = dayKey(now)
  const weekStart = now - 7 * 86_400_000
  const activeDeckIds = new Set(decks.filter((deck) => !deck.isArchived).map((deck) => deck.id))
  const activeLogs = logs.filter((log) => activeDeckIds.has(log.deckId))
  const reviewDays = new Set(activeLogs.map((log) => dayKey(log.reviewedAt)))

  let streak = 0
  let cursor = reviewDays.has(todayKey) ? startOfDay(now) : startOfDay(now) - 86_400_000
  while (reviewDays.has(dayKey(cursor))) {
    streak += 1
    cursor = addDays(cursor, -1)
  }

  const activity = lastNDays(14, now).map((day) => ({
    day,
    label: new Intl.DateTimeFormat(undefined, { weekday: 'narrow' }).format(day),
    count: activeLogs.filter((log) => dayKey(log.reviewedAt) === dayKey(day)).length,
  }))

  const deckStats: Record<string, DeckStats> = {}
  for (const deck of decks.filter((deck) => !deck.isArchived)) {
    deckStats[deck.id] = {
      deckId: deck.id,
      total: 0,
      due: 0,
      newCards: 0,
      learning: 0,
      mastered: 0,
      reviewedThisWeek: 0,
      lastStudiedAt: deck.lastStudiedAt,
    }
  }

  for (const card of cards) {
    if (!activeDeckIds.has(card.deckId)) continue
    const stat = deckStats[card.deckId]
    if (!stat) continue
    stat.total += 1
    if (card.dueAt <= now) stat.due += 1
    if (card.state === 0) stat.newCards += 1
    if (card.state === 1 || card.state === 3) stat.learning += 1
    if (isMastered(card)) stat.mastered += 1
  }

  for (const log of activeLogs) {
    const stat = deckStats[log.deckId]
    if (stat && log.reviewedAt >= weekStart) stat.reviewedThisWeek += 1
  }

  const activeCards = cards.filter((card) => activeDeckIds.has(card.deckId))
  return {
    totalCards: activeCards.length,
    totalReviews: activeLogs.length,
    dueCards: activeCards.filter((card) => card.dueAt <= now).length,
    remembered: activeLogs.filter((log) => log.rating >= 3).length,
    sessions: sessions.filter((session) => session.completedAt && activeDeckIds.has(session.deckId)).length,
    streak,
    reviewsToday: activeLogs.filter((log) => dayKey(log.reviewedAt) === todayKey).length,
    activity,
    deckStats,
  }
}
