import { useState } from 'react'
import { Link } from 'react-router-dom'
import { getSavedLinks, linkPath, removeLink, type SavedLink, type SavedLinkRole } from '../lib/savedLinks'

const GROUPS: { role: SavedLinkRole; heading: string }[] = [
  { role: 'host', heading: 'Hosting' },
  { role: 'player', heading: 'Joined' },
]

function SavedSessions() {
  const [entries, setEntries] = useState<SavedLink[]>(() => getSavedLinks())
  const [copiedLink, setCopiedLink] = useState<string | null>(null)

  if (entries.length === 0) return null

  const handleRemove = (link: string) => {
    removeLink(link)
    setEntries(getSavedLinks())
  }

  const handleCopyJoinLink = async (joinLink: string) => {
    await navigator.clipboard.writeText(joinLink)
    setCopiedLink(joinLink)
    setTimeout(() => setCopiedLink((current) => (current === joinLink ? null : current)), 1500)
  }

  return (
    <div className="mt-12 w-full max-w-sm space-y-6">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">Your sessions</h2>
      {GROUPS.map(({ role, heading }) => {
        const group = entries.filter((entry) => entry.role === role)
        if (group.length === 0) return null
        return (
          <div key={role} className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-wide text-neutral-400">{heading}</p>
            {group.map((entry) => (
              <div
                key={entry.link}
                className="flex items-center gap-2 rounded-2xl border border-neutral-200 bg-white px-4 py-3 shadow-sm"
              >
                <Link to={linkPath(entry.link)} className="min-w-0 flex-1">
                  <p className="truncate font-medium text-neutral-700">{entry.title}</p>
                  <p className="truncate text-sm text-neutral-400">
                    {entry.dateLabel}, {entry.timeLabel}
                  </p>
                </Link>
                {entry.joinLink && (
                  <button
                    onClick={() => handleCopyJoinLink(entry.joinLink!)}
                    className="shrink-0 cursor-pointer rounded-full px-2 py-1 text-xs text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600"
                  >
                    {copiedLink === entry.joinLink ? 'Copied' : 'Copy join link'}
                  </button>
                )}
                <button
                  onClick={() => handleRemove(entry.link)}
                  title="Remove from this browser"
                  aria-label={`Remove ${entry.title}`}
                  className="shrink-0 cursor-pointer rounded-full p-1.5 text-neutral-300 hover:bg-neutral-100 hover:text-neutral-600"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )
      })}
    </div>
  )
}

export default SavedSessions
