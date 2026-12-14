import { db } from '@/db/database'
import type { Category, Deck, Flashcard, ReviewLog, Settings, StudySession, SyncEntityType, SyncVersion } from '@/types'
import type { SupabaseClient } from '@supabase/supabase-js'

const migrationPromises = new Map<string, Promise<void>>()

function deviceId(): string {
  const key = 'memorii-device-id'
  try {
    const existing = localStorage.getItem(key)
    if (existing) return existing
    const id = crypto.randomUUID()
    localStorage.setItem(key, id)
    return id
  } catch {
    return crypto.randomUUID()
  }
}

async function getLocalSnapshot() {
  const [categories, decks, cards, reviewLogs, sessions, settings] = await Promise.all([
    db.categories.toArray(),
    db.decks.toArray(),
    db.cards.toArray(),
    db.reviewLogs.toArray(),
    db.sessions.toArray(),
    db.settings.get('settings'),
  ])
  return { categories, decks, cards, reviewLogs, sessions, settings }
}

function categoryRow(row: Category, ownerId: string) {
  return { id: row.id, owner_id: ownerId, name: row.name, color: row.color, created_at: row.createdAt, updated_at: row.createdAt, version: 1 }
}

function deckRow(row: Deck, ownerId: string) {
  return {
    id: row.id, owner_id: ownerId, title: row.title, description: row.description, category_id: row.categoryId,
    color: row.color, icon: row.icon, created_at: row.createdAt, updated_at: row.updatedAt,
    last_studied_at: row.lastStudiedAt, is_favorite: row.isFavorite, is_archived: row.isArchived,
    source_creator: row.sourceCreator ?? null, source_share_id: row.sourceShareId ?? null, version: 1,
  }
}

function cardRow(row: Flashcard, ownerId: string) {
  return {
    id: row.id, owner_id: ownerId, deck_id: row.deckId, front: row.front, back: row.back, tags: row.tags,
    created_at: row.createdAt, updated_at: row.updatedAt, due_at: row.dueAt, stability: row.stability,
    stability_fast: row.stabilityFast ?? row.stability, difficulty: row.difficulty, scheduled_days: row.scheduledDays,
    reps: row.reps, lapses: row.lapses, state: row.state, last_review_at: row.lastReviewAt,
    learning_step: row.learningStep, schedule_status: row.scheduleStatus, version: 1,
  }
}

function logRow(row: ReviewLog, ownerId: string) {
  return {
    id: row.id, owner_id: ownerId, card_id: row.cardId, deck_id: row.deckId, rating: row.rating,
    reviewed_at: row.reviewedAt, previous_due_at: row.previousDueAt, next_due_at: row.nextDueAt,
    review_duration_ms: row.reviewDurationMs, previous_state: row.previousState, next_state: row.nextState,
    previous_difficulty: row.previousDifficulty, next_difficulty: row.nextDifficulty,
    previous_stability: row.previousStability, next_stability: row.nextStability,
    previous_card: row.previousCard, next_card: row.nextCard, version: 1,
  }
}

function sessionRow(row: StudySession, ownerId: string) {
  return {
    id: row.id, owner_id: ownerId, deck_id: row.deckId, started_at: row.startedAt, completed_at: row.completedAt,
    cards_reviewed: row.cardsReviewed, correct_count: row.correctCount, again_count: row.againCount,
    hard_count: row.hardCount, good_count: row.goodCount, easy_count: row.easyCount,
    duration_ms: row.durationMs, version: 1,
  }
}

function settingsRow(row: Settings, ownerId: string) {
  return {
    owner_id: ownerId, theme: row.theme, daily_goal: row.dailyGoal,
    preferred_study_order: row.preferredStudyOrder, swipe_gestures: row.swipeGestures,
    show_intervals: row.showIntervals, updated_at: row.updatedAt, version: 1,
  }
}

async function upsertRows(client: SupabaseClient<any>, table: string, rows: Record<string, unknown>[], conflict: string) {
  if (!rows.length) return
  const { error } = await client.from(table).upsert(rows, { onConflict: conflict })
  if (error) throw error
}

