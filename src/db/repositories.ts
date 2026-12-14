import Dexie from 'dexie'
import { DEFAULT_SETTINGS, DECK_COLORS, DECK_ICONS } from '@/constants'
import { createId } from '@/lib/id'
import { enqueueLocalChange } from '@/lib/supabase/outbox'
import { shuffleArray } from '@/lib/shuffle'
import { createSrsSnapshot, scheduleReview } from '@/lib/fsrs/scheduler'
import type {
  Category,
  Deck,
  Draft,
  Flashcard,
  Rating,
  ReviewLog,
  Settings,
  SrsSnapshot,
  StudyOrder,
  StudySession,
} from '@/types'
import { db } from './database'

export function snapshotOf(card: SrsSnapshot): SrsSnapshot {
  return {
    dueAt: card.dueAt,
    stability: card.stability,
    stabilityFast: card.stabilityFast,
    difficulty: card.difficulty,
    scheduledDays: card.scheduledDays,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    lastReviewAt: card.lastReviewAt,
    learningStep: card.learningStep,
    scheduleStatus: card.scheduleStatus,
  }
}

function normalizeTags(tags: string[] | undefined): string[] {
  return Array.from(
    new Set((tags ?? []).map((tag) => tag.trim().toLowerCase()).filter(Boolean)),
  ).slice(0, 12)
}

export const categoriesRepo = {
  async all(): Promise<Category[]> {
    const categories = await db.categories.toArray()
    return categories.sort((a, b) => a.name.localeCompare(b.name))
  },

  async create(name: string, color = '#647a70'): Promise<Category> {
    const trimmed = name.trim()
    if (!trimmed) throw new Error('Category name is required')
    const existing = await db.categories.where('name').equals(trimmed).first()
    if (existing) return existing
    const category: Category = {
      id: createId('cat'),
      name: trimmed,
      color,
      createdAt: Date.now(),
    }
    await db.categories.add(category)
    await enqueueLocalChange('categories', category.id, 'upsert', category)
    return category
  },
}

export interface DeckInput {
  title: string
  description?: string
  categoryId?: string | null
  color?: string
  icon?: string
  sourceCreator?: string | null
  sourceShareId?: string | null
}

