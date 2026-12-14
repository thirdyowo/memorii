import { DEFAULT_SETTINGS } from '@/constants'
import { db } from '@/db/database'
import { cardsRepo, decksRepo } from '@/db/repositories'
import { createId } from '@/lib/id'
import { createSrsSnapshot } from '@/lib/fsrs/scheduler'
import { enqueueLocalChange, getActiveSyncUser } from '@/lib/supabase/outbox'
import type {
  BackupFile,
  Category,
  Deck,
  Flashcard,
  ImportResult,
  ReviewLog,
  Settings,
  SharedDeckFile,
  StudySession,
} from '@/types'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function asBoolean(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback
}

export async function downloadText(filename: string, content: string, mime = 'text/plain'): Promise<void> {
  if (typeof navigator !== 'undefined' && 'share' in navigator && 'canShare' in navigator) {
    const file = new File([content], filename, { type: `${mime};charset=utf-8` })
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: filename })
        return
      } catch (error) {
        if ((error as Error)?.name !== 'AbortError') throw error
        return
      }
    }
  }
  const blob = new Blob([content], { type: `${mime};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  let fieldStarted = false
  const input = text.replace(/^\uFEFF/, '')

  for (let i = 0; i < input.length; i++) {
    const char = input[i]
    if (inQuotes) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += char
      }
    } else if (char === '"' && !fieldStarted) {
      inQuotes = true
      fieldStarted = true
    } else if (char === ',') {
      row.push(field)
      field = ''
      fieldStarted = false
    } else if (char === '\n') {
      row.push(field.replace(/\r$/, ''))
      if (row.some((cell) => cell.trim())) rows.push(row)
      row = []
      field = ''
      fieldStarted = false
    } else {
      if (char !== '\r') field += char
      fieldStarted = true
    }
  }
  if (inQuotes) throw new Error('Malformed CSV: unclosed quote')
  if (field.length || row.length) {
    row.push(field.replace(/\r$/, ''))
    if (row.some((cell) => cell.trim())) rows.push(row)
  }
  return rows
}

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`
}

export function toCsv(rows: string[][]): string {
  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
}

export function exportDeckCsv(_deck: Deck, cards: Flashcard[]): string {
  return toCsv([
    ['front', 'back', 'tags'],
    ...cards.map((card) => [card.front, card.back, card.tags.join('; ')]),
  ])
}

export interface ParsedCsvCard {
  front: string
  back: string
  tags: string[]
}

export function parseCardsCsv(text: string): ParsedCsvCard[] {
  const rows = parseCsv(text)
  if (!rows.length) throw new Error('CSV file is empty')
  const header = rows[0].map((cell) => cell.trim().toLowerCase())
  const frontIndex = header.indexOf('front')
  const backIndex = header.indexOf('back')
  const tagIndex = header.indexOf('tags')
  if (frontIndex < 0 || backIndex < 0) {
    throw new Error('CSV must include "front" and "back" columns')
  }
  return rows.slice(1)
    .map((row) => {
      const front = (row[frontIndex] ?? '').trim()
      const back = (row[backIndex] ?? '').trim()
      if (!front || !back) return null
      const tags = (row[tagIndex] ?? '')
        .split(/[;|]/)
        .map((tag) => tag.trim().toLowerCase())
        .filter(Boolean)
      return { front, back, tags }
    })
    .filter((card): card is ParsedCsvCard => card !== null)
}

export async function importCardsCsv(deckId: string, text: string): Promise<ImportResult> {
  const parsed = parseCardsCsv(text)
  const existing = await cardsRepo.byDeck(deckId)
  const existingKeys = new Set(existing.map((card) => `${card.front.toLowerCase()}\u0000${card.back.toLowerCase()}`))
  const seen = new Set<string>()
  const unique = parsed.filter((card) => {
    const key = `${card.front.toLowerCase()}\u0000${card.back.toLowerCase()}`
    if (existingKeys.has(key) || seen.has(key)) return false
    seen.add(key)
    return true
  })
  const added = await cardsRepo.createMany(unique.map((card) => ({ deckId, ...card })))
  return { decks: 0, cards: added, skipped: parsed.length - added }
}

export async function createBackup(): Promise<BackupFile> {
  const [categories, decks, cards, reviewLogs, sessions, settings] = await Promise.all([
    db.categories.toArray(),
    db.decks.toArray(),
    db.cards.toArray(),
    db.reviewLogs.toArray(),
    db.sessions.toArray(),
    db.settings.get('settings'),
  ])
  return {
    format: 'memorii-backup',
    version: 1,
    exportedAt: Date.now(),
    categories,
    decks,
    cards,
    reviewLogs,
    sessions,
    settings: settings ?? null,
  }
}

function normalizeCategory(value: unknown): Category {
  if (!isRecord(value)) throw new Error('Invalid category in backup')
  return {
    id: asString(value.id, createId('cat')),
    name: asString(value.name, 'Untitled'),
    color: asString(value.color, '#647a70'),
    createdAt: asNumber(value.createdAt, Date.now()),
  }
}

function normalizeSrs(value: Record<string, unknown>) {
  const state = Math.floor(asNumber(value.state, 0))
  return {
    dueAt: asNumber(value.dueAt, Date.now()),
    stability: asNumber(value.stability),
    stabilityFast: typeof value.stabilityFast === 'number' ? value.stabilityFast : asNumber(value.stability),
    difficulty: asNumber(value.difficulty),
    scheduledDays: asNumber(value.scheduledDays),
    reps: asNumber(value.reps),
    lapses: asNumber(value.lapses),
    state: Math.min(3, Math.max(0, state)),
    lastReviewAt: typeof value.lastReviewAt === 'number' ? value.lastReviewAt : null,
    learningStep: asNumber(value.learningStep),
    scheduleStatus: asString(value.scheduleStatus, 'new'),
  }
}

function normalizeDeck(value: unknown): Deck {
  if (!isRecord(value)) throw new Error('Invalid deck in backup')
  return {
    id: asString(value.id, createId('deck')),
    title: asString(value.title, 'Untitled deck'),
    description: asString(value.description),
    categoryId: typeof value.categoryId === 'string' ? value.categoryId : null,
    color: asString(value.color, '#647a70'),
    icon: asString(value.icon, 'layers'),
    createdAt: asNumber(value.createdAt, Date.now()),
    updatedAt: asNumber(value.updatedAt, Date.now()),
    lastStudiedAt: typeof value.lastStudiedAt === 'number' ? value.lastStudiedAt : null,
    isFavorite: asBoolean(value.isFavorite),
    isArchived: asBoolean(value.isArchived),
    sourceCreator: typeof value.sourceCreator === 'string' ? value.sourceCreator : null,
    sourceShareId: typeof value.sourceShareId === 'string' ? value.sourceShareId : null,
  }
}

function normalizeCard(value: unknown): Flashcard {
  if (!isRecord(value)) throw new Error('Invalid card in backup')
  if (!asString(value.front) || !asString(value.back)) throw new Error('Backup contains an empty card')
  return {
    id: asString(value.id, createId('card')),
    deckId: asString(value.deckId),
    front: asString(value.front),
    back: asString(value.back),
    tags: Array.isArray(value.tags) ? value.tags.filter((tag): tag is string => typeof tag === 'string') : [],
    createdAt: asNumber(value.createdAt, Date.now()),
    updatedAt: asNumber(value.updatedAt, Date.now()),
    ...normalizeSrs(value),
  }
}

function normalizeLog(value: unknown): ReviewLog {
  if (!isRecord(value)) throw new Error('Invalid review log in backup')
  return {
    id: asString(value.id, createId('log')),
    cardId: asString(value.cardId),
    deckId: asString(value.deckId),
    rating: ([1, 2, 3, 4].includes(asNumber(value.rating)) ? asNumber(value.rating) : 3) as ReviewLog['rating'],
    reviewedAt: asNumber(value.reviewedAt, Date.now()),
    previousDueAt: asNumber(value.previousDueAt),
    nextDueAt: asNumber(value.nextDueAt),
    reviewDurationMs: asNumber(value.reviewDurationMs),
    previousState: asNumber(value.previousState),
    nextState: asNumber(value.nextState),
    previousDifficulty: asNumber(value.previousDifficulty),
    nextDifficulty: asNumber(value.nextDifficulty),
    previousStability: asNumber(value.previousStability),
    nextStability: asNumber(value.nextStability),
    previousCard: isRecord(value.previousCard) ? normalizeSrs(value.previousCard) : normalizeSrs(value),
    nextCard: isRecord(value.nextCard) ? normalizeSrs(value.nextCard) : normalizeSrs(value),
  }
}

function normalizeSession(value: unknown): StudySession {
  if (!isRecord(value)) throw new Error('Invalid study session in backup')
  return {
    id: asString(value.id, createId('session')),
    deckId: asString(value.deckId),
    startedAt: asNumber(value.startedAt, Date.now()),
    completedAt: typeof value.completedAt === 'number' ? value.completedAt : null,
    cardsReviewed: asNumber(value.cardsReviewed),
    correctCount: asNumber(value.correctCount),
    againCount: asNumber(value.againCount),
    hardCount: asNumber(value.hardCount),
    goodCount: asNumber(value.goodCount),
    easyCount: asNumber(value.easyCount),
    durationMs: asNumber(value.durationMs),
  }
}

export function parseBackup(text: string): BackupFile {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('Invalid JSON file')
  }
  if (!isRecord(data) || data.format !== 'memorii-backup' || data.version !== 1) {
    throw new Error('This is not a Memorii backup file')
  }
  const array = (key: string) => (Array.isArray(data[key]) ? data[key] : [])
  const categories = array('categories').map(normalizeCategory)
  const decks = array('decks').map(normalizeDeck)
  const cards = array('cards').map(normalizeCard)
  const reviewLogs = array('reviewLogs').map(normalizeLog)
  const sessions = array('sessions').map(normalizeSession)
  const settings = isRecord(data.settings)
    ? ({
      ...DEFAULT_SETTINGS,
      theme: (['light', 'dark', 'system'].includes(asString(data.settings.theme))
        ? asString(data.settings.theme)
        : 'system') as Settings['theme'],
      dailyGoal: Math.max(1, asNumber(data.settings.dailyGoal, 20)),
      preferredStudyOrder: (['due', 'random', 'newest'].includes(asString(data.settings.preferredStudyOrder))
        ? asString(data.settings.preferredStudyOrder)
        : 'due') as Settings['preferredStudyOrder'],
      swipeGestures: asBoolean(data.settings.swipeGestures, true),
      showIntervals: asBoolean(data.settings.showIntervals, true),
      updatedAt: asNumber(data.settings.updatedAt),
      id: 'settings',
    } satisfies Settings)
    : null

  if (!decks.length && !cards.length) throw new Error('Backup does not contain any decks or cards')

  const seen = new Set<string>()
  const checkUnique = (items: { id: string }[], label: string) => {
    for (const item of items) {
      if (seen.has(item.id)) throw new Error(`Duplicate ${label} id: ${item.id}`)
      seen.add(item.id)
    }
  }
  checkUnique(categories, 'category')
  checkUnique(decks, 'deck')
  checkUnique(cards, 'card')
  checkUnique(reviewLogs, 'review log')
  checkUnique(sessions, 'session')

  const deckIds = new Set(decks.map((deck) => deck.id))
  const cardIds = new Set(cards.map((card) => card.id))
  for (const card of cards) {
    if (!deckIds.has(card.deckId)) throw new Error(`Card ${card.id} references an unknown deck`)
  }
  for (const log of reviewLogs) {
    if (!cardIds.has(log.cardId)) throw new Error(`Review log ${log.id} references an unknown card`)
    if (!deckIds.has(log.deckId)) throw new Error(`Review log ${log.id} references an unknown deck`)
  }
  for (const session of sessions) {
    if (!deckIds.has(session.deckId)) throw new Error(`Session ${session.id} references an unknown deck`)
  }

  return {
    format: 'memorii-backup',
    version: 1,
    exportedAt: asNumber(data.exportedAt, Date.now()),
    categories,
    decks,
    cards,
    reviewLogs,
    sessions,
    settings,
  }
}

