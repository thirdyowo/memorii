import { lazy, Suspense } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from '@/components/layout/AppShell'
import { PwaStatus } from '@/components/layout/PwaStatus'
import { AuthProvider } from '@/providers/AuthProvider'
import { SyncProvider } from '@/providers/SyncProvider'
import { ThemeProvider } from '@/providers/ThemeProvider'
import { ToastProvider } from '@/providers/ToastProvider'
import { HomeScreen } from '@/features/home/HomeScreen'
import { DecksScreen } from '@/features/decks/DecksScreen'

const DeckCardsScreen = lazy(() => import('@/features/cards/DeckCardsScreen').then((m) => ({ default: m.DeckCardsScreen })))
const StudyScreen = lazy(() => import('@/features/study/StudyScreen').then((m) => ({ default: m.StudyScreen })))
const ProgressScreen = lazy(() => import('@/features/progress/ProgressScreen').then((m) => ({ default: m.ProgressScreen })))
const SettingsScreen = lazy(() => import('@/features/settings/SettingsScreen').then((m) => ({ default: m.SettingsScreen })))
const ImportExportScreen = lazy(() => import('@/features/data/ImportExportScreen').then((m) => ({ default: m.ImportExportScreen })))
const SharedDeckScreen = lazy(() => import('@/features/sharing/SharedDeckScreen').then((m) => ({ default: m.SharedDeckScreen })))

function Loading() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <span className="h-6 w-6 animate-spin rounded-full border-2 border-line border-t-accent" aria-label="Loading" />
    </div>
  )
}

export default function App() {
  return (
    <HashRouter>
      <AuthProvider>
        <ThemeProvider>
          <ToastProvider>
            <SyncProvider>
              <AppShell>
                <Suspense fallback={<Loading />}>
                  <Routes>
                    <Route path="/" element={<HomeScreen />} />
                    <Route path="/decks" element={<DecksScreen />} />
                    <Route path="/decks/:deckId/cards" element={<DeckCardsScreen />} />
                    <Route path="/study/:deckId" element={<StudyScreen />} />
                    <Route path="/progress" element={<ProgressScreen />} />
                    <Route path="/settings" element={<SettingsScreen />} />
                    <Route path="/data" element={<ImportExportScreen />} />
                    <Route path="/share/:token" element={<SharedDeckScreen />} />
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                </Suspense>
              </AppShell>
              <PwaStatus />
            </SyncProvider>
          </ToastProvider>
        </ThemeProvider>
      </AuthProvider>
    </HashRouter>
  )
}