export const decksRepo = {
  async all(): Promise<Deck[]> {
    const decks = await db.decks.toArray()
    return decks.sort((a, b) => {
      if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1
      return b.updatedAt - a.updatedAt
    })
  },

  get(id: string) {
    return db.decks.get(id)
  },

  async create(input: DeckInput): Promise<Deck> {
    const title = input.title.trim()
    if (!title) throw new Error('Deck title is required')
    const now = Date.now()
    const deck: Deck = {
      id: createId('deck'),
      title,
      description: (input.description ?? '').trim(),
      categoryId: input.categoryId ?? null,
      color: input.color || DECK_COLORS[0].value,
      icon: input.icon || DECK_ICONS[0].value,
      createdAt: now,
      updatedAt: now,
      lastStudiedAt: null,
      isFavorite: false,
      isArchived: false,
      sourceCreator: input.sourceCreator ?? null,
      sourceShareId: input.sourceShareId ?? null,
    }
    await db.decks.add(deck)
    await enqueueLocalChange('decks', deck.id, 'upsert', deck)
    return deck
  },

  async update(id: string, patch: Partial<Deck>): Promise<void> {
    if (patch.title !== undefined && !patch.title.trim()) throw new Error('Deck title is required')
    await db.decks.update(id, {
      ...patch,
      title: patch.title?.trim(),
      description: patch.description?.trim(),
      updatedAt: Date.now(),
    })
    const updated = await db.decks.get(id)
    if (updated) await enqueueLocalChange('decks', id, 'upsert', updated)
  },

  async toggleFavorite(id: string): Promise<void> {
    const deck = await db.decks.get(id)
    if (!deck) return
    await db.decks.update(id, { isFavorite: !deck.isFavorite, updatedAt: Date.now() })
    const updated = await db.decks.get(id)
    if (updated) await enqueueLocalChange('decks', id, 'upsert', updated)
  },

  async toggleArchive(id: string): Promise<void> {
    const deck = await db.decks.get(id)
    if (!deck) return
    await db.decks.update(id, { isArchived: !deck.isArchived, updatedAt: Date.now() })
    const updated = await db.decks.get(id)
    if (updated) await enqueueLocalChange('decks', id, 'upsert', updated)
  },

  async touchStudied(id: string, at = Date.now()): Promise<void> {
    await db.decks.update(id, { lastStudiedAt: at })
    const updated = await db.decks.get(id)
    if (updated) await enqueueLocalChange('decks', id, 'upsert', updated)
  },

  async duplicate(id: string): Promise<Deck | null> {
    const copy = await db.transaction('rw', db.decks, db.cards, async () => {
      const source = await db.decks.get(id)
      if (!source) return null
      const now = Date.now()
      const copy: Deck = {
        ...source,
        id: createId('deck'),
        title: `${source.title} (copy)`,
        createdAt: now,
        updatedAt: now,
        lastStudiedAt: null,
        isFavorite: false,
        isArchived: false,
      }
      const cards = await db.cards.where('deckId').equals(id).toArray()
      await db.decks.add(copy)
      await db.cards.bulkAdd(cards.map((card) => ({
        ...card,
        id: createId('card'),
        deckId: copy.id,
        ...createSrsSnapshot(now),
        createdAt: now,
        updatedAt: now,
      })))
      return copy
    })
    if (copy) {
      await enqueueLocalChange('decks', copy.id, 'upsert', copy)
      const copiedCards = await db.cards.where('deckId').equals(copy.id).toArray()
      for (const card of copiedCards) await enqueueLocalChange('flashcards', card.id, 'upsert', card)
    }
    return copy
  },

  async remove(id: string): Promise<void> {
    const [deck, cards, sessions] = await Promise.all([
      db.decks.get(id),
      db.cards.where('deckId').equals(id).toArray(),
      db.sessions.where('deckId').equals(id).toArray(),
    ])
    const logs = cards.length
      ? await db.reviewLogs.where('cardId').anyOf(cards.map((card) => card.id)).toArray()
      : []
    await db.transaction('rw', [db.decks, db.cards, db.reviewLogs, db.sessions, db.drafts], async () => {
      const cardIds = await db.cards.where('deckId').equals(id).primaryKeys()
      if (cardIds.length) await db.reviewLogs.where('cardId').anyOf(cardIds as string[]).delete()
      await db.cards.where('deckId').equals(id).delete()
      await db.sessions.where('deckId').equals(id).delete()
      await db.drafts.where('deckId').equals(id).delete()
      await db.decks.delete(id)
    })
    for (const log of logs) await enqueueLocalChange('review_logs', log.id, 'delete', log)
    for (const card of cards) await enqueueLocalChange('flashcards', card.id, 'delete', card)
    for (const session of sessions) await enqueueLocalChange('study_sessions', session.id, 'delete', session)
    if (deck) await enqueueLocalChange('decks', deck.id, 'delete', deck)
  },
}

export interface CardInput {
  deckId: string
  front: string
  back: string
  tags?: string[]
}

