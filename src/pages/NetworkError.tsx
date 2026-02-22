import { useLocation, useNavigate } from 'react-router-dom'
import { WifiOff, RefreshCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'

export default function NetworkError() {
  const navigate = useNavigate()
  const location = useLocation()

  const returnPath =
    typeof location.state === 'object' &&
    location.state !== null &&
    'from' in location.state &&
    typeof (location.state as { from?: string }).from === 'string'
      ? (location.state as { from: string }).from
      : '/dashboard'

  const handleRetry = () => {
    if (navigator.onLine) {
      navigate(returnPath, { replace: true })
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-10 text-foreground">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,hsl(var(--muted))_0%,transparent_55%)]" />

      <section className="relative w-full max-w-xl rounded-3xl border border-border/80 bg-card/90 p-8 text-center shadow-xl backdrop-blur sm:p-10">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-destructive/10 text-destructive">
          <WifiOff className="h-8 w-8" />
        </div>
        <h1 className="mt-6 text-3xl font-bold text-foreground sm:text-4xl">No internet connection</h1>
        <p className="mx-auto mt-3 max-w-md text-sm text-muted-foreground sm:text-base">
          Please check your network and try again. The app will return automatically when the connection is restored.
        </p>
        <Button onClick={handleRetry} className="mt-8 rounded-full px-7 font-semibold">
          <RefreshCcw />
          Retry connection
        </Button>
      </section>
    </main>
  )
}
