import { Link } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-10 text-foreground">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,hsl(var(--muted))_0%,transparent_55%)]" />

      <Sparkles className="not-found-star not-found-star-delay-0 absolute left-[14%] top-[20%] h-8 w-8 text-secondary" />
      <Sparkles className="not-found-star not-found-star-delay-1 absolute left-[22%] top-[16%] h-5 w-5 text-secondary" />
      <Sparkles className="not-found-star not-found-star-delay-2 absolute right-[20%] top-[32%] h-7 w-7 text-secondary" />

      <section className="relative w-full max-w-xl rounded-3xl border border-border/80 bg-card/90 p-8 text-center shadow-xl backdrop-blur sm:p-10">
        <p className="text-7xl font-black leading-none tracking-tight text-primary sm:text-8xl">404</p>
        <h1 className="mt-5 text-3xl font-bold text-foreground sm:text-4xl">Oops! Page not found</h1>
        <p className="mx-auto mt-3 max-w-md text-sm text-muted-foreground sm:text-base">
          The page you are looking for could not be found. Use the button below to return to your dashboard.
        </p>
        <Button asChild className="mt-8 rounded-full px-7 font-semibold">
          <Link to="/dashboard">Go to Dashboard</Link>
        </Button>
      </section>
    </main>
  );
}
