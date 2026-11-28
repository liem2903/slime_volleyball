import { convertDateToAbbreviation, convertTimeToMeredian } from '../helpers/sessionHelpers'

// Links are kept only in this browser. There is no email and the server stores
// only token hashes, so this is the user's way back into a session.
const STORAGE_KEY = 'slimeVolleyball.savedLinks.v1'
const DAY_MS = 24 * 60 * 60 * 1000
// 7 days after the session, plus one day of slack for timezone shifts in the date.
const KEEP_AFTER_SESSION_MS = 8 * DAY_MS
// If the session date can't be read, keep the entry this long instead.
const FALLBACK_KEEP_MS = 30 * DAY_MS

export type SavedLinkRole = 'host' | 'player'

export type SavedLink = {
  role: SavedLinkRole
  sessionId: string
  link: string
  joinLink?: string
  title: string
  dateLabel: string
  timeLabel: string
  expiresAt: number
  savedAt: number
}

export type SaveLinkInput = {
  role: SavedLinkRole
  sessionId: string
  link: string
  joinLink?: string
  courtName?: string
  date: string // "YYYY-MM-DD" or an ISO timestamp from the API
  timeStart: string // "HH:MM" or an ISO timestamp from the API
  timeEnd: string
}

function toTimeLabel(time: string): string {
  return /^\d{1,2}:\d{2}$/.test(time)
    ? convertTimeToMeredian(`1970-01-01T${time}`)
    : convertTimeToMeredian(time)
}

/** The path identifies a link, so the same link saved from the backend URL and from the address bar matches. */
export function linkPath(link: string): string {
  try {
    return new URL(link, window.location.origin).pathname
  } catch {
    return link
  }
}

function readRaw(): SavedLink[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function write(entries: SavedLink[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries))
  } catch {
    // Storage full or disabled (e.g. private browsing): saving is best-effort.
  }
}

/** All live entries, newest first. Expired entries are pruned as a side effect. */
export function getSavedLinks(): SavedLink[] {
  const all = readRaw()
  const now = Date.now()
  const live = all.filter((entry) => entry.expiresAt > now)
  if (live.length !== all.length) write(live)
  return live.sort((a, b) => b.savedAt - a.savedAt)
}

/** Add an entry, or update the existing one for the same link. */
export function saveLink(input: SaveLinkInput) {
  const now = Date.now()
  const sessionTime = new Date(input.date).getTime()
  const expiresAt = Number.isNaN(sessionTime) ? now + FALLBACK_KEEP_MS : sessionTime + KEEP_AFTER_SESSION_MS
  if (expiresAt <= now) return

  const entry: SavedLink = {
    role: input.role,
    sessionId: input.sessionId,
    link: input.link,
    joinLink: input.joinLink,
    title: input.courtName?.trim() || 'Volleyball session',
    dateLabel: convertDateToAbbreviation(input.date),
    timeLabel: `${toTimeLabel(input.timeStart)}–${toTimeLabel(input.timeEnd)}`,
    expiresAt,
    savedAt: now,
  }
  const path = linkPath(input.link)
  const others = readRaw().filter((e) => linkPath(e.link) !== path)
  write([...others, entry])
}

export function removeLink(link: string) {
  const path = linkPath(link)
  write(readRaw().filter((e) => linkPath(e.link) !== path))
}
