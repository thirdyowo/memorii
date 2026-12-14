import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Button } from '@/components/ui/Button'
import { Field, Input, Textarea } from '@/components/ui/Field'
import { Sheet } from '@/components/ui/Sheet'
import { db } from '@/db/database'
import { cardsRepo, draftsRepo } from '@/db/repositories'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { useToast } from '@/providers/ToastProvider'
import type { Flashcard } from '@/types'

export function CardEditorSheet({
  open,
  onClose,
  card,
  defaultDeckId,
  onSaved,
}: {
  open: boolean
  onClose: () => void
  card?: Flashcard | null
  defaultDeckId?: string
  onSaved?: () => void
}) {
  const { showToast } = useToast()
  const decks = useLiveQuery(() => db.decks.toArray(), [], [])
  const activeDecks = useMemo(() => decks.filter((deck) => !deck.isArchived), [decks])
  const [front, setFront] = useState('')
  const [back, setBack] = useState('')
  const [tags, setTags] = useState('')
  const [deckId, setDeckId] = useState(defaultDeckId ?? activeDecks[0]?.id ?? '')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const draftId = card?.id ?? `new:${defaultDeckId ?? 'none'}`
  const draftSnapshot = useDebouncedValue({ front, back, tags, deckId }, 600)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    async function load() {
      if (card) {
        if (cancelled) return
        setFront(card.front)
        setBack(card.back)
        setTags(card.tags.join(', '))
        setDeckId(card.deckId)
        return
      }
      const draft = await draftsRepo.get(draftId)
      if (cancelled) return
      setFront(draft?.front ?? '')
      setBack(draft?.back ?? '')
      setTags(draft?.tags.join(', ') ?? '')
      setDeckId(draft?.deckId && decks.some((item) => item.id === draft.deckId) ? draft.deckId : (defaultDeckId ?? activeDecks[0]?.id ?? ''))
    }
    void load()
    return () => { cancelled = true }
  }, [open, card, draftId, defaultDeckId])

  useEffect(() => {
    if (open && !card && !deckId && activeDecks.length) setDeckId(activeDecks[0].id)
  }, [open, card, deckId, activeDecks])

  useEffect(() => {
    if (!open || card) return
    if (!draftSnapshot.front && !draftSnapshot.back && !draftSnapshot.tags) return
    void draftsRepo.save({
      id: draftId,
      deckId: draftSnapshot.deckId || null,
      front: draftSnapshot.front,
      back: draftSnapshot.back,
      tags: draftSnapshot.tags.split(',').map((tag) => tag.trim()).filter(Boolean),
      updatedAt: Date.now(),
    })
  }, [draftSnapshot, open, card, draftId])

  async function save(keepOpen = false) {
    if (!front.trim() || !back.trim()) {
      setError('Add text to both sides of the card.')
      return
    }
    if (!deckId) {
      setError('Create a deck first.')
      return
    }
    setSaving(true)
    try {
      const tagList = tags.split(',').map((tag) => tag.trim()).filter(Boolean)
      if (card) {
        await cardsRepo.update(card.id, { front, back, tags: tagList, deckId })
        showToast('Card updated')
      } else {
        await cardsRepo.create({ deckId, front, back, tags: tagList })
        showToast('Card added')
      }
      await draftsRepo.remove(draftId)
      onSaved?.()
      setError('')
      if (keepOpen) {
        setFront('')
        setBack('')
        setTags('')
      } else {
        onClose()
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save card')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={card ? 'Edit card' : 'New flashcard'}
      description={card ? 'Small edits are saved when you tap Save.' : 'Write what you want to recall, then what it means.'}
      wide
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Done</Button>
          {!card ? (
            <Button variant="soft" disabled={saving} onClick={() => save(true)}>Save & add another</Button>
          ) : null}
          <Button disabled={saving} onClick={() => save(false)}>{saving ? 'Saving…' : 'Save card'}</Button>
        </div>
      }
    >
      <div className="space-y-5">
        {!activeDecks.length ? (
          <p className="rounded-control bg-danger/10 px-4 py-3 text-sm text-danger">Create a deck before adding cards.</p>
        ) : null}
        <Field label="Deck" htmlFor="card-deck">
          <select
            id="card-deck"
            value={deckId}
            onChange={(event) => setDeckId(event.target.value)}
            className="h-12 w-full rounded-control border border-line bg-surface px-4 text-[15px] text-ink"
          >
            {activeDecks.map((deck) => <option key={deck.id} value={deck.id}>{deck.title}</option>)}
          </select>
        </Field>
        <Field label="Front" htmlFor="card-front" error={error} hint="The question, prompt, or word.">
          <Textarea
            id="card-front"
            value={front}
            onChange={(event) => { setFront(event.target.value); setError('') }}
            placeholder="What do you want to remember?"
            autoFocus
            className="min-h-24"
          />
        </Field>
        <Field label="Back" htmlFor="card-back" hint="The answer. Multiline is fine.">
          <Textarea
            id="card-back"
            value={back}
            onChange={(event) => { setBack(event.target.value); setError('') }}
            placeholder="The answer or explanation"
            className="min-h-32"
          />
        </Field>
        <Field label="Tags" htmlFor="card-tags" hint="Comma separated — optional.">
          <Input
            id="card-tags"
            value={tags}
            onChange={(event) => setTags(event.target.value)}
            placeholder="vocabulary, chapter 1"
          />
        </Field>
        {!card && (front || back) ? <p className="text-xs text-muted">Draft saved locally.</p> : null}
      </div>
    </Sheet>
  )
}
