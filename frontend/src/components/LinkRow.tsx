import { useState } from 'react'

const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

function LinkRow({ label, value, isPrivate = false }: { label: string; value: string; isPrivate?: boolean }) {
  const [copied, setCopied] = useState(false)

  const handleShare = async () => {
    try {
      await navigator.share({ title: label, url: value })
    } catch {
      // User dismissed the share sheet, or sharing failed: the copy button still works.
    }
  }

  const handleCopy = async () => {
    await navigator.clipboard.writeText(value)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div className="rounded-2xl border border-neutral-200 bg-white px-5 py-4 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-neutral-400">{label}</p>
      <div className="mt-1 flex items-center gap-2">
        <p className="flex-1 truncate font-mono text-sm text-neutral-700">{value}</p>
        {canShare && (
          <button
            onClick={handleShare}
            title="Share or save this link"
            className="shrink-0 cursor-pointer rounded-full p-1.5 text-neutral-400 transition-colors duration-150 hover:bg-neutral-100 hover:text-neutral-600 active:bg-neutral-200"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
              <path d="M13 4.5a2.5 2.5 0 11.702 1.737L6.97 9.604a2.518 2.518 0 010 .792l6.733 3.367a2.5 2.5 0 11-.671 1.341l-6.733-3.367a2.5 2.5 0 110-3.475l6.733-3.367A2.52 2.52 0 0113 4.5z" />
            </svg>
          </button>
        )}
        <button
          onClick={handleCopy}
          title="Copy to clipboard"
          className="shrink-0 cursor-pointer rounded-full p-1.5 text-neutral-400 transition-colors duration-150 hover:bg-neutral-100 hover:text-neutral-600 active:bg-neutral-200"
        >
          {copied ? (
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 text-emerald-500">
              <path fillRule="evenodd" d="M16.704 4.153a.75.75 0 01.143 1.052l-8 10.5a.75.75 0 01-1.127.075l-4.5-4.5a.75.75 0 011.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 011.05-.143z" clipRule="evenodd" />
            </svg>
          ) : (
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
              <path d="M7.5 3.375c0-1.036.84-1.875 1.875-1.875h.375a3.75 3.75 0 013.75 3.75v1.875C13.5 8.16 14.34 9 15.375 9h1.875A3.75 3.75 0 0121 12.75v3.375C21 17.16 20.16 18 19.125 18h-9.75A1.875 1.875 0 017.5 16.125v-12.75z" />
              <path d="M15 5.25a5.23 5.23 0 00-1.279-3.434 9.768 9.768 0 016.963 6.963A5.23 5.23 0 0017.25 7.5h-1.875A.375.375 0 0115 7.125V5.25zM4.875 6H6v10.125A3.375 3.375 0 009.375 19.5H16.5v1.125c0 1.035-.84 1.875-1.875 1.875h-9.75A1.875 1.875 0 013 20.625v-12.75C3 6.84 3.84 6 4.875 6z" />
            </svg>
          )}
        </button>
      </div>
      {isPrivate && (
        <p className="mt-2 text-xs text-amber-600">
          Save this link somewhere safe: it's the only way back in. It's also kept in this browser for a week after the session.
        </p>
      )}
    </div>
  )
}

export default LinkRow
