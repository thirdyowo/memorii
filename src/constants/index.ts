import { Layers, BookOpen, Sparkles, Target, FlaskConical, Globe2, Music, Code2 } from 'lucide-react'

export const DECK_COLORS = [
  { name: 'Sage', value: '#647a70' },
  { name: 'Clay', value: '#b07d6b' },
  { name: 'Indigo', value: '#6d7aa6' },
  { name: 'Gold', value: '#b2935f' },
  { name: 'Plum', value: '#8d6f91' },
  { name: 'Teal', value: '#518d8a' },
] as const

export const DECK_ICONS = [
  { name: 'Layers', value: 'layers', icon: Layers },
  { name: 'Book', value: 'book', icon: BookOpen },
  { name: 'Sparkles', value: 'sparkles', icon: Sparkles },
  { name: 'Target', value: 'target', icon: Target },
  { name: 'Science', value: 'science', icon: FlaskConical },
  { name: 'Language', value: 'globe', icon: Globe2 },
  { name: 'Music', value: 'music', icon: Music },
  { name: 'Code', value: 'code', icon: Code2 },
] as const

export const DEFAULT_SETTINGS = {
  id: 'settings' as const,
  theme: 'system' as const,
  dailyGoal: 20,
  preferredStudyOrder: 'due' as const,
  swipeGestures: true,
  showIntervals: true,
  updatedAt: 0,
}

export const RATING_META = {
  1: { label: 'Again', short: 'Again', hint: 'Did not remember', color: '#b4544d' },
  2: { label: 'Hard', short: 'Hard', hint: 'Remembered with difficulty', color: '#b2935f' },
  3: { label: 'Good', short: 'Good', hint: 'Remembered correctly', color: '#647a70' },
  4: { label: 'Easy', short: 'Easy', hint: 'Very easy to remember', color: '#6d7aa6' },
} as const
