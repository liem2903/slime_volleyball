// Full-page spinner shown while a page's initial data is loading, so nothing renders half-filled.
function LoadingScreen() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-screen flex-col items-center justify-center gap-4 bg-gradient-to-b from-emerald-50 via-neutral-50 to-neutral-50 px-6"
    >
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-emerald-200 border-t-amber-600" />
      <p className="text-sm font-medium text-neutral-500">Loading session…</p>
    </div>
  )
}

export default LoadingScreen
