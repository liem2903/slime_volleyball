import axios from 'axios'

/**
 * Turns a failed request into a message that is safe to show the user.
 * The backend sends `{ message }` for handled errors (and `{ errors }` for request-validation
 * failures); 4xx messages describe what the
 * user did wrong, so we show them. 5xx and network failures fall back to a generic message
 * so internal details never reach the UI.
 */
export function getErrorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (!axios.isAxiosError(err)) return fallback
  if (!err.response) return 'Could not reach the server. Check your connection and try again.'

  const { status, data } = err.response
  const raw = data?.message ?? data?.errors
  const message = typeof raw === 'string' ? raw.trim() : ''

  return status < 500 && message ? message : fallback
}

/** Message for a page whose initial data failed to load. */
export function getLoadErrorMessage(err: unknown): string {
  if (axios.isAxiosError(err) && err.response?.status === 404) {
    return "This session doesn't exist. Check the link and try again."
  }
  return getErrorMessage(err, "Something went wrong loading this page. Please try again.")
}
