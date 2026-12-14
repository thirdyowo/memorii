import { useState } from 'react'
import { Archive, Copy, Download, Layers, Pencil, Play, Share2, Star, Trash2 } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Sheet } from '@/components/ui/Sheet'
import { decksRepo } from '@/db/repositories'
import { createSharedDeck, downloadText } from '@/lib/importExport'
import { useToast } from '@/providers/ToastProvider'
import type { Deck } from '@/types'
import { ShareDeckSheet } from './ShareDeckSheet'

interface Action {
  label: string
  icon: typeof Play
  onClick: () => void
  tone?: 'danger'
}

export function DeckMenuSheet({
  deck,
  open,
  onClose,
  onEdit,
  onChanged,
}: {
  deck: Deck | null
  open: boolean
  onClose: () => void
  onEdit: () => void
  onChanged?: () => void
}) {
  const navigate = useNavigate()
  const { showToast } = useToast()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)

  if (!deck) return null

  async function run(action: () => Promise<void> | void) {
    await action()
    onChanged?.()
    onClose()
  }

  const actions: Action[] = [
    { label: 'Study this deck', icon: Play, onClick: () => run(() => navigate(`/study/${deck!.id}`)) },
    { label: 'Manage cards', icon: Layers, onClick: () => run(() => navigate(`/decks/${deck!.id}/cards`)) },
    { label: 'Edit deck', icon: Pencil, onClick: () => run(onEdit) },
    {
      label: deck.isFavorite ? 'Remove from favorites' : 'Add to favorites',
      icon: Star,
      onClick: () => run(async () => {
        await decksRepo.toggleFavorite(deck!.id)
        showToast(deck!.isFavorite ? 'Removed from favorites' : 'Added to favorites')
      }),
    },
    {
      label: deck.isArchived ? 'Unarchive deck' : 'Archive deck',
      icon: Archive,
      onClick: () => run(async () => {
        await decksRepo.toggleArchive(deck!.id)
        showToast(deck!.isArchived ? 'Deck unarchived' : 'Deck archived')
      }),
    },
    {
      label: 'Duplicate deck',
      icon: Copy,
      onClick: () => run(async () => {
        await decksRepo.duplicate(deck!.id)
        showToast('Deck duplicated')
      }),
    },
    {
      label: 'Share with a link or QR',
      icon: Share2,
      onClick: () => {
        setShareOpen(true)
        onClose()
      },
    },
    {
      label: 'Share deck file',
      icon: Download,
      onClick: () => run(async () => {
        try {
          const data = await createSharedDeck(deck!.id)
          const slug = deck!.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'deck'
          downloadText(`${slug}.memorii.json`, JSON.stringify(data, null, 2), 'application/json')
          showToast('Shareable deck file downloaded')
        } catch (error) {
          showToast(error instanceof Error ? error.message : 'Could not export deck', 'error')
        }
      }),
    },
    { label: 'Delete deck', icon: Trash2, tone: 'danger', onClick: () => setConfirmDelete(true) },
  ]

  return (
    <>
      <Sheet open={open} onClose={onClose} title={deck.title} description="Everything you can do with this deck.">
        <div className="space-y-1">
          {actions.map((action) => {
            const Icon = action.icon
            return (
              <button
                key={action.label}
                type="button"
                onClick={action.onClick}
                className={`flex w-full items-center gap-3 rounded-control px-3 py-3 text-left text-sm font-medium transition hover:bg-app ${action.tone === 'danger' ? 'text-danger' : 'text-ink'}`}
              >
                <Icon size={19} strokeWidth={1.8} className="shrink-0" />
                {action.label}
              </button>
            )
          })}
        </div>
      </Sheet>
      <ShareDeckSheet deck={deck} open={shareOpen} onClose={() => setShareOpen(false)} />
      <ConfirmDialog
        open={confirmDelete}
        title="Delete this deck?"
        message={`This permanently removes “${deck.title}”, its cards, and all review history from this device.`}
        confirmLabel="Delete deck"
        destructive
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          await decksRepo.remove(deck.id)
          showToast('Deck deleted')
          onChanged?.()
          onClose()
        }}
      />
    </>
  )
}
