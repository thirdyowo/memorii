import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db/database'
import { settingsRepo } from '@/db/repositories'
import { computeStats } from '@/lib/stats'
import type { Settings } from '@/types'

export function useAppData() {
  const decks = useLiveQuery(() => db.decks.toArray(), [], [])
  const cards = useLiveQuery(() => db.cards.toArray(), [], [])
  const logs = useLiveQuery(() => db.reviewLogs.toArray(), [], [])
  const sessions = useLiveQuery(() => db.sessions.toArray(), [], [])
  const settings = useLiveQuery(() => settingsRepo.get(), [], undefined)

  const stats = useMemo(
    () => computeStats(cards, logs, sessions, decks),
    [cards, logs, sessions, decks],
  )

  return {
    decks,
    cards,
    logs,
    sessions,
    settings: settings as Settings | undefined,
    stats,
    isLoading: settings === undefined,
  }
}
