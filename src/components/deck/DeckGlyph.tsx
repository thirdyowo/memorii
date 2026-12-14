import { DECK_ICONS } from '@/constants'
import { cn } from '@/lib/cn'

export function DeckGlyph({
  icon,
  color,
  size = 'md',
  className,
}: {
  icon: string
  color: string
  size?: 'sm' | 'md' | 'lg'
  className?: string
}) {
  const found = DECK_ICONS.find((item) => item.value === icon) ?? DECK_ICONS[0]
  const Icon = found.icon
  const dimension = size === 'sm' ? 18 : size === 'lg' ? 28 : 22
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-[14px]',
        size === 'sm' ? 'h-9 w-9' : size === 'lg' ? 'h-14 w-14' : 'h-11 w-11',
        className,
      )}
      style={{ backgroundColor: `${color}1f`, color }}
    >
      <Icon size={dimension} strokeWidth={1.8} />
    </span>
  )
}
