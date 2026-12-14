import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, Star } from 'lucide-react'
import { Button, IconButton } from '@/components/ui/Button'
import { Field, Input, Textarea } from '@/components/ui/Field'
import { Sheet } from '@/components/ui/Sheet'
import { DECK_COLORS, DECK_ICONS } from '@/constants'
import { categoriesRepo, decksRepo } from '@/db/repositories'
import { cn } from '@/lib/cn'
import { useToast } from '@/providers/ToastProvider'
import type { Deck } from '@/types'

export function DeckFormSheet({
  open,
  onClose,
  deck,
  onSaved,
}: {
  open: boolean
  onClose: () => void
  deck?: Deck | null
  onSaved?: (deck: Deck) => void
}) {
  const { showToast } = useToast()
  const categories = useLiveQuery(() => categoriesRepo.all(), [], [])
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [categoryName, setCategoryName] = useState('')
  const [color, setColor] = useState<string>(DECK_COLORS[0].value)
  const [icon, setIcon] = useState<string>(DECK_ICONS[0].value)
  const [isFavorite, setIsFavorite] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setTitle(deck?.title ?? '')
    setDescription(deck?.description ?? '')
    setCategoryName(deck?.categoryId
      ? categories.find((category) => category.id === deck.categoryId)?.name ?? ''
      : '')
    setColor(deck?.color ?? DECK_COLORS[0].value)
    setIcon(deck?.icon ?? DECK_ICONS[0].value)
    setIsFavorite(deck?.isFavorite ?? false)
    setError('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, deck])

  useEffect(() => {
    if (open && deck?.categoryId) {
      const found = categories.find((category) => category.id === deck.categoryId)
      if (found) setCategoryName(found.name)
    }
  }, [open, deck, categories])

  const categoryNames = useMemo(() => categories.map((category) => category.name), [categories])

  async function handleSave() {
    if (!title.trim()) {
      setError('Give your deck a name.')
      return
    }
    setSaving(true)
    try {
      let categoryId: string | null = null
      if (categoryName.trim()) {
        const category = await categoriesRepo.create(categoryName, color)
        categoryId = category.id
      }
      let saved: Deck
      if (deck) {
        await decksRepo.update(deck.id, {
          title,
          description,
          categoryId,
          color,
          icon,
          isFavorite,
        })
        saved = (await decksRepo.get(deck.id))!
      } else {
        saved = await decksRepo.create({ title, description, categoryId, color, icon })
        if (isFavorite) await decksRepo.toggleFavorite(saved.id)
        saved = (await decksRepo.get(saved.id))!
      }
      showToast(deck ? 'Deck updated' : 'Deck created')
      onSaved?.(saved)
      onClose()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save deck')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={deck ? 'Edit deck' : 'New deck'}
      description={deck ? 'Make this deck your own.' : 'A calm place for a subject you want to remember.'}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving}>{saving ? 'Saving…' : deck ? 'Save changes' : 'Create deck'}</Button>
        </div>
      }
    >
      <div className="space-y-6">
        <Field label="Title" htmlFor="deck-title" error={error}>
          <Input
            id="deck-title"
            value={title}
            onChange={(event) => { setTitle(event.target.value); setError('') }}
            placeholder="e.g. Japanese basics"
            autoFocus
            maxLength={80}
          />
        </Field>

        <Field label="Description" htmlFor="deck-description" hint="Optional — a sentence is enough.">
          <Textarea
            id="deck-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="What will you learn from this deck?"
            className="min-h-20"
            maxLength={240}
          />
        </Field>

        <Field label="Category" htmlFor="deck-category" hint="Type a name to create a new folder.">
          <Input
            id="deck-category"
            list="deck-categories"
            value={categoryName}
            onChange={(event) => setCategoryName(event.target.value)}
            placeholder="No category"
            maxLength={40}
          />
          <datalist id="deck-categories">
            {categoryNames.map((name) => <option key={name} value={name} />)}
          </datalist>
        </Field>

        <div className="space-y-3">
          <span className="block text-[13px] font-semibold text-muted">Accent color</span>
          <div className="flex flex-wrap gap-3">
            {DECK_COLORS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-label={option.name}
                aria-pressed={color === option.value}
                onClick={() => setColor(option.value)}
                className={cn(
                  'flex h-9 w-9 items-center justify-center rounded-full border-2 transition',
                  color === option.value ? 'border-ink' : 'border-transparent',
                )}
                style={{ backgroundColor: option.value }}
              >
                {color === option.value ? <Check size={16} className="text-white" /> : null}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          <span className="block text-[13px] font-semibold text-muted">Icon</span>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
            {DECK_ICONS.map((option) => {
              const Icon = option.icon
              return (
                <IconButton
                  key={option.value}
                  label={option.name}
                  onClick={() => setIcon(option.value)}
                  className={cn('border', icon === option.value ? 'border-accent bg-accent-soft text-accent' : 'border-line text-muted')}
                >
                  <Icon size={19} strokeWidth={1.8} />
                </IconButton>
              )
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsFavorite((value) => !value)}
          className="flex w-full items-center justify-between rounded-control border border-line px-4 py-3 text-sm font-medium text-ink"
        >
          Favorite deck
          <Star size={19} className={isFavorite ? 'fill-current text-accent' : 'text-muted'} />
        </button>
      </div>
    </Sheet>
  )
}
