import { playClickSound } from '../lib/sound'
import type { Team } from '../types'

function AssignTeamPopup({
  playerName,
  teams,
  currentTeamId,
  error,
  onClose,
  onSelect,
}: {
  playerName: string
  teams: Team[]
  currentTeamId: string | null
  error: string | null
  onClose: () => void
  onSelect: (teamId: string) => void
}) {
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

        <h2 className="text-lg font-semibold text-neutral-900">Assign {playerName} to a team</h2>
        <p className="mt-1 text-sm text-neutral-500">Reassigning a player clears their assigned position.</p>

        <div className="mt-6 space-y-2">
          {teams.length > 0 ? (
            teams.map((team) => (
              <button
                key={team.id}
                onClick={() => {
                  playClickSound()
                  onSelect(team.id)
                }}
                disabled={team.id === currentTeamId}
                className={`flex w-full items-center gap-2 rounded-xl border px-4 py-3 text-left text-sm font-medium transition-colors duration-150 ${
                  team.id === currentTeamId
                    ? 'cursor-not-allowed border-emerald-300 bg-emerald-50 text-emerald-700'
                    : 'cursor-pointer border-neutral-200 text-neutral-700 hover:border-emerald-300 hover:bg-emerald-50 active:bg-emerald-100'
                }`}
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full border border-neutral-200"
                  style={{ backgroundColor: team.color ?? '#a3a3a3' }}
                />
                {team.name}
                {team.id === currentTeamId && (
                  <span className="ml-auto text-[10px] font-semibold uppercase tracking-wide">Current</span>
                )}
              </button>
            ))
          ) : (
            <p className="text-sm text-neutral-400">No teams have been created yet.</p>
          )}
        </div>

        {error && <p className="mt-3 text-sm text-rose-400">{error}</p>}
      </div>
    </div>
  )
}

export default AssignTeamPopup
