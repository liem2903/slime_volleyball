import { useEffect, useRef } from 'react'

/**
 * Keeps a page's data current while other people (or other tabs) change the session:
 * re-runs `refresh` whenever the tab becomes visible or regains focus, and polls every
 * `intervalMs` while it stays visible. Hidden tabs don't poll.
 *
 * Errors from these background refreshes are swallowed on purpose: the page keeps showing
 * its last good data instead of flipping to an error screen over a transient network blip.
 * The initial load is still the page's own job, so it can show a proper error.
 *
 * `refresh` should drop stale results itself (see each page's `refresh`): a poll that was
 * already in flight when the user acted could otherwise land after the post-action refetch
 * and put the old state back.
 */
export function useLiveRefresh(refresh: () => Promise<unknown>, { intervalMs = 10_000, enabled = true } = {}) {
  // Always call the latest closure without re-subscribing listeners on every render.
  const refreshRef = useRef(refresh)
  refreshRef.current = refresh

  useEffect(() => {
    if (!enabled) return

    const run = () => {
      if (document.visibilityState !== 'visible') return
      refreshRef.current().catch(() => {})
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') run()
    }

    const timer = window.setInterval(run, intervalMs)
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('focus', run)

    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('focus', run)
    }
  }, [intervalMs, enabled])
}
