import { createId } from '@/lib/id'
import { db } from '@/db/database'
import type { SyncEntityType, SyncQueueItem } from '@/types'

const ACTIVE_USER_KEY = 'memorii-active-sync-user'

export function setActiveSyncUser(userId: string | null): void {
  try {
    if (userId) localStorage.setItem(ACTIVE_USER_KEY, userId)
    else localStorage.removeItem(ACTIVE_USER_KEY)
  } catch {
    // The local app remains usable when browser storage is restricted.
  }
}

export function getActiveSyncUser(): string | null {
  try {
    return localStorage.getItem(ACTIVE_USER_KEY)
  } catch {
    return null
  }
}

export async function enqueueLocalChange(
  entityType: SyncEntityType,
  entityId: string,
  operation: SyncQueueItem['operation'],
  payload: object,
): Promise<void> {
  const userId = getActiveSyncUser()
  if (!userId) return

  const versionId = `${entityType}:${entityId}`
  const version = await db.syncVersions.get(versionId)
  let now = Date.now()
  await db.transaction('rw', db.syncQueue, async () => {
    const existing = await db.syncQueue.where('[userId+entityType+entityId]')
      .equals([userId, entityType, entityId])
      .filter((item) => item.status === 'pending')
      .first()
    if (existing) {
      now = Math.max(now, existing.changedAt + 1)
      if (existing.baseVersion === null && operation === 'delete') {
        await db.syncQueue.delete(existing.id)
        return
      }
      await db.syncQueue.update(existing.id, {
        operation,
        payload: payload as Record<string, unknown>,
        changedAt: now,
        nextAttemptAt: now,
        lastError: null,
      })
      return
    }
    await db.syncQueue.add({
      id: createId('op'),
      userId,
      entityType,
      entityId,
      operation,
      baseVersion: version?.version ?? null,
      payload: payload as Record<string, unknown>,
      changedAt: now,
      attempts: 0,
      nextAttemptAt: now,
      status: 'pending',
      lastError: null,
    })
  })
  window.dispatchEvent(new CustomEvent('memorii:sync-needed'))
}
