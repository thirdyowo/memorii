import { DefaultScheduler, Rating, State, type Grade } from 'ts-fsrs'
import type { Rating as AppRating, SrsSnapshot } from '@/types'

type Scheduler = Awaited<ReturnType<typeof DefaultScheduler>>

let schedulerPromise: Promise<Scheduler> | null = null

function getScheduler(): Promise<Scheduler> {
  if (!schedulerPromise) {
    schedulerPromise = DefaultScheduler({ version: 'FSRS-6', enableFuzz: false })
  }
  return schedulerPromise
}

export const RATING_TO_FSRS: Record<AppRating, Grade> = {
  1: Rating.Again,
  2: Rating.Hard,
  3: Rating.Good,
  4: Rating.Easy,
}

export const STATE_NAMES: Record<number, string> = {
  [State.New]: 'New',
  [State.Learning]: 'Learning',
  [State.Review]: 'Review',
  [State.Relearning]: 'Relearning',
}

export function createSrsSnapshot(now: number = Date.now()): SrsSnapshot {
  return {
    dueAt: now,
    stability: 0,
    stabilityFast: 0,
    difficulty: 0,
    scheduledDays: 0,
    reps: 0,
    lapses: 0,
    state: State.New,
    lastReviewAt: null,
    learningStep: 0,
    scheduleStatus: 'new',
  }
}

type SchedulerStatus = 'new' | 'learning' | 'review'

function scheduleStatus(state: number): SchedulerStatus {
  switch (state) {
    case State.New: return 'new'
    case State.Review: return 'review'
    case State.Learning:
    case State.Relearning:
    default: return 'learning'
  }
}

function normalizeStatus(status: string, state: number): SchedulerStatus {
  if (status === 'new' || status === 'learning' || status === 'review') return status
  return scheduleStatus(state)
}

function toSchedulerCard(card: SrsSnapshot & { id?: string }) {
  return {
    cardId: card.id ?? 'card',
    dueAt: new Date(card.dueAt),
    stability: card.stability,
    stabilityFast: card.stabilityFast ?? card.stability,
    difficulty: card.difficulty,
    state: card.state as State,
    scheduledDays: card.scheduledDays,
    reps: card.reps,
    lapses: card.lapses,
    lastReviewAt: card.lastReviewAt ? new Date(card.lastReviewAt) : null,
    learningStep: card.learningStep,
    scheduleStatus: normalizeStatus(card.scheduleStatus, card.state),
  }
}

export interface ScheduleResult {
  card: SrsSnapshot
  log: {
    rating: number
    state: number
    stability: number
    difficulty: number
    dueAt: number
    reviewTime: number
    scheduledDays: number
    learningStep: number
  }
}

export async function scheduleReview(
  card: SrsSnapshot & { id?: string },
  rating: AppRating,
  now: number = Date.now(),
): Promise<ScheduleResult> {
  const scheduler = await getScheduler()
  const reviewedAt = new Date(now)
  const result = scheduler.review({
    card: toSchedulerCard(card),
    now: reviewedAt,
    grade: RATING_TO_FSRS[rating],
  })
  const next = result.card
  return {
    card: {
      dueAt: next.dueAt.getTime(),
      stability: next.stability,
      difficulty: next.difficulty,
      scheduledDays: next.scheduledDays,
      reps: next.reps,
      lapses: next.lapses,
      state: next.state,
      lastReviewAt: next.lastReviewAt?.getTime() ?? now,
      learningStep: next.learningStep,
      scheduleStatus: next.scheduleStatus,
    },
    log: {
      rating: result.revlog.rating,
      state: result.revlog.state,
      stability: result.revlog.stability,
      difficulty: result.revlog.difficulty,
      dueAt: result.revlog.dueAt.getTime(),
      reviewTime: result.revlog.reviewTime.getTime(),
      scheduledDays: result.revlog.scheduledDays,
      learningStep: result.revlog.learningStep,
    },
  }
}

export async function previewIntervals(
  card: SrsSnapshot & { id?: string },
  now: number = Date.now(),
): Promise<Record<AppRating, number>> {
  const scheduler = await getScheduler()
  const preview = scheduler.preview({ card: toSchedulerCard(card), now: new Date(now) })
  const result: Record<AppRating, number> = { 1: 0, 2: 0, 3: 0, 4: 0 }
  for (const item of preview) {
    const rating = item.grade as AppRating
    if (rating >= 1 && rating <= 4) result[rating] = item.card.dueAt.getTime() - now
  }
  return result
}

export function isMastered(card: SrsSnapshot): boolean {
  return card.state === State.Review && card.reps >= 2 && card.scheduledDays >= 21
}
