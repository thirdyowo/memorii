import Dexie, { type Table } from 'dexie'
import { DEFAULT_SETTINGS } from '@/constants'
import type {
  Category,
  Draft,
  Flashcard,
  ReviewLog,
  Settings,
  StudySession,
  Deck,
  SyncConflict,
  SyncQueueItem,
  SyncVersion,
  SyncMetadata,
} from '@/types'

export class MemoriiDatabase extends Dexie {
  decks!: Table<Deck, string>
  categories!: Table<Category, string>
  cards!: Table<Flashcard, string>
  reviewLogs!: Table<ReviewLog, string>
  sessions!: Table<StudySession, string>
  settings!: Table<Settings, string>
  drafts!: Table<Draft, string>
  syncQueue!: Table<SyncQueueItem, string>
  syncVersions!: Table<SyncVersion, string>
  syncConflicts!: Table<SyncConflict, string>
  syncMetadata!: Table<SyncMetadata, string>

  constructor() {
    super('memorii')

    this.version(1).stores({
      decks: 'id, title, categoryId, isFavorite, isArchived, updatedAt, lastStudiedAt',
      categories: 'id, name',
      cards: 'id, deckId, dueAt, state, [deckId+dueAt], [deckId+state], updatedAt',
      reviewLogs: 'id, cardId, deckId, reviewedAt, [deckId+reviewedAt]',
      sessions: 'id, deckId, startedAt, completedAt',
      settings: 'id',
      drafts: 'id, deckId, updatedAt',
    })

    this.version(2).stores({
      decks: 'id, title, categoryId, isFavorite, isArchived, updatedAt, lastStudiedAt',
      categories: 'id, name',
      cards: 'id, deckId, dueAt, state, [deckId+dueAt], [deckId+state], updatedAt',
      reviewLogs: 'id, cardId, deckId, reviewedAt, rating, [deckId+reviewedAt]',
      sessions: 'id, deckId, startedAt, completedAt',
      settings: 'id',
      drafts: 'id, deckId, updatedAt',
    }).upgrade(async (tx) => {
      const existing = await tx.table('settings').get('settings')
      if (!existing) {
        await tx.table('settings').put(DEFAULT_SETTINGS)
      }
      const cards = await tx.table('cards').toArray()
      await tx.table('cards').bulkPut(cards.map((card: Flashcard) => ({
        ...card,
        tags: card.tags ?? [],
        learningStep: card.learningStep ?? 0,
        scheduleStatus: card.scheduleStatus ?? 'new',
        lastReviewAt: card.lastReviewAt ?? null,
        stabilityFast: card.stabilityFast ?? card.stability ?? 0,
      })))
    })

    this.version(3).stores({
      decks: 'id, title, categoryId, isFavorite, isArchived, updatedAt, lastStudiedAt',
      categories: 'id, name',
      cards: 'id, deckId, dueAt, state, [deckId+dueAt], [deckId+state], updatedAt',
      reviewLogs: 'id, cardId, deckId, reviewedAt, rating, [deckId+reviewedAt]',
      sessions: 'id, deckId, startedAt, completedAt',
      settings: 'id',
      drafts: 'id, deckId, updatedAt',
      syncQueue: 'id, userId, [userId+status], [userId+nextAttemptAt], [userId+entityType+entityId]',
      syncVersions: 'id, userId, [userId+entityType+entityId], cursor',
      syncConflicts: 'id, userId, [userId+createdAt], [userId+entityType+entityId]',
      syncMetadata: 'id, userId',
    })
  }
}

export const db = new MemoriiDatabase()

export async function initializeDatabase(): Promise<void> {
  await db.open()
  const settings = await db.settings.get('settings')
  if (!settings) {
    await db.settings.put(DEFAULT_SETTINGS)
  }
}

export async function isDatabaseHealthy(): Promise<boolean> {
  try {
    await db.decks.limit(1).toArray()
    return true
  } catch {
    return false
  }
}
