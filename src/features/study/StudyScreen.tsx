import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, type PanInfo } from 'framer-motion'
import { Check, Shuffle, Sparkles, Undo2, X } from 'lucide-react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Button, IconButton } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { ProgressBar } from '@/components/ui/Primitives'
import { cardsRepo, studyRepo } from '@/db/repositories'
import { useAppData } from '@/hooks/useAppData'
import { formatDateTime, formatInterval } from '@/lib/dates'
import { previewIntervals } from '@/lib/fsrs/scheduler'
import { shuffleArray } from '@/lib/shuffle'
import { cn } from '@/lib/cn'
import { RATING_META } from '@/constants'
import { useToast } from '@/providers/ToastProvider'
import type { Flashcard, Rating, StudySession } from '@/types'

interface UndoEntry {
  logId: string
  rating: Rating
  index: number
}

interface Counts {
  1: number
  2: number
  3: number
  4: number
}

const emptyCounts: Counts = { 1: 0, 2: 0, 3: 0, 4: 0 }

export function StudyScreen() {
  const { deckId = '' } = useParams()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const practiceCardId = searchParams.get('card')
  const allMode = searchParams.get('mode') === 'all' || Boolean(practiceCardId)
  const { decks, settings, isLoading: appLoading } = useAppData()
  const { showToast } = useToast()
  const deck = decks.find((item) => item.id === deckId)

  const [queue, setQueue] = useState<Flashcard[] | null>(null)
  const [index, setIndex] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [session, setSession] = useState<StudySession | null>(null)
  const [history, setHistory] = useState<UndoEntry[]>([])
  const [counts, setCounts] = useState<Counts>(emptyCounts)
  const [done, setDone] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [intervals, setIntervals] = useState<Record<Rating, number>>({ 1: 0, 2: 0, 3: 0, 4: 0 })
  const [restartKey, setRestartKey] = useState(0)
  const [confirmExit, setConfirmExit] = useState(false)
  const [shuffled, setShuffled] = useState(settings?.preferredStudyOrder === 'random')

  const cardShownAt = useRef(Date.now())
  const finishedRef = useRef(false)
  const ratingBusyRef = useRef(false)

  const preferredOrder = settings?.preferredStudyOrder

  useEffect(() => {
    if (appLoading || !preferredOrder) return
    let cancelled = false
    let createdSessionId: string | undefined
    async function load() {
      try {
        setLoading(true)
        let cards: Flashcard[]
        if (practiceCardId) {
          const card = await cardsRepo.get(practiceCardId)
          cards = card && card.deckId === deckId ? [card] : []
        } else if (allMode) {
          cards = await cardsRepo.allForStudy(deckId, preferredOrder)
        } else {
          cards = await cardsRepo.due(deckId, Date.now(), preferredOrder, Number.MAX_SAFE_INTEGER)
          if (preferredOrder === 'random') cards = shuffleArray(cards)
        }
        setShuffled(preferredOrder === 'random')
        if (cancelled) return
        setQueue(cards)
        setIndex(0)
        setDone(cards.length === 0)
        if (cards.length) {
          const started = await studyRepo.startSession(deckId)
          createdSessionId = started.id
          if (cancelled) {
            await studyRepo.abandonSession(started.id)
            return
          }
          finishedRef.current = false
          setSession(started)
        }
        cardShownAt.current = Date.now()
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'Could not start this session')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => {
      cancelled = true
      if (createdSessionId && !finishedRef.current) void studyRepo.abandonSession(createdSessionId)
    }
  }, [deckId, appLoading, preferredOrder, allMode, practiceCardId, restartKey])

  const current = queue?.[index] ?? null
  const total = queue?.length ?? 0
  const reviewed = index

  useEffect(() => {
    if (!current) return
    let cancelled = false
    void previewIntervals(current)
      .then((preview) => {
        if (!cancelled) setIntervals(preview)
      })
      .catch(() => {
        if (!cancelled) setIntervals({ 1: 0, 2: 0, 3: 0, 4: 0 })
      })
    return () => { cancelled = true }
  }, [current?.id])

  const finishSession = useCallback(async () => {
    if (!session) return
    await studyRepo.completeSession(session.id)
    finishedRef.current = true
    setSession((previous) => previous ? { ...previous, completedAt: Date.now() } : previous)
  }, [session])

  const rate = useCallback(async (rating: Rating) => {
    if (ratingBusyRef.current || !current || flipped === false) return
    ratingBusyRef.current = true
    try {
      const duration = Date.now() - cardShownAt.current
      const log = await studyRepo.applyRating(current.id, rating, duration, session?.id)
      setHistory((previous) => [...previous, { logId: log.id, rating, index }])
      setCounts((previous) => ({ ...previous, [rating]: previous[rating] + 1 }))
      setFlipped(false)
      const nextIndex = index + 1
      setIndex(nextIndex)
      cardShownAt.current = Date.now()
      if (settings?.showIntervals !== false) {
        showToast(`Next review in ${formatInterval(log.nextDueAt, log.reviewedAt)}`)
      }
      if (nextIndex >= total) {
        setDone(true)
        await finishSession()
      }
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : 'Could not save review', 'error')
    } finally {
      ratingBusyRef.current = false
    }
  }, [current, flipped, index, total, session?.id, finishSession, settings?.showIntervals, showToast])

  const undo = useCallback(async () => {
    const last = history[history.length - 1]
    if (!last) return
    try {
      await studyRepo.undoReview(last.logId, session?.id)
      setCounts((previous) => ({ ...previous, [last.rating]: Math.max(0, previous[last.rating] - 1) }))
      setHistory((previous) => previous.slice(0, -1))
      setIndex(last.index)
      setFlipped(false)
      setDone(false)
      finishedRef.current = false
      if (session) await studyRepo.reopenSession(session.id)
      cardShownAt.current = Date.now()
      showToast('Rating undone', 'info')
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : 'Could not undo review', 'error')
    }
  }, [history, session, showToast])

  const exit = useCallback(async () => {
    if (session) {
      const hasSavedReviews = Object.values(counts).some((count) => count > 0)
      if (hasSavedReviews) {
        await studyRepo.completeSession(session.id)
      } else {
        await studyRepo.abandonSession(session.id)
      }
    }
    navigate('/decks')
  }, [session, counts, navigate])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (confirmExit) return
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
      if (event.key === 'Escape') {
        event.preventDefault()
        setConfirmExit(true)
        return
      }
      if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault()
        if (!flipped && !done) setFlipped(true)
        return
      }
      if (!flipped || done) return
      if (event.key.toLowerCase() === 'u') {
        event.preventDefault()
        void undo()
        return
      }
      const rating = Number(event.key) as Rating
      if ([1, 2, 3, 4].includes(rating)) {
        event.preventDefault()
        void rate(rating)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [flipped, done, history.length, rate, undo, exit, confirmExit])

  function shuffleRemaining() {
    setQueue((previous) => {
      if (!previous) return previous
      const before = previous.slice(0, index)
      const currentCard = previous[index]
      const after = shuffleArray(previous.slice(index + 1))
      return [...before, currentCard, ...after].filter(Boolean) as Flashcard[]
    })
    setShuffled(true)
    showToast('Remaining cards shuffled', 'info')
  }

  function restart() {
    setQueue(null)
    setIndex(0)
    setFlipped(false)
    setSession(null)
    setHistory([])
    setCounts(emptyCounts)
    setDone(false)
    setError('')
    setLoading(true)
    setIntervals({ 1: 0, 2: 0, 3: 0, 4: 0 })
    setRestartKey((key) => key + 1)
  }

  function onDragEnd(_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) {
    if (!flipped) return
    if (info.offset.x > 110) void rate(3)
    else if (info.offset.x < -110) void rate(1)
  }

  if (loading || !queue) {
    return (
      <div className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-4 bg-app pt-safe">
        <span className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-accent" />
        <p className="text-sm text-muted">Preparing your cards…</p>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
      </div>
    )
  }

  if (error) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-app px-6 pt-safe">
        <div className="text-center">
          <p className="text-lg font-semibold text-ink">Something went wrong</p>
          <p className="mt-2 text-sm text-muted">{error}</p>
          <Button className="mt-6" onClick={() => navigate('/decks')}>Back to decks</Button>
        </div>
      </div>
    )
  }

  const correct = counts[3] + counts[4]
  const percent = reviewed ? Math.round((correct / reviewed) * 100) : 0

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-app pt-safe pb-safe">
      <header className="flex items-center gap-3 px-4 py-3 sm:px-8">
        <IconButton label="Exit study session" onClick={() => setConfirmExit(true)}>
          <X size={20} />
        </IconButton>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-ink">{deck?.title ?? 'Study session'}</p>
          <p className="text-[11px] text-muted">{done ? 'Session complete' : `${index + 1} of ${total}`}</p>
        </div>
        <IconButton label="Shuffle remaining cards" onClick={shuffleRemaining} disabled={done || total < 2}>
          <Shuffle size={19} className={shuffled ? 'text-accent' : ''} />
        </IconButton>
      </header>

      <div className="px-4 pb-2 sm:px-8">
        <ProgressBar value={reviewed} max={total} />
      </div>

      <AnimatePresence mode="wait">
        {done || total === 0 ? (
          <motion.div
            key="done"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="flex flex-1 flex-col items-center justify-center px-6 text-center"
          >
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-accent-soft text-accent">
              <Check size={30} strokeWidth={2.2} />
            </div>
            <h1 className="mt-6 text-[28px] font-semibold tracking-tight text-ink">Session complete</h1>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted">
              {total === 0
                ? allMode
                  ? 'There are no cards in this deck yet.'
                  : 'No cards are due right now, but you can still study any card whenever you like.'
                : `You reviewed ${reviewed} ${reviewed === 1 ? 'card' : 'cards'} and recalled ${percent}% correctly.`}
            </p>

            {total > 0 ? (
              <div className="mt-8 grid w-full max-w-md grid-cols-2 gap-2 sm:grid-cols-4">
                {([1, 2, 3, 4] as Rating[]).map((rating) => (
                  <div key={rating} className="rounded-card border border-line bg-surface p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: RATING_META[rating].color }}>
                      {RATING_META[rating].label}
                    </p>
                    <p className="mt-1 text-xl font-semibold text-ink">{counts[rating]}</p>
                  </div>
                ))}
              </div>
            ) : null}

            {session ? (
              <p className="mt-6 text-xs text-muted">
                Started {formatDateTime(session.startedAt)} · Saved on this device
              </p>
            ) : null}

            <div className="mt-8 flex flex-wrap justify-center gap-2">
              {history.length ? (
                <Button variant="secondary" icon={<Undo2 size={17} />} onClick={() => void undo()}>Undo last rating</Button>
              ) : null}
              <Button variant="secondary" onClick={() => navigate(`/decks/${deckId}/cards`)}>Manage cards</Button>
              {!allMode && deck ? (
                <Button icon={<Sparkles size={17} />} onClick={() => navigate(`/study/${deckId}?mode=all`)}>
                  Study all cards
                </Button>
              ) : total > 0 ? (
                <Button icon={<Sparkles size={17} />} onClick={restart}>Study again</Button>
              ) : null}
            </div>
          </motion.div>
        ) : current ? (
          <motion.div
            key={current.id}
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.98 }}
            transition={{ duration: 0.25 }}
            className="flex min-h-0 flex-1 flex-col px-4 pb-2 sm:px-8"
          >
            <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col" style={{ perspective: 1200 }}>
              <motion.div
                className="relative min-h-[320px] flex-1 sm:min-h-[400px]"
                animate={{ rotateY: flipped ? 180 : 0 }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                style={{ transformStyle: 'preserve-3d' }}
                drag={flipped && settings?.swipeGestures !== false ? 'x' : false}
                dragConstraints={{ left: 0, right: 0 }}
                dragElastic={0.45}
                onDragEnd={onDragEnd}
              >
                <div
                  className="absolute inset-0 flex flex-col rounded-[22px] border border-line bg-surface p-7 shadow-lift sm:p-10"
                  style={{ backfaceVisibility: 'hidden' }}
                >
                  <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">Question</span>
                  <div className="flex flex-1 items-center justify-center overflow-y-auto py-6 no-scrollbar">
                    <p className="whitespace-pre-wrap text-balance text-center text-[24px] font-medium leading-snug tracking-[-0.02em] text-ink sm:text-[34px]">
                      {current.front}
                    </p>
                  </div>
                  {current.tags.length ? (
                    <div className="flex flex-wrap justify-center gap-1.5">
                      {current.tags.map((tag) => (
                        <span key={tag} className="rounded-pill bg-app px-2.5 py-1 text-[11px] text-muted">#{tag}</span>
                      ))}
                    </div>
                  ) : <span />}
                </div>

                <div
                  className="absolute inset-0 flex flex-col rounded-[22px] border border-accent/25 bg-surface p-7 shadow-lift sm:p-10"
                  style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}
                >
                  <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">Answer</span>
                  <div className="flex flex-1 items-center justify-center overflow-y-auto py-6 no-scrollbar">
                    <p className="whitespace-pre-wrap text-balance text-center text-[21px] font-medium leading-snug tracking-[-0.015em] text-ink sm:text-[29px]">
                      {current.back}
                    </p>
                  </div>
                  <span className="text-center text-[11px] text-muted">
                    {settings?.swipeGestures !== false ? 'Swipe left for Again · right for Good' : 'Choose how well you remembered'}
                  </span>
                </div>
              </motion.div>
            </div>

            <div className="mx-auto mt-4 w-full max-w-2xl space-y-3">
              {!flipped ? (
                <Button
                  fullWidth
                  size="lg"
                  onClick={() => setFlipped(true)}
                  className="h-[54px]"
                >
                  Reveal answer <span className="ml-2 rounded border border-white/30 px-1.5 py-0.5 text-[11px] opacity-70">Space</span>
                </Button>
              ) : (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {([1, 2, 3, 4] as Rating[]).map((rating) => (
                    <button
                      key={rating}
                      type="button"
                      onClick={() => void rate(rating)}
                      className={cn(
                        'flex min-h-[62px] flex-col items-center justify-center rounded-control border border-line bg-surface px-2 py-2 text-sm font-semibold transition active:scale-[0.98] sm:min-h-[68px]',
                      )}
                      style={{ color: RATING_META[rating].color }}
                      aria-label={`${RATING_META[rating].label}: ${RATING_META[rating].hint}`}
                    >
                      <span>{RATING_META[rating].label}</span>
                      {settings?.showIntervals !== false ? (
                        <span className="mt-0.5 text-[11px] font-normal text-muted">{formatInterval(Date.now() + intervals[rating], Date.now())}</span>
                      ) : null}
                      <span className="sr-only">Keyboard shortcut {rating}</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between text-xs text-muted">
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<Undo2 size={15} />}
                  disabled={!history.length}
                  onClick={() => void undo()}
                >
                  Undo
                </Button>
                <span className="hidden sm:block">1–4 to rate · U to undo · Esc to exit</span>
                <span>{reviewed} reviewed</span>
              </div>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <ConfirmDialog
        open={confirmExit}
        title="Leave this session?"
        message={reviewed > 0 ? 'Your completed reviews are saved. The unfinished session will be discarded.' : 'No reviews have been saved yet.'}
        confirmLabel="Leave session"
        onClose={() => setConfirmExit(false)}
        onConfirm={() => void exit()}
      />
    </div>
  )
}
