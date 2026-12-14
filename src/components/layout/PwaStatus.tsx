import { useRegisterSW } from 'virtual:pwa-register/react'
import { RefreshCw, WifiOff } from 'lucide-react'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { Button } from '@/components/ui/Button'
import { useToast } from '@/providers/ToastProvider'
import { useEffect, useRef, useState } from 'react'

export function PwaStatus() {
  const online = useOnlineStatus()
  const { showToast } = useToast()
  const [dismissed, setDismissed] = useState(false)
  const wasOffline = useRef(!online)
  const {
    offlineReady: [offlineReady],
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onOfflineReady() {
      showToast('Memorii is ready to use offline')
    },
    onNeedRefresh() {
      showToast('A new version is available', 'info')
    },
  })

  useEffect(() => {
    if (online) setDismissed(true)
  }, [online])

  useEffect(() => {
    if (online && wasOffline.current) {
      showToast('Back online — your data was saved locally')
    }
    wasOffline.current = !online
  }, [online, showToast])

  if ((!offlineReady && !needRefresh) || dismissed) return null

  return (
    <div className="fixed inset-x-4 bottom-24 z-[60] mx-auto flex max-w-md items-center gap-3 rounded-card border border-line bg-surface px-4 py-3 shadow-lift md:bottom-6">
      {needRefresh ? <RefreshCw size={18} className="text-accent" /> : <WifiOff size={18} className="text-accent" />}
      <p className="flex-1 text-sm text-ink">
        {needRefresh ? 'Update available. Restart to apply it.' : 'App cached and available offline.'}
      </p>
      {needRefresh ? (
        <Button size="sm" onClick={() => updateServiceWorker(true)}>Update</Button>
      ) : (
        <Button size="sm" variant="ghost" onClick={() => setDismissed(true)}>Dismiss</Button>
      )}
    </div>
  )
}
