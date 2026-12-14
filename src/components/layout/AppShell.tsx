import { motion } from 'framer-motion'
import type { ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { MobileNav, Sidebar } from './Navigation'

export function AppShell({ children }: { children: ReactNode }) {
  const isDesktop = useMediaQuery('(min-width: 768px)')
  const location = useLocation()

  if (isDesktop) {
    return (
      <div className="flex min-h-screen bg-app">
        <Sidebar />
        <main className="min-w-0 flex-1">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="mx-auto w-full max-w-[1120px] px-8 py-10"
          >
            {children}
          </motion.div>
        </main>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-app pt-safe">
      <main className="px-4 pb-[104px] pt-5">
        <motion.div
          key={location.pathname}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
        >
          {children}
        </motion.div>
      </main>
      <MobileNav />
    </div>
  )
}
