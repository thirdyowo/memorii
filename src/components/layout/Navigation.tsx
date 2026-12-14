import { ChartBar, House, Layers, Plus, Settings } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { cn } from '@/lib/cn'

const items = [
  { to: '/', label: 'Home', icon: House, end: true },
  { to: '/decks', label: 'Decks', icon: Layers, end: false },
  { to: '/progress', label: 'Progress', icon: ChartBar, end: false },
  { to: '/settings', label: 'Settings', icon: Settings, end: false },
]

function itemClass({ isActive }: { isActive: boolean }): string {
  return cn(
    'group flex flex-col items-center justify-center gap-1 rounded-control px-2 py-2 text-[11px] font-medium transition-colors',
    isActive ? 'text-accent' : 'text-muted hover:text-ink',
  )
}

export function MobileNav() {
  return (
    <nav aria-label="Primary navigation" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-[var(--header-bg)] px-2 pt-2 pb-safe backdrop-blur-xl">
      <div className="mx-auto flex max-w-lg items-center justify-around">
        {items.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className={itemClass}>
            {({ isActive }) => (
              <>
                <span className={cn('flex h-8 w-12 items-center justify-center rounded-pill transition-colors', isActive && 'bg-accent-soft')}>
                  <Icon size={21} strokeWidth={isActive ? 2.2 : 1.8} />
                </span>
                <span>{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}

export function Sidebar() {
  return (
    <aside className="sticky top-0 hidden h-screen w-[252px] shrink-0 flex-col border-r border-line bg-surface px-5 py-7 md:flex">
      <NavLink to="/" className="flex items-center gap-3 px-2" aria-label="Memorii home">
        <span className="flex h-10 w-10 items-center justify-center rounded-[13px] bg-accent text-[19px] font-bold text-accent-ink">M</span>
        <span className="text-[19px] font-semibold tracking-[-0.02em] text-ink">Memorii</span>
      </NavLink>

      <NavLink
        to="/decks?new=1"
        className="mt-8 flex h-11 items-center justify-center gap-2 rounded-control bg-accent text-sm font-medium text-accent-ink shadow-soft transition hover:opacity-90"
      >
        <Plus size={17} />
        New deck
      </NavLink>

      <nav aria-label="Primary navigation" className="mt-7 space-y-1">
        {items.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) => cn(
              'flex h-11 items-center gap-3 rounded-control px-3 text-sm font-medium transition-colors',
              isActive ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-app hover:text-ink',
            )}
          >
            <Icon size={19} strokeWidth={1.9} />
            {label}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto px-2 text-xs leading-relaxed text-muted">
        <p className="font-medium text-ink">Your study space</p>
        <p className="mt-1">Everything stays on this device.</p>
      </div>
    </aside>
  )
}
