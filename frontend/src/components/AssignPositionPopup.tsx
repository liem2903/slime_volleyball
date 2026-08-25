import { useState } from 'react'
import { playClickSound } from '../lib/sound'
import type { PlayerPosition, TeamPosition } from '../types'

const POSITION_OPTIONS: { value: TeamPosition; label: string }[] = [
  { value: 'middle', label: 'Middle' },
  { value: 'oppo', label: 'Opposite' },
  { value: 'outside', label: 'Outside' },
  { value: 'lib', label: 'Libero' },
  { value: 'setter', label: 'Setter' },
]

const POSITION_LABEL: Record<PlayerPosition, string> = {
  middle: 'Middle',
  oppo: 'Opposite',
  outside: 'Outside',
  lib: 'Libero',
}

function AssignPositionPopup({
  playerName,
  currentPosition,
  preferredPrimary,
  preferredSecondary,
  error,
  onClose,
  onSubmit,
}: {
  playerName: string
  currentPosition: TeamPosition | null
  preferredPrimary?: PlayerPosition | null
  preferredSecondary?: PlayerPosition | null
  error: string | null
  onClose: () => void
  onSubmit: (position: TeamPosition | null) => void
}) {
  const [position, setPosition] = useState<TeamPosition | ''>(currentPosition ?? '')

  const handleSubmit = () => {
    playClickSound()
    onSubmit(position === '' ? null : position)
  }

  return (
    <div
      className="fixed inset-0 flex items-center justify-center overflow-y-auto bg-neutral-900/30 px-4 py-8"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-sm max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          aria-label="Close"
          className="absolute right-4 top-4 cursor-pointer text-xl leading-none text-neutral-400 hover:text-neutral-600"
        >
          &times;
        </button>

        <h2 className="text-lg font-semibold text-neutral-900">Set {playerName}'s position</h2>
        {(preferredPrimary || preferredSecondary) && (
          <p className="mt-1 text-sm text-neutral-500">
            Stated preference:{' '}
            {[preferredPrimary, preferredSecondary]
              .filter((position): position is PlayerPosition => Boolean(position))
              .map((position) => POSITION_LABEL[position])
              .join(' / ')}
          </p>
        )}

        <div className="mt-6">
          <label className="text-xs font-medium uppercase tracking-wide text-neutral-400">
            Assigned position
          </label>
          <select
            value={position}
            onChange={(e) => setPosition(e.target.value as TeamPosition | '')}
            className="mt-1 w-full rounded-xl border border-neutral-200 px-4 py-2 text-neutral-700 outline-none focus:border-emerald-300 focus:ring-2 focus:ring-emerald-200"
          >
            <option value="">No position</option>
            {POSITION_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        {error && <p className="mt-3 text-sm text-rose-400">{error}</p>}

        <button
          onClick={handleSubmit}
          className="mt-6 w-full cursor-pointer rounded-xl bg-amber-600 px-8 py-3 font-semibold text-white shadow-sm transition-colors duration-150 hover:bg-amber-700 active:bg-amber-800"
        >
          Save position
        </button>
      </div>
    </div>
  )
}

export default AssignPositionPopup