async function verifyCount(client: SupabaseClient<any>, table: string, ownerId: string, expected: number) {
  const { count, error } = await client.from(table).select('id', { count: 'exact', head: true }).eq('owner_id', ownerId)
  if (error) throw error
  if ((count ?? 0) < expected) throw new Error(`Account migration could not verify ${table}: expected ${expected}, found ${count ?? 0}`)
}

async function migrate(client: SupabaseClient<any>, ownerId: string): Promise<void> {
  const { data: marker, error: markerError } = await client.from('account_migrations').select('owner_id').eq('owner_id', ownerId).maybeSingle()
  if (markerError) throw markerError
  if (marker) return

  const { count: existingDeckCount, error: existingDataError } = await client.from('decks').select('id', { count: 'exact', head: true }).eq('owner_id', ownerId)
  if (existingDataError) throw existingDataError
  if ((existingDeckCount ?? 0) > 0) {
    throw new Error('This account already has cloud decks. Your local library is safe; merge it from a new account or backup before syncing.')
  }

  const snapshotStartedAt = Date.now()
  const local = await getLocalSnapshot()
  const counts = {
    categories: local.categories.length,
    decks: local.decks.length,
    cards: local.cards.length,
    review_logs: local.reviewLogs.length,
    study_sessions: local.sessions.length,
  }

  await upsertRows(client, 'categories', local.categories.map((row) => categoryRow(row, ownerId)), 'owner_id,id')
  await upsertRows(client, 'decks', local.decks.map((row) => deckRow(row, ownerId)), 'owner_id,id')
  await upsertRows(client, 'flashcards', local.cards.map((row) => cardRow(row, ownerId)), 'owner_id,id')
  await upsertRows(client, 'review_logs', local.reviewLogs.map((row) => logRow(row, ownerId)), 'owner_id,id')
  await upsertRows(client, 'study_sessions', local.sessions.map((row) => sessionRow(row, ownerId)), 'owner_id,id')
  if (local.settings) await upsertRows(client, 'user_settings', [settingsRow(local.settings, ownerId)], 'owner_id')

  await Promise.all([
    verifyCount(client, 'categories', ownerId, counts.categories),
    verifyCount(client, 'decks', ownerId, counts.decks),
    verifyCount(client, 'flashcards', ownerId, counts.cards),
    verifyCount(client, 'review_logs', ownerId, counts.review_logs),
    verifyCount(client, 'study_sessions', ownerId, counts.study_sessions),
  ])

  const syncedVersions: SyncVersion[] = []
  const syncedIds = new Set<string>()
  const addVersions = (entityType: SyncEntityType, ids: string[]) => {
    for (const entityId of ids) {
      const id = `${entityType}:${entityId}`
      syncedIds.add(id)
      syncedVersions.push({ id, userId: ownerId, entityType, entityId, version: 1, cursor: 0, updatedAt: Date.now() })
    }
  }
  addVersions('categories', local.categories.map((row) => row.id))
  addVersions('decks', local.decks.map((row) => row.id))
  addVersions('flashcards', local.cards.map((row) => row.id))
  addVersions('review_logs', local.reviewLogs.map((row) => row.id))
  addVersions('study_sessions', local.sessions.map((row) => row.id))
  if (local.settings) addVersions('user_settings', ['settings'])
  if (syncedVersions.length) await db.syncVersions.bulkPut(syncedVersions)
  const pending = await db.syncQueue.where('userId').equals(ownerId).toArray()
  for (const item of pending) {
    if (!syncedIds.has(`${item.entityType}:${item.entityId}`)) continue
    if (item.changedAt <= snapshotStartedAt) await db.syncQueue.delete(item.id)
    else await db.syncQueue.update(item.id, { baseVersion: 1, nextAttemptAt: Date.now() })
  }
  await db.syncMetadata.put({ id: ownerId, userId: ownerId, cursor: 0, lastSyncedAt: null })

  const { error } = await client.from('account_migrations').insert({
    owner_id: ownerId,
    source_device_id: deviceId(),
    counts,
  })
  if (error) throw error
}

export function migrateGuestData(client: SupabaseClient<any>, ownerId: string): Promise<void> {
  const current = migrationPromises.get(ownerId)
  if (current) return current
  const pending = migrate(client, ownerId).finally(() => migrationPromises.delete(ownerId))
  migrationPromises.set(ownerId, pending)
  return pending
}
