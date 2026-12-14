export type ID = string

export type ThemePreference = 'light' | 'dark' | 'system'
export type StudyOrder = 'due' | 'random' | 'newest'
export type Rating = 1 | 2 | 3 | 4

export interface Settings {
  id: 'settings'
  theme: ThemePreference
  dailyGoal: number
  preferredStudyOrder: StudyOrder
  swipeGestures: boolean
  showIntervals: boolean
  updatedAt: number
}

export interface Category {
  id: ID
  name: string
  color: string
  createdAt: number
}

export interface Deck {
  id: ID
  title: string
  description: string
  categoryId: ID | null
  color: string
  icon: string
  createdAt: number
  updatedAt: number
  lastStudiedAt: number | null
  isFavorite: boolean
  isArchived: boolean
  sourceCreator?: string | null
  sourceShareId?: string | null
}

export interface SrsSnapshot {
  dueAt: number
  stability: number
  stabilityFast?: number
  difficulty: number
  scheduledDays: number
  reps: number
  lapses: number
  state: number
  lastReviewAt: number | null
  learningStep: number
  scheduleStatus: string
}

export interface Flashcard extends SrsSnapshot {
  id: ID
  deckId: ID
  front: string
  back: string
  tags: string[]
  createdAt: number
  updatedAt: number
}

export interface ReviewLog {
  id: ID
  cardId: ID
  deckId: ID
  rating: Rating
  reviewedAt: number
  previousDueAt: number
  nextDueAt: number
  reviewDurationMs: number
  previousState: number
  nextState: number
  previousDifficulty: number
  nextDifficulty: number
  previousStability: number
  nextStability: number
  previousCard: SrsSnapshot
  nextCard: SrsSnapshot
}

export interface StudySession {
  id: ID
  deckId: ID
  startedAt: number
  completedAt: number | null
  cardsReviewed: number
  correctCount: number
  againCount: number
  hardCount: number
  goodCount: number
  easyCount: number
  durationMs: number
}

export interface Draft {
  id: ID
  deckId: ID | null
  front: string
  back: string
  tags: string[]
  updatedAt: number
}

export interface DeckStats {
  deckId: ID
  total: number
  due: number
  newCards: number
  learning: number
  mastered: number
  reviewedThisWeek: number
  lastStudiedAt: number | null
}

export interface BackupFile {
  format: 'memorii-backup'
  version: 1
  exportedAt: number
  categories: Category[]
  decks: Deck[]
  cards: Flashcard[]
  reviewLogs: ReviewLog[]
  sessions: StudySession[]
  settings: Settings | null
}

export interface SharedDeckFile {
  format: 'memorii-deck'
  version: 1
  exportedAt: number
  deck: Deck
  cards: Array<Pick<Flashcard, 'front' | 'back' | 'tags'>>
}

export type SyncEntityType = 'categories' | 'decks' | 'flashcards' | 'review_logs' | 'study_sessions' | 'user_settings'

export interface SyncQueueItem {
  id: string
  userId: string
  entityType: SyncEntityType
  entityId: string
  operation: 'upsert' | 'delete'
  baseVersion: number | null
  payload: Record<string, unknown>
  changedAt: number
  attempts: number
  nextAttemptAt: number
  status: 'pending' | 'conflict'
  lastError: string | null
}

export interface SyncVersion {
  id: string
  userId: string
  entityType: SyncEntityType
  entityId: string
  version: number
  cursor: number
  updatedAt: number
}

export interface SyncConflict {
  id: string
  userId: string
  entityType: SyncEntityType
  entityId: string
  localPayload: Record<string, unknown>
  remotePayload: Record<string, unknown>
  remoteVersion: number
  remoteDeleted: boolean
  createdAt: number
}

export interface SyncMetadata {
  id: string
  userId: string
  cursor: number
  lastSyncedAt: number | null
}

export interface ImportResult {
  decks: number
  cards: number
  skipped: number
  logs?: number
  sessions?: number
}
