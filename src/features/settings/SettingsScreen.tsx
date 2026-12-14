import { useEffect, useState } from 'react'
import { Cloud, ChevronRight, Download, HardDrive, Monitor, Moon, ShieldCheck, Sun, Wifi, WifiOff } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { SegmentedControl, Input } from '@/components/ui/Field'
import { PageHeader, Panel } from '@/components/ui/Primitives'
import { Toggle } from '@/components/ui/Toggle'
import { settingsRepo } from '@/db/repositories'
import { useAppData } from '@/hooks/useAppData'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { useAuth } from '@/providers/AuthProvider'
import { useTheme } from '@/providers/ThemeProvider'
import { useToast } from '@/providers/ToastProvider'
import { AccountSheet } from './AccountSheet'
import type { StudyOrder, ThemePreference } from '@/types'

export function SettingsScreen() {
  const navigate = useNavigate()
  const { theme, setTheme } = useTheme()
  const { user, configured } = useAuth()
  const { settings, decks, cards, logs } = useAppData()
  const [accountOpen, setAccountOpen] = useState(false)
  const online = useOnlineStatus()
  const { showToast } = useToast()
  const [goalInput, setGoalInput] = useState(String(settings?.dailyGoal ?? 20))

  useEffect(() => {
    if (settings?.dailyGoal != null) setGoalInput(String(settings.dailyGoal))
  }, [settings?.dailyGoal])

  async function updateGoal(value: string) {
    setGoalInput(value)
    const parsed = Number(value)
    if (Number.isFinite(parsed) && parsed >= 1) {
      await settingsRepo.update({ dailyGoal: Math.min(999, Math.round(parsed)) })
    }
  }

  return (
    <div className="space-y-7">
      <PageHeader title="Settings" subtitle="Make Memorii feel like yours." />

      <Panel className="divide-y divide-line">
        <section className="space-y-4 p-5 sm:p-6">
          <div>
            <h2 className="text-[16px] font-semibold text-ink">Appearance</h2>
            <p className="mt-1 text-xs text-muted">Light, dark, or follow your device.</p>
          </div>
          <SegmentedControl
            label="Theme"
            value={theme}
            onChange={(value: ThemePreference) => void setTheme(value).catch(() => showToast('Could not save theme', 'error'))}
            options={[
              { value: 'light', label: 'Light', icon: <Sun size={15} /> },
              { value: 'dark', label: 'Dark', icon: <Moon size={15} /> },
              { value: 'system', label: 'System', icon: <Monitor size={15} /> },
            ]}
          />
        </section>

        <section className="space-y-5 p-5 sm:p-6">
          <div>
            <h2 className="text-[16px] font-semibold text-ink">Study preferences</h2>
            <p className="mt-1 text-xs text-muted">These apply to every new session.</p>
          </div>
          <div className="space-y-2">
            <label htmlFor="daily-goal" className="block text-[13px] font-semibold text-muted">Daily review goal</label>
            <Input
              id="daily-goal"
              type="number"
              min={1}
              max={999}
              value={goalInput}
              onChange={(event) => void updateGoal(event.target.value)}
              className="max-w-32"
            />
          </div>
          <div className="space-y-2">
            <span className="block text-[13px] font-semibold text-muted">Preferred card order</span>
            <SegmentedControl
              label="Preferred card order"
              value={settings?.preferredStudyOrder ?? 'due'}
              onChange={(value: StudyOrder) => void settingsRepo.update({ preferredStudyOrder: value })}
              options={[
                { value: 'due', label: 'Due first' },
                { value: 'random', label: 'Random' },
                { value: 'newest', label: 'Newest' },
              ]}
            />
          </div>
          <Toggle
            label="Swipe gestures"
            description="Swipe left for Again or right for Good while studying."
            checked={settings?.swipeGestures ?? true}
            onChange={(checked) => void settingsRepo.update({ swipeGestures: checked })}
          />
          <Toggle
            label="Show next intervals"
            description="Preview the FSRS interval under each rating button."
            checked={settings?.showIntervals ?? true}
            onChange={(checked) => void settingsRepo.update({ showIntervals: checked })}
          />
        </section>

        <section className="p-5 sm:p-6">
          <button
            type="button"
            onClick={() => setAccountOpen(true)}
            className="flex w-full items-center gap-3 text-left"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-accent-soft text-accent"><Cloud size={19} /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-ink">Account & sync</span>
              <span className="mt-0.5 block truncate text-xs text-muted">
                {user ? `Signed in as ${user.email ?? 'your account'}` : configured ? 'Sign in to move local data to your account' : 'Cloud connection not configured'}
              </span>
            </span>
            <ChevronRight size={18} className="text-muted" />
          </button>
        </section>

        <section className="p-5 sm:p-6">
          <button
            type="button"
            onClick={() => navigate('/data')}
            className="flex w-full items-center gap-3 text-left"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-accent-soft text-accent"><Download size={19} /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-ink">Import & export</span>
              <span className="mt-0.5 block text-xs text-muted">CSV, JSON backup, and shareable decks</span>
            </span>
            <ChevronRight size={18} className="text-muted" />
          </button>
        </section>

        <section className="space-y-3 p-5 sm:p-6">
          <h2 className="text-[16px] font-semibold text-ink">On this device</h2>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-control bg-app py-3">
              <p className="text-lg font-semibold text-ink">{decks.length}</p>
              <p className="text-[11px] text-muted">Decks</p>
            </div>
            <div className="rounded-control bg-app py-3">
              <p className="text-lg font-semibold text-ink">{cards.length}</p>
              <p className="text-[11px] text-muted">Cards</p>
            </div>
            <div className="rounded-control bg-app py-3">
              <p className="text-lg font-semibold text-ink">{logs.length}</p>
              <p className="text-[11px] text-muted">Reviews</p>
            </div>
          </div>
          <p className="flex items-center gap-2 text-xs text-muted">
            <HardDrive size={14} /> This device keeps a local copy for offline use.
          </p>
        </section>
      </Panel>

      <Panel className="space-y-3 p-5 sm:p-6">
        <h2 className="text-[16px] font-semibold text-ink">Install on iPhone</h2>
        <p className="text-sm leading-relaxed text-muted">
          In Safari, tap Share, then <span className="font-medium text-ink">Add to Home Screen</span>. Open the installed app once while online to cache it for offline use.
        </p>
        <p className="flex items-center gap-2 text-xs text-muted">
          {online ? <Wifi size={14} className="text-success" /> : <WifiOff size={14} className="text-danger" />}
          {online ? 'Currently online' : 'Offline — your data is still available'}
        </p>
      </Panel>

      <p className="flex items-center justify-center gap-2 pb-2 text-xs text-muted">
        <ShieldCheck size={14} /> Memorii v1.0 · Private by design
      </p>
      <AccountSheet open={accountOpen} onClose={() => setAccountOpen(false)} />
    </div>
  )
}
