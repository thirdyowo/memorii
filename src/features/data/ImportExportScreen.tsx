import { useMemo, useRef, useState, type ChangeEvent } from 'react'
import { ArrowLeft, Download, FileJson, FileSpreadsheet, Upload } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, IconButton } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { SegmentedControl } from '@/components/ui/Field'
import { PageHeader, Panel } from '@/components/ui/Primitives'
import { useAppData } from '@/hooks/useAppData'
import {
  createBackup,
  createSharedDeck,
  downloadText,
  exportDeckCsv,
  importCardsCsv,
  importSharedDeck,
  parseBackup,
  parseSharedDeck,
  restoreBackup,
} from '@/lib/importExport'
import { useToast } from '@/providers/ToastProvider'
import type { BackupFile } from '@/types'

function deckSlug(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'deck'
}

function timestamp(): string {
  return new Date().toISOString().slice(0, 10)
}

export function ImportExportScreen() {
  const navigate = useNavigate()
  const { decks, cards } = useAppData()
  const [searchParams] = useSearchParams()
  const activeDecks = useMemo(() => decks.filter((deck) => !deck.isArchived), [decks])
  const [deckId, setDeckId] = useState(searchParams.get('deck') ?? activeDecks[0]?.id ?? '')
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge')
  const [pendingBackup, setPendingBackup] = useState<BackupFile | null>(null)
  const [busy, setBusy] = useState(false)
  const csvInput = useRef<HTMLInputElement>(null)
  const backupInput = useRef<HTMLInputElement>(null)
  const sharedInput = useRef<HTMLInputElement>(null)
  const { showToast } = useToast()

  const selectedDeck = activeDecks.find((deck) => deck.id === deckId) ?? activeDecks[0]

  async function readFile(event: ChangeEvent<HTMLInputElement>): Promise<string> {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) throw new Error('No file selected')
    if (file.size > 20 * 1024 * 1024) throw new Error('File is too large (20 MB limit)')
    return file.text()
  }

  async function handleCsvImport(event: ChangeEvent<HTMLInputElement>) {
    try {
      setBusy(true)
      if (!selectedDeck) throw new Error('Create a deck first')
      const text = await readFile(event)
      const result = await importCardsCsv(selectedDeck.id, text)
      showToast(`Imported ${result.cards} cards${result.skipped ? ` · ${result.skipped} skipped` : ''}`)
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : 'Could not import CSV', 'error')
    } finally {
      setBusy(false)
    }
  }

  async function handleBackupFile(event: ChangeEvent<HTMLInputElement>) {
    try {
      setBusy(true)
      const text = await readFile(event)
      const backup = parseBackup(text)
      if (restoreMode === 'replace') {
        setPendingBackup(backup)
      } else {
        const result = await restoreBackup(backup, false)
        showToast(`Merged ${result.decks} decks and ${result.cards} cards`)
      }
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : 'Could not restore backup', 'error')
    } finally {
      setBusy(false)
    }
  }

  async function handleSharedFile(event: ChangeEvent<HTMLInputElement>) {
    try {
      setBusy(true)
      const text = await readFile(event)
      const shared = parseSharedDeck(text)
      const result = await importSharedDeck(shared)
      showToast(`Imported deck with ${result.cards} cards`)
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : 'Could not import shared deck', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <IconButton label="Back to settings" onClick={() => navigate('/settings')}>
          <ArrowLeft size={20} />
        </IconButton>
        <span className="text-sm text-muted">Settings</span>
      </div>

      <PageHeader title="Import & export" subtitle="Your data stays yours. Move it whenever you like." />

      <Panel className="space-y-4 p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-accent-soft text-accent"><FileSpreadsheet size={19} /></span>
          <div>
            <h2 className="text-[16px] font-semibold text-ink">CSV</h2>
            <p className="mt-0.5 text-xs text-muted">Simple front / back / tags columns.</p>
          </div>
        </div>
        <select
          aria-label="Deck for CSV import and export"
          value={selectedDeck?.id ?? ''}
          onChange={(event) => setDeckId(event.target.value)}
          className="h-11 w-full rounded-control border border-line bg-surface px-3 text-sm text-ink"
        >
          {activeDecks.map((deck) => <option key={deck.id} value={deck.id}>{deck.title}</option>)}
        </select>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            icon={<Download size={17} />}
            disabled={!selectedDeck}
            onClick={() => {
              if (!selectedDeck) return
              const deckCards = cards.filter((card) => card.deckId === selectedDeck.id)
              downloadText(`${deckSlug(selectedDeck.title)}-${timestamp()}.csv`, exportDeckCsv(selectedDeck, deckCards), 'text/csv')
              showToast('CSV exported')
            }}
          >
            Export deck
          </Button>
          <Button icon={<Upload size={17} />} disabled={!selectedDeck || busy} onClick={() => csvInput.current?.click()}>
            Import into deck
          </Button>
          <input ref={csvInput} type="file" accept=".csv,text/csv" className="hidden" onChange={(event) => void handleCsvImport(event)} />
        </div>
      </Panel>

      <Panel className="space-y-4 p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-accent-soft text-accent"><FileJson size={19} /></span>
          <div>
            <h2 className="text-[16px] font-semibold text-ink">Full backup</h2>
            <p className="mt-0.5 text-xs text-muted">Everything: decks, cards, review history, and settings.</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            icon={<Download size={17} />}
            onClick={async () => {
              try {
                const backup = await createBackup()
                downloadText(`memorii-backup-${timestamp()}.json`, JSON.stringify(backup, null, 2), 'application/json')
                showToast('Backup downloaded')
              } catch {
                showToast('Could not create backup', 'error')
              }
            }}
          >
            Download backup
          </Button>
        </div>
        <div className="space-y-3 rounded-control bg-app p-4">
          <span className="block text-[13px] font-semibold text-muted">Restore mode</span>
          <SegmentedControl
            label="Restore mode"
            value={restoreMode}
            onChange={setRestoreMode}
            options={[
              { value: 'merge', label: 'Merge copy' },
              { value: 'replace', label: 'Replace all' },
            ]}
          />
          <p className="text-xs leading-relaxed text-muted">
            Merge creates new decks with fresh scheduling. Replace restores the backup exactly and removes current data.
          </p>
          <Button icon={<Upload size={17} />} disabled={busy} onClick={() => backupInput.current?.click()}>
            Choose backup file
          </Button>
          <input ref={backupInput} type="file" accept=".json,application/json" className="hidden" onChange={(event) => void handleBackupFile(event)} />
        </div>
      </Panel>

      <Panel className="space-y-4 p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-accent-soft text-accent"><Download size={19} /></span>
          <div>
            <h2 className="text-[16px] font-semibold text-ink">Shareable deck</h2>
            <p className="mt-0.5 text-xs text-muted">Send one deck to another person — no account needed.</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            icon={<Download size={17} />}
            disabled={!selectedDeck}
            onClick={async () => {
              if (!selectedDeck) return
              try {
                const shared = await createSharedDeck(selectedDeck.id)
                downloadText(`${deckSlug(selectedDeck.title)}.memorii.json`, JSON.stringify(shared, null, 2), 'application/json')
                showToast('Shareable deck downloaded')
              } catch (cause) {
                showToast(cause instanceof Error ? cause.message : 'Could not share deck', 'error')
              }
            }}
          >
            Export deck file
          </Button>
          <Button icon={<Upload size={17} />} disabled={busy} onClick={() => sharedInput.current?.click()}>
            Import deck file
          </Button>
          <input ref={sharedInput} type="file" accept=".json,application/json" className="hidden" onChange={(event) => void handleSharedFile(event)} />
        </div>
      </Panel>

      <ConfirmDialog
        open={Boolean(pendingBackup)}
        title="Replace all your data?"
        message="This removes every deck, card, and review currently on this device before restoring the backup. Download a fresh backup first if you are unsure."
        confirmLabel="Replace data"
        destructive
        onClose={() => setPendingBackup(null)}
        onConfirm={async () => {
          if (!pendingBackup) return
          try {
            const result = await restoreBackup(pendingBackup, true)
            showToast(`Restored ${result.decks} decks and ${result.cards} cards`)
          } catch (cause) {
            showToast(cause instanceof Error ? cause.message : 'Could not restore backup', 'error')
          } finally {
            setPendingBackup(null)
          }
        }}
      />
    </div>
  )
}
