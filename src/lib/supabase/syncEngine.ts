import type { SupabaseClient } from '@supabase/supabase-js'
import Dexie from 'dexie'
import { db } from '@/db/database'
import type { Category, Deck, Flashcard, ReviewLog, Settings, StudySession, SyncConflict, SyncEntityType, SyncQueueItem, SyncVersion } from '@/types'

const versionKey = (entityType: SyncEntityType, entityId: string) => `${entityType}:${entityId}`

function cloudRow(item: SyncQueueItem): Record<string, unknown> {
  const value = item.payload
  const common = { owner_id: item.userId, version: item.baseVersion ?? 1, deleted_at: item.operation === 'delete' ? new Date(item.changedAt).toISOString() : null }
  switch (item.entityType) {
    case 'categories': {
      const row = value as unknown as Category
      return { ...common, id: row.id, name: row.name, color: row.color, created_at: row.createdAt, updated_at: row.createdAt }
    }
    case 'decks': {
      const row = value as unknown as Deck
      return {
        ...common, id: row.id, title: row.title, description: row.description, category_id: row.categoryId,
        color: row.color, icon: row.icon, created_at: row.createdAt, updated_at: row.updatedAt,
        last_studied_at: row.lastStudiedAt, is_favorite: row.isFavorite, is_archived: row.isArchived,
        source_creator: row.sourceCreator ?? null, source_share_id: row.sourceShareId ?? null,
      }
    }
    case 'flashcards': {
      const row = value as unknown as Flashcard
      return {
        ...common, id: row.id, deck_id: row.deckId, front: row.front, back: row.back, tags: row.tags,
        created_at: row.createdAt, updated_at: row.updatedAt, due_at: row.dueAt,
        stability: row.stability, stability_fast: row.stabilityFast ?? row.stability, difficulty: row.difficulty,
        scheduled_days: row.scheduledDays, reps: row.reps, lapses: row.lapses, state: row.state,
        last_review_at: row.lastReviewAt, learning_step: row.learningStep, schedule_status: row.scheduleStatus,
      }
    }
    case 'review_logs': {
      const row = value as unknown as ReviewLog
      return {
        ...common, id: row.id, card_id: row.cardId, deck_id: row.deckId, rating: row.rating,
        reviewed_at: row.reviewedAt, previous_due_at: row.previousDueAt, next_due_at: row.nextDueAt,
        review_duration_ms: row.reviewDurationMs, previous_state: row.previousState, next_state: row.nextState,
        previous_difficulty: row.previousDifficulty, next_difficulty: row.nextDifficulty,
        previous_stability: row.previousStability, next_stability: row.nextStability,
        previous_card: row.previousCard, next_card: row.nextCard,
      }
    }
    case 'study_sessions': {
      const row = value as unknown as StudySession
      return {
        ...common, id: row.id, deck_id: row.deckId, started_at: row.startedAt, completed_at: row.completedAt,
        cards_reviewed: row.cardsReviewed, correct_count: row.correctCount, again_count: row.againCount,
        hard_count: row.hardCount, good_count: row.goodCount, easy_count: row.easyCount, duration_ms: row.durationMs,
      }
    }
    case 'user_settings': {
      const row = value as unknown as Settings
      return {
        ...common, owner_id: item.userId, theme: row.theme, daily_goal: row.dailyGoal,
        preferred_study_order: row.preferredStudyOrder, swipe_gestures: row.swipeGestures,
        show_intervals: row.showIntervals, updated_at: row.updatedAt,
      }
    }
  }
}

