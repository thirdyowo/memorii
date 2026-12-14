import '@fontsource-variable/inter/index.css'
import './index.css'
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { initializeDatabase } from './db/database'

function Root() {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let cancelled = false
    void initializeDatabase()
      .then(() => {
        if (!cancelled) setReady(true)
      })
      .catch((error) => {
        console.error('Could not open local database', error)
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (!ready) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-muted">Opening your local data…</div>
  }

  return (
    <StrictMode>
      <App />
    </StrictMode>
  )
}

createRoot(document.getElementById('root')!).render(<Root />)