export const cardsRepo = {
  all(): Promise<Flashcard[]> {
    return db.cards.toArray()
  },

  byDeck(deckId: string): Promise<Flashcard[]> {
    return db.cards.where('deckId').equals(deckId).toArray()
  },

  get(id: string) {
    return db.cards.get(id)
  },

  async create(input: CardInput): Promise<Flashcard> {
    const front = input.front.trim()
    const back = input.back.trim()
    if (!front || !back) throw new Error('Both front and back are required')
    const now = Date.now()
    const card: Flashcard = {
      id: createId('card'),
      deckId: input.deckId,
      front,
      back,
      tags: normalizeTags(input.tags),
      ...createSrsSnapshot(now),
      createdAt: now,
      updatedAt: now,
    }
    await db.cards.add(card)
    await enqueueLocalChange('flashcards', card.id, 'upsert', card)
    return card
  },

  async createMany(inputs: CardInput[]): Promise<number> {
    const now = Date.now()
    const cards = inputs
      .map((input) => ({
        front: input.front.trim(),
        back: input.back.trim(),
        deckId: input.deckId,
        tags: normalizeTags(input.tags),
      }))
      .filter((input) => input.front && input.back)
      .map((input): Flashcard => ({
        id: createId('card'),
        ...input,
        ...createSrsSnapshot(now),
        createdAt: now,
        updatedAt: now,
      }))
    if (cards.length) {
      await db.cards.bulkAdd(cards)
      for (const card of cards) await enqueueLocalChange('flashcards', card.id, 'upsert', card)
    }
    return cards.length
  },

  async update(id: string, patch: Partial<Pick<Flashcard, 'front' | 'back' | 'tags' | 'deckId'>>): Promise<void> {
    const normalized: Partial<Flashcard> = { updatedAt: Date.now() }
    if (patch.front !== undefined) {
      if (!patch.front.trim()) throw new Error('Front cannot be empty')
      normalized.front = patch.front.trim()
    }
    if (patch.back !== undefined) {
      if (!patch.back.trim()) throw new Error('Back cannot be empty')
      normalized.back = patch.back.trim()
    }
    if (patch.tags !== undefined) normalized.tags = normalizeTags(patch.tags)
    if (patch.deckId !== undefined) normalized.deckId = patch.deckId

    const oldCard = await db.cards.get(id)
    if (!oldCard) throw new Error('Card not found')
    const deckChanged = patch.deckId !== undefined && oldCard.deckId !== patch.deckId

    if (deckChanged) {
      const nextDeckId = patch.deckId as string
      await db.transaction('rw', [db.cards, db.reviewLogs], async () => {
        await db.cards.update(id, normalized)
        await db.reviewLogs.where('cardId').equals(id).modify((log) => {
          log.deckId = nextDeckId
        })
      })
    } else {
      await db.cards.update(id, normalized)
    }
    const updatedCard = await db.cards.get(id)
    if (updatedCard) await enqueueLocalChange('flashcards', id, 'upsert', updatedCard)
    if (deckChanged) {
      const logs = await db.reviewLogs.where('cardId').equals(id).toArray()
      for (const log of logs) await enqueueLocalChange('review_logs', log.id, 'upsert', log)
    }
  },

  async remove(id: string): Promise<void> {
    const [card, logs] = await Promise.all([
      db.cards.get(id),
      db.reviewLogs.where('cardId').equals(id).toArray(),
    ])
    await db.transaction('rw', db.cards, db.reviewLogs, async () => {
      await db.cards.delete(id)
      await db.reviewLogs.where('cardId').equals(id).delete()
    })
    for (const log of logs) await enqueueLocalChange('review_logs', log.id, 'delete', log)
    if (card) await enqueueLocalChange('flashcards', card.id, 'delete', card)
  },

  async duplicate(id: string): Promise<Flashcard | null> {
    const source = await db.cards.get(id)
    if (!source) return null
    const now = Date.now()
    const copy: Flashcard = {
      ...source,
      id: createId('card'),
      ...createSrsSnapshot(now),
      createdAt: now,
      updatedAt: now,
    }
    await db.cards.add(copy)
    await enqueueLocalChange('flashcards', copy.id, 'upsert', copy)
    return copy
  },

  async allForStudy(deckId: string, order: StudyOrder = 'due'): Promise<Flashcard[]> {
    let cards = await db.cards.where('deckId').equals(deckId).toArray()
    if (order === 'random') {
      cards = shuffleArray(cards)
    } else if (order === 'newest') {
      cards = cards.sort((a, b) => b.createdAt - a.createdAt)
    } else {
      cards = cards.sort((a, b) => a.dueAt - b.dueAt || a.createdAt - b.createdAt)
    }
    return cards
  },

  async due(deckId: string, now = Date.now(), order: StudyOrder = 'due', limit = 200): Promise<Flashcard[]> {
    let cards = await db.cards
      .where('[deckId+dueAt]')
      .between([deckId, Dexie.minKey], [deckId, now])
      .toArray()

    if (order === 'random') {
      cards = shuffleArray(cards)
    } else if (order === 'newest') {
      cards = cards.sort((a, b) => b.createdAt - a.createdAt)
    } else {
      cards = cards.sort((a, b) => a.dueAt - b.dueAt || a.createdAt - b.createdAt)
    }
    return cards.slice(0, limit)
  },

  async countDue(deckId: string, now = Date.now()): Promise<number> {
    return db.cards.where('[deckId+dueAt]').between([deckId, Dexie.minKey], [deckId, now]).count()
  },
}