function appRow(entityType: SyncEntityType, raw: Record<string, any>): Record<string, unknown> {
  switch (entityType) {
    case 'categories': return { id: raw.id, name: raw.name, color: raw.color, createdAt: raw.created_at, updatedAt: raw.updated_at }
    case 'decks': return {
      id: raw.id, title: raw.title, description: raw.description, categoryId: raw.category_id, color: raw.color, icon: raw.icon,
      createdAt: raw.created_at, updatedAt: raw.updated_at, lastStudiedAt: raw.last_studied_at,
      isFavorite: raw.is_favorite, isArchived: raw.is_archived,
      sourceCreator: raw.source_creator ?? null, sourceShareId: raw.source_share_id ?? null,
    }
    case 'flashcards': return {
      id: raw.id, deckId: raw.deck_id, front: raw.front, back: raw.back, tags: raw.tags ?? [], createdAt: raw.created_at,
      updatedAt: raw.updated_at, dueAt: raw.due_at, stability: raw.stability, stabilityFast: raw.stability_fast ?? raw.stability,
      difficulty: raw.difficulty, scheduledDays: raw.scheduled_days, reps: raw.reps, lapses: raw.lapses, state: raw.state,
      lastReviewAt: raw.last_review_at, learningStep: raw.learning_step, scheduleStatus: raw.schedule_status,
    }
    case 'review_logs': return {
      id: raw.id, cardId: raw.card_id, deckId: raw.deck_id, rating: raw.rating, reviewedAt: raw.reviewed_at,
      previousDueAt: raw.previous_due_at, nextDueAt: raw.next_due_at, reviewDurationMs: raw.review_duration_ms,
      previousState: raw.previous_state, nextState: raw.next_state, previousDifficulty: raw.previous_difficulty,
      nextDifficulty: raw.next_difficulty, previousStability: raw.previous_stability, nextStability: raw.next_stability,
      previousCard: raw.previous_card, nextCard: raw.next_card,
    }
    case 'study_sessions': return {
      id: raw.id, deckId: raw.deck_id, startedAt: raw.started_at, completedAt: raw.completed_at,
      cardsReviewed: raw.cards_reviewed, correctCount: raw.correct_count, againCount: raw.again_count,
      hardCount: raw.hard_count, goodCount: raw.good_count, easyCount: raw.easy_count, durationMs: raw.duration_ms,
    }
    case 'user_settings': return {
      id: 'settings', theme: raw.theme, dailyGoal: raw.daily_goal, preferredStudyOrder: raw.preferred_study_order,
      swipeGestures: raw.swipe_gestures, showIntervals: raw.show_intervals, updatedAt: raw.updated_at,
    }
  }
}

async function getCloudRow(client: SupabaseClient<any>, item: SyncQueueItem) {
  const table = item.entityType
  const idColumn = item.entityType === 'user_settings' ? 'owner_id' : 'id'
  const idValue = item.entityType === 'user_settings' ? item.userId : item.entityId
  return client.from(table).select('*').eq(idColumn, idValue).eq('owner_id', item.userId).maybeSingle()
}

async function applyLocal(entityType: SyncEntityType, row: Record<string, unknown> | null, id: string) {
  if (entityType === 'user_settings') {
    if (row) await db.settings.put(row as unknown as Settings)
    else await db.settings.delete('settings')
    return
  }
  switch (entityType) {
    case 'categories': row ? await db.categories.put(row as unknown as Category) : await db.categories.delete(id); break
    case 'decks': row ? await db.decks.put(row as unknown as Deck) : await db.decks.delete(id); break
    case 'flashcards': row ? await db.cards.put(row as unknown as Flashcard) : await db.cards.delete(id); break
    case 'review_logs': row ? await db.reviewLogs.put(row as unknown as ReviewLog) : await db.reviewLogs.delete(id); break
    case 'study_sessions': row ? await db.sessions.put(row as unknown as StudySession) : await db.sessions.delete(id); break
  }
}

async function recordVersion(userId: string, entityType: SyncEntityType, entityId: string, version: number, cursor = 0) {
  const id = versionKey(entityType, entityId)
  const existing = await db.syncVersions.get(id)
  const record: SyncVersion = { id, userId, entityType, entityId, version, cursor, updatedAt: Date.now() }
  await db.syncVersions.put(record)
  return existing
}

async function saveConflict(item: SyncQueueItem, remote: Record<string, any> | null, remoteVersion: number, remoteDeleted = false) {
  const conflict: SyncConflict = {
    id: `${item.userId}:${item.entityType}:${item.entityId}`,
    userId: item.userId,
    entityType: item.entityType,
    entityId: item.entityId,
    localPayload: item.payload,
    remotePayload: remote ? appRow(item.entityType, remote) : {},
    remoteVersion,
    remoteDeleted: remoteDeleted || Boolean(remote?.deleted_at),
    createdAt: Date.now(),
  }
  await db.syncConflicts.put(conflict)
  await db.syncQueue.update(item.id, { status: 'conflict', lastError: 'Changed on another device' })
}