export async function restoreBackup(backup: BackupFile, replace: boolean): Promise<ImportResult> {
  if (!replace) {
    const categoryMap = new Map<string, string>()
    const deckMap = new Map<string, string>()
    const cardMap = new Map<string, string>()
    const now = Date.now()

    for (const category of backup.categories) {
      const existing = await db.categories.get(category.id)
      if (existing) {
        categoryMap.set(category.id, existing.id)
      } else {
        const id = createId('cat')
        const copy = { ...category, id }
        await db.categories.add(copy)
        await enqueueLocalChange('categories', id, 'upsert', copy)
        categoryMap.set(category.id, id)
      }
    }
    for (const deck of backup.decks) {
      const id = createId('deck')
      const copy: Deck = {
        ...deck,
        id,
        categoryId: deck.categoryId ? categoryMap.get(deck.categoryId) ?? null : null,
        createdAt: now,
        updatedAt: now,
        lastStudiedAt: null,
        isFavorite: false,
        isArchived: false,
      }
      await db.decks.add(copy)
      await enqueueLocalChange('decks', id, 'upsert', copy)
      deckMap.set(deck.id, id)
    }
    for (const card of backup.cards) {
      const deckId = deckMap.get(card.deckId)
      if (!deckId) continue
      const id = createId('card')
      const copy: Flashcard = {
        ...card,
        id,
        deckId,
        ...createSrsSnapshot(now),
        createdAt: now,
        updatedAt: now,
      }
      await db.cards.add(copy)
      await enqueueLocalChange('flashcards', id, 'upsert', copy)
      cardMap.set(card.id, id)
    }
    for (const log of backup.reviewLogs) {
      const cardId = cardMap.get(log.cardId)
      const deckId = deckMap.get(log.deckId)
      if (!cardId || !deckId) continue
      const id = createId('log')
      const copy = { ...log, id, cardId, deckId }
      await db.reviewLogs.add(copy)
      await enqueueLocalChange('review_logs', id, 'upsert', copy)
    }
    for (const session of backup.sessions) {
      const deckId = deckMap.get(session.deckId)
      if (!deckId) continue
      const id = createId('session')
      const copy = { ...session, id, deckId }
      await db.sessions.add(copy)
      await enqueueLocalChange('study_sessions', id, 'upsert', copy)
    }
    if (backup.settings) {
      await db.settings.put(backup.settings)
      await enqueueLocalChange('user_settings', 'settings', 'upsert', backup.settings)
    }
    return {
      decks: deckMap.size,
      cards: cardMap.size,
      skipped: backup.cards.length - cardMap.size,
    }
  }

  const previous = await Promise.all([
    db.categories.toArray(),
    db.decks.toArray(),
    db.cards.toArray(),
    db.reviewLogs.toArray(),
    db.sessions.toArray(),
  ])
  const activeUserId = getActiveSyncUser()
  const knownVersions = activeUserId
    ? await db.syncVersions.where('userId').equals(activeUserId).toArray()
    : []

  await db.transaction('rw', [db.categories, db.decks, db.cards, db.reviewLogs, db.sessions, db.settings, db.drafts], async () => {
    await db.categories.clear()
    await db.decks.clear()
    await db.cards.clear()
    await db.reviewLogs.clear()
    await db.sessions.clear()
    await db.drafts.clear()

    if (backup.categories.length) await db.categories.bulkPut(backup.categories)
    if (backup.decks.length) await db.decks.bulkPut(backup.decks)
    if (backup.cards.length) await db.cards.bulkPut(backup.cards)
    if (backup.reviewLogs.length) await db.reviewLogs.bulkPut(backup.reviewLogs)
    if (backup.sessions.length) await db.sessions.bulkPut(backup.sessions)
    if (backup.settings) await db.settings.put(backup.settings)
    else await db.settings.put(DEFAULT_SETTINGS)
  })

  if (activeUserId) {
    const represented = new Map<string, Set<string>>([
      ['categories', new Set(backup.categories.map((row) => row.id))],
      ['decks', new Set(backup.decks.map((row) => row.id))],
      ['flashcards', new Set(backup.cards.map((row) => row.id))],
      ['review_logs', new Set(backup.reviewLogs.map((row) => row.id))],
      ['study_sessions', new Set(backup.sessions.map((row) => row.id))],
      ['user_settings', new Set(['settings'])],
    ])
    const knownLocal = new Set<string>()
    const queueOld = async (type: 'review_logs' | 'flashcards' | 'study_sessions' | 'decks' | 'categories', rows: Array<{ id: string }>) => {
      for (const row of rows) {
        knownLocal.add(`${type}:${row.id}`)
        await enqueueLocalChange(type, row.id, 'delete', row)
      }
    }
    await queueOld('review_logs', previous[3])
    await queueOld('flashcards', previous[2])
    await queueOld('study_sessions', previous[4])
    await queueOld('decks', previous[1])
    await queueOld('categories', previous[0])

    for (const version of knownVersions) {
      const key = `${version.entityType}:${version.entityId}`
      if (!knownLocal.has(key) && !represented.get(version.entityType)?.has(version.entityId)) {
        await enqueueLocalChange(version.entityType, version.entityId, 'delete', {})
      }
    }

    for (const row of backup.categories) await enqueueLocalChange('categories', row.id, 'upsert', row)
    for (const row of backup.decks) await enqueueLocalChange('decks', row.id, 'upsert', row)
    for (const row of backup.cards) await enqueueLocalChange('flashcards', row.id, 'upsert', row)
    for (const row of backup.reviewLogs) await enqueueLocalChange('review_logs', row.id, 'upsert', row)
    for (const row of backup.sessions) await enqueueLocalChange('study_sessions', row.id, 'upsert', row)
    await enqueueLocalChange('user_settings', 'settings', 'upsert', backup.settings ?? DEFAULT_SETTINGS)
  }

  return {
    decks: backup.decks.length,
    cards: backup.cards.length,
    skipped: 0,
    logs: backup.reviewLogs.length,
    sessions: backup.sessions.length,
  }
}

