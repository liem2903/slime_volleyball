import type { Team, TeamPlayer } from '../types'
import PositionBadge from './PositionBadge'

function TeamsBoard({
  teams,
  highlightPlayerId,
  renderPlayerActions,
  emptyMessage = 'Teams have not been set yet.',
}: {
  teams: Team[]
  highlightPlayerId?: string
  renderPlayerActions?: (player: TeamPlayer, team: Team) => React.ReactNode
  emptyMessage?: string
}) {
  if (teams.length === 0) {
    return <p className="text-sm text-neutral-400">{emptyMessage}</p>
  }

  return (
    <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2">
      {teams.map((team) => (
        <div key={team.id} className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center gap-2">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full border border-neutral-200"
              style={{ backgroundColor: team.color ?? '#a3a3a3' }}
            />
            <h3 className="text-sm font-semibold text-neutral-800">{team.name}</h3>
          </div>
          <div className="space-y-2">
            {team.players.length > 0 ? (
              team.players.map((player) => (
                <div
                  key={player.id}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                    player.id === highlightPlayerId
                      ? 'border-emerald-300 bg-emerald-50 ring-2 ring-emerald-200'
                      : 'border-neutral-100 bg-neutral-50'
                  }`}
                >
                  <div>
                    <p className="flex items-center gap-2 text-sm font-medium text-neutral-700">
                      {player.name}
                      {player.id === highlightPlayerId && (
                        <span className="text-xs font-semibold uppercase tracking-wide text-emerald-500">You</span>
                      )}
                    </p>
                    {player.assigned_position && (
                      <div className="mt-1">
                        <PositionBadge position={player.assigned_position} emphasis="assigned" />
                      </div>
                    )}
                  </div>
                  {renderPlayerActions && (
                    <div className="flex shrink-0 items-center gap-1">{renderPlayerActions(player, team)}</div>
                  )}
                </div>
              ))
            ) : (
              <p className="text-xs text-neutral-400">No players yet.</p>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}

export default TeamsBoard