function cloudValuesMatch(local: Record<string, unknown>, remote: Record<string, unknown>): boolean {
  const ignored = new Set(['version', 'updated_at'])
  return Object.entries(local).every(([key, value]) => {
    if (ignored.has(key)) return true
    return JSON.stringify(value ?? null) === JSON.stringify(remote[key] ?? null)
  })
}

async function pushOne(client: SupabaseClient<any>, item: SyncQueueItem): Promise<'synced' | 'conflict'> {
  const table = item.entityType
  const idColumn = item.entityType === 'user_settings' ? 'owner_id' : 'id'
  const idValue = item.entityType === 'user_settings' ? item.userId : item.entityId
  const row = cloudRow(item)

  if (item.baseVersion === null) {
    const { data, error } = await client.from(table).insert(row).select('*').maybeSingle()
    if (!error && data) {
      await recordVersion(item.userId, item.entityType, item.entityId, Number(data.version ?? 1))
      await db.syncQueue.delete(item.id)
      return 'synced'
    }
    if (error?.code !== '23505') throw error ?? new Error('Cloud insert returned no record')
  } else {
    const { data, error } = await client.from(table).update(row)
      .eq(idColumn, idValue).eq('owner_id', item.userId).eq('version', item.baseVersion)
      .select('*').maybeSingle()
    if (error) throw error
    if (data) {
      await recordVersion(item.userId, item.entityType, item.entityId, Number(data.version ?? item.baseVersion + 1))
      await db.syncQueue.delete(item.id)
      return 'synced'
    }
  }

  const { data: remote, error: remoteError } = await getCloudRow(client, item)
  if (remoteError) throw remoteError
  if (item.operation === 'delete' && !remote) {
    await recordVersion(item.userId, item.entityType, item.entityId, item.baseVersion ?? 0)
    await db.syncQueue.delete(item.id)
    return 'synced'
  }
  if (remote && cloudValuesMatch(row, remote)) {
    await recordVersion(item.userId, item.entityType, item.entityId, Number(remote.version ?? item.baseVersion ?? 1))
    await db.syncQueue.delete(item.id)
    return 'synced'
  }
  await saveConflict(item, remote, Number(remote?.version ?? 0))
  return 'conflict'
}

async function pushPending(client: SupabaseClient<any>, userId: string, force = false): Promise<{ pushed: number; conflicts: number }> {
  const queue = await db.syncQueue.where('[userId+status]').equals([userId, 'pending']).toArray()
  const upsertOrder: Record<SyncEntityType, number> = {
    categories: 0, decks: 1, flashcards: 2, study_sessions: 3, review_logs: 4, user_settings: 5,
  }
  const deleteOrder: Record<SyncEntityType, number> = {
    review_logs: 0, flashcards: 1, study_sessions: 2, decks: 3, categories: 4, user_settings: 5,
  }
  queue.sort((a, b) => {
    const aOrder = a.operation === 'delete' ? deleteOrder[a.entityType] : upsertOrder[a.entityType]
    const bOrder = b.operation === 'delete' ? deleteOrder[b.entityType] : upsertOrder[b.entityType]
    return aOrder - bOrder || a.changedAt - b.changedAt
  })
  let pushed = 0
  let conflicts = 0
  for (const item of queue) {
    if (!force && item.nextAttemptAt > Date.now()) continue
    try {
      const result = await pushOne(client, item)
      if (result === 'synced') pushed++
      else conflicts++
    } catch (error) {
      const attempts = item.attempts + 1
      const delay = Math.min(24 * 60 * 60_000, 2_000 * 2 ** Math.min(attempts, 15))
      await db.syncQueue.update(item.id, {
        attempts,
        nextAttemptAt: Date.now() + delay,
        lastError: error instanceof Error ? error.message : 'Sync request failed',
      })
      throw error
    }
  }
  return { pushed, conflicts }
}