export async function createSharedDeck(deckId: string): Promise<SharedDeckFile> {
  const deck = await decksRepo.get(deckId)
  if (!deck) throw new Error('Deck not found')
  const cards = await cardsRepo.byDeck(deckId)
  return {
    format: 'memorii-deck',
    version: 1,
    exportedAt: Date.now(),
    deck,
    cards: cards.map((card) => ({ front: card.front, back: card.back, tags: card.tags })),
  }
}

export function parseSharedDeck(text: string): SharedDeckFile {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('Invalid JSON file')
  }
  if (!isRecord(data) || data.format !== 'memorii-deck' || data.version !== 1 || !isRecord(data.deck)) {
    throw new Error('This is not a shareable Memorii deck')
  }
  const deck = normalizeDeck(data.deck)
  const cards = (Array.isArray(data.cards) ? data.cards : []).map((value) => {
    if (!isRecord(value) || !asString(value.front) || !asString(value.back)) {
      throw new Error('Shared deck contains an invalid card')
    }
    return {
      front: asString(value.front),
      back: asString(value.back),
      tags: Array.isArray(value.tags) ? value.tags.filter((tag): tag is string => typeof tag === 'string') : [],
    }
  })
  if (!cards.length) throw new Error('Shared deck contains no cards')
  return {
    format: 'memorii-deck',
    version: 1,
    exportedAt: asNumber(data.exportedAt, Date.now()),
    deck,
    cards,
  }
}

export async function importSharedDeck(file: SharedDeckFile): Promise<ImportResult> {
  const deck = await decksRepo.create({
    title: file.deck.title,
    description: file.deck.description,
    categoryId: null,
    color: file.deck.color,
    icon: file.deck.icon,
  })
  const added = await cardsRepo.createMany(file.cards.map((card) => ({ deckId: deck.id, ...card })))
  return { decks: 1, cards: added, skipped: file.cards.length - added }
}