export const studyRepo = {
  async startSession(deckId: string): Promise<StudySession> {
    const session: StudySession = {
      id: createId('session'),
      deckId,
      startedAt: Date.now(),
      completedAt: null,
      cardsReviewed: 0,
      correctCount: 0,
      againCount: 0,
      hardCount: 0,
      goodCount: 0,
      easyCount: 0,
      durationMs: 0,
    }
    await db.sessions.add(session)
    await enqueueLocalChange('study_sessions', session.id, 'upsert', session)
    return session
  },

  async applyRating(cardId: string, rating: Rating, reviewDurationMs: number, sessionId?: string): Promise<ReviewLog> {
    const card = await db.cards.get(cardId)
    if (!card) throw new Error('Card not found')
    const previousCard = snapshotOf(card)
    const now = Date.now()
    const scheduled = await scheduleReview({ ...card, id: card.id }, rating, now)

    const log: ReviewLog = {
      id: createId('log'),
      cardId: card.id,
      deckId: card.deckId,
      rating,
      reviewedAt: now,
      previousDueAt: card.dueAt,
      nextDueAt: scheduled.card.dueAt,
      reviewDurationMs: Math.max(0, reviewDurationMs),
      previousState: card.state,
      nextState: scheduled.card.state,
      previousDifficulty: card.difficulty,
      nextDifficulty: scheduled.card.difficulty,
      previousStability: card.stability,
      nextStability: scheduled.card.stability,
      previousCard,
      nextCard: snapshotOf(scheduled.card),
    }

    await db.transaction('rw', db.cards, db.reviewLogs, db.decks, db.sessions, async () => {
      await db.cards.update(card.id, { ...scheduled.card, updatedAt: now })
      await db.reviewLogs.add(log)
      await db.decks.update(card.deckId, { lastStudiedAt: now })
      if (sessionId) {
        const session = await db.sessions.get(sessionId)
        if (session) {
          const ratingKey = ({ 1: 'againCount', 2: 'hardCount', 3: 'goodCount', 4: 'easyCount' } as const)[rating]
          await db.sessions.update(sessionId, {
            cardsReviewed: session.cardsReviewed + 1,
            correctCount: session.correctCount + (rating >= 3 ? 1 : 0),
            [ratingKey]: session[ratingKey] + 1,
          })
        }
      }
    })
    const [updatedCard, updatedDeck, updatedSession] = await Promise.all([
      db.cards.get(card.id),
      db.decks.get(card.deckId),
      sessionId ? db.sessions.get(sessionId) : undefined,
    ])
    if (updatedCard) await enqueueLocalChange('flashcards', updatedCard.id, 'upsert', updatedCard)
    await enqueueLocalChange('review_logs', log.id, 'upsert', log)
    if (updatedDeck) await enqueueLocalChange('decks', updatedDeck.id, 'upsert', updatedDeck)
    if (updatedSession) await enqueueLocalChange('study_sessions', updatedSession.id, 'upsert', updatedSession)
    return log
  },

  async undoReview(logId: string, sessionId?: string): Promise<void> {
    const log = await db.reviewLogs.get(logId)
    if (!log) return
    await db.transaction('rw', db.cards, db.reviewLogs, db.decks, db.sessions, async () => {
      const current = await db.cards.get(log.cardId)
      if (current) {
        await db.cards.update(log.cardId, { ...log.previousCard, updatedAt: Date.now() })
      }
      await db.reviewLogs.delete(logId)
      if (sessionId) {
        const session = await db.sessions.get(sessionId)
        if (session) {
          const ratingKey = ({ 1: 'againCount', 2: 'hardCount', 3: 'goodCount', 4: 'easyCount' } as const)[log.rating]
          await db.sessions.update(sessionId, {
            cardsReviewed: Math.max(0, session.cardsReviewed - 1),
            correctCount: Math.max(0, session.correctCount - (log.rating >= 3 ? 1 : 0)),
            [ratingKey]: Math.max(0, session[ratingKey] - 1),
          })
        }
      }
      const remainingLogs = await db.reviewLogs.where('deckId').equals(log.deckId).toArray()
      const lastStudiedAt = remainingLogs.length
        ? Math.max(...remainingLogs.map((remaining) => remaining.reviewedAt))
        : null
      await db.decks.update(log.deckId, { lastStudiedAt })
    })
    const [updatedCard, updatedDeck, updatedSession] = await Promise.all([
      db.cards.get(log.cardId),
      db.decks.get(log.deckId),
      sessionId ? db.sessions.get(sessionId) : undefined,
    ])
    if (updatedCard) await enqueueLocalChange('flashcards', updatedCard.id, 'upsert', updatedCard)
    await enqueueLocalChange('review_logs', log.id, 'delete', log)
    if (updatedDeck) await enqueueLocalChange('decks', updatedDeck.id, 'upsert', updatedDeck)
    if (updatedSession) await enqueueLocalChange('study_sessions', updatedSession.id, 'upsert', updatedSession)
  },

  async completeSession(sessionId: string): Promise<void> {
    const session = await db.sessions.get(sessionId)
    if (!session) return
    await db.sessions.update(sessionId, {
      completedAt: Date.now(),
      durationMs: Math.max(0, Date.now() - session.startedAt),
    })
    const updated = await db.sessions.get(sessionId)
    if (updated) await enqueueLocalChange('study_sessions', sessionId, 'upsert', updated)
  },

  async reopenSession(sessionId: string): Promise<void> {
    await db.sessions.update(sessionId, { completedAt: null })
    const updated = await db.sessions.get(sessionId)
    if (updated) await enqueueLocalChange('study_sessions', sessionId, 'upsert', updated)
  },

  async abandonSession(sessionId: string): Promise<void> {
    const session = await db.sessions.get(sessionId)
    await db.sessions.delete(sessionId)
    if (session) await enqueueLocalChange('study_sessions', session.id, 'delete', session)
  },
}

export const settingsRepo = {
  async get(): Promise<Settings> {
    const stored = await db.settings.get('settings')
    if (!stored) {
      await db.settings.put(DEFAULT_SETTINGS)
      return DEFAULT_SETTINGS
    }
    return { ...DEFAULT_SETTINGS, ...stored }
  },

  async update(patch: Partial<Omit<Settings, 'id'>>): Promise<Settings> {
    const current = await settingsRepo.get()
    const next: Settings = { ...current, ...patch, id: 'settings', updatedAt: Date.now() }
    await db.settings.put(next)
    await enqueueLocalChange('user_settings', 'settings', 'upsert', next)
    return next
  },
}

export const draftsRepo = {
  get(id: string) {
    return db.drafts.get(id)
  },

  async save(draft: Draft): Promise<void> {
    await db.drafts.put({ ...draft, updatedAt: Date.now() })
  },

  async remove(id: string): Promise<void> {
    await db.drafts.delete(id)
  },

  async all() {
    return db.drafts.toArray()
  },
}