async function pullChanges(client: SupabaseClient<any>, userId: string): Promise<number> {
  let meta = await db.syncMetadata.get(userId) ?? { id: userId, userId, cursor: 0, lastSyncedAt: null }
  let applied = 0
  for (let page = 0; page < 100; page++) {
    const { data, error } = await client.from('sync_events').select('seq,entity_type,entity_id,version,payload,deleted')
      .eq('owner_id', userId).gt('seq', meta.cursor).order('seq', { ascending: true }).limit(500)
    if (error) throw error
    if (!data?.length) break
    for (const event of data) {
      const entityType = event.entity_type as SyncEntityType
      if (!['categories', 'decks', 'flashcards', 'review_logs', 'study_sessions', 'user_settings'].includes(entityType)) {
        meta.cursor = Number(event.seq)
        continue
      }
      const pending = await db.syncQueue.where('[userId+entityType+entityId]')
        .equals([userId, entityType, String(event.entity_id)])
        .filter((entry) => entry.status === 'pending')
        .first()
      const remote = event.payload as Record<string, any>
      const conflictId = `${userId}:${entityType}:${String(event.entity_id)}`
      const existingConflict = await db.syncConflicts.get(conflictId)
      if (pending) {
        await saveConflict(pending, remote, Number(event.version), Boolean(event.deleted))
      } else if (existingConflict) {
        await db.syncConflicts.update(conflictId, {
          remotePayload: event.deleted ? {} : appRow(entityType, remote),
          remoteVersion: Number(event.version),
          remoteDeleted: Boolean(event.deleted),
          createdAt: Date.now(),
        })
      } else {
        const local = event.deleted ? null : appRow(entityType, remote)
        await applyLocal(entityType, local, String(event.entity_id))
        await recordVersion(userId, entityType, String(event.entity_id), Number(event.version), Number(event.seq))
      }
      meta.cursor = Number(event.seq)
      applied++
    }
    await db.syncMetadata.put(meta)
    if (data.length < 500) break
  }
  const { data: head, error: headError } = await client.from('sync_heads').select('last_seq').eq('owner_id', userId).maybeSingle()
  if (headError) throw headError
  if (head && Number(head.last_seq) === meta.cursor) {
    meta = { ...meta, lastSyncedAt: Date.now() }
  }
  await db.syncMetadata.put(meta)
  return applied
}

const activeRuns = new Map<string, Promise<{ pushed: number; pulled: number; conflicts: number }>>()

export function syncAccount(client: SupabaseClient<any>, userId: string, force = false) {
  const active = activeRuns.get(userId)
  if (active) return active
  const run = (async () => {
    const result = await pushPending(client, userId, force)
    const pulled = await pullChanges(client, userId)
    return { ...result, pulled }
  })().finally(() => activeRuns.delete(userId))
  activeRuns.set(userId, run)
  return run
}

export async function resolveSyncConflict(conflict: SyncConflict, choice: 'local' | 'remote') {
  const queue = await db.syncQueue.where('[userId+entityType+entityId]')
    .equals([conflict.userId, conflict.entityType, conflict.entityId]).toArray()
  const versionId = versionKey(conflict.entityType, conflict.entityId)
  if (choice === 'remote') {
    const payload = !conflict.remoteDeleted && Object.keys(conflict.remotePayload).length ? conflict.remotePayload : null
    await applyLocal(conflict.entityType, payload, conflict.entityId)
    await recordVersion(conflict.userId, conflict.entityType, conflict.entityId, conflict.remoteVersion)
    for (const item of queue) await db.syncQueue.delete(item.id)
  } else {
    const orderedQueue = [...queue].sort((a, b) => a.changedAt - b.changedAt)
    const item = orderedQueue[orderedQueue.length - 1]
    if (!item) throw new Error('Local version is no longer available')
    for (const obsolete of orderedQueue.slice(0, -1)) await db.syncQueue.delete(obsolete.id)
    await db.syncQueue.update(item.id, {
      status: 'pending',
      baseVersion: conflict.remoteVersion || null,
      nextAttemptAt: Date.now(),
      attempts: 0,
      lastError: null,
    })
    const version: SyncVersion = {
      id: versionId,
      userId: conflict.userId,
      entityType: conflict.entityType,
      entityId: conflict.entityId,
      version: conflict.remoteVersion,
      cursor: 0,
      updatedAt: Date.now(),
    }
    await db.syncVersions.put(version)
  }
  await db.syncConflicts.delete(conflict.id)
  window.dispatchEvent(new CustomEvent('memorii:sync-needed'))
}

export async function queuedCount(userId: string): Promise<number> {
  return db.syncQueue.where('[userId+status]').equals([userId, 'pending']).count()
}

export async function conflictsForUser(userId: string): Promise<SyncConflict[]> {
  return db.syncConflicts.where('[userId+createdAt]').between([userId, Dexie.minKey], [userId, Dexie.maxKey]).reverse().toArray()
}
