import { formatCrAmount } from '../lib/currency'

export default function TeamsPanel({ teams, activeUserId, highestBidder }) {
  const roles = ['Batsman', 'Bowler', 'All-rounder', 'Wicketkeeper']

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 2xl:grid-cols-3">
      {teams.map((team) => {
        const isCurrentBidder = highestBidder && highestBidder === team.userId
        const isActiveUser = team.userId === activeUserId

        return (
          <article
            key={team.userId}
            className={`rounded-xl border p-3 ${
              isCurrentBidder
                ? 'border-amber-300 bg-amber-300/10'
                : isActiveUser
                  ? 'border-cyan-300 bg-cyan-300/10'
                  : 'border-white/10 bg-slate-900/70'
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <h4 className="font-semibold text-white">{team.teamName}</h4>
              <span className="text-sm text-slate-300">Purse: {formatCrAmount(team.purseRemaining)}</span>
            </div>
            <p className="mt-1 text-xs text-slate-300">
              Players: {team.players.length}/{team.maxPlayers}
            </p>
            <p className="mt-1 text-xs text-slate-300">
              B: {team.roleCount.Batsman} | Bo: {team.roleCount.Bowler} | AR:{' '}
              {team.roleCount['All-rounder']} | WK: {team.roleCount.Wicketkeeper}
            </p>
            <div className="mt-3 space-y-2">
              {roles.map((role) => {
                const rolePlayers = team.players.filter((player) => player.role === role)
                if (!rolePlayers.length) return null

                return (
                  <div key={role}>
                    <p className="text-[11px] uppercase tracking-wide text-slate-300">{role}</p>
                    <div className="mt-1 space-y-1">
                      {rolePlayers.map((player) => (
                        <div
                          key={`${team.userId}-${player.name}-${player.soldPrice}`}
                          className="flex items-center gap-2 rounded-md bg-slate-950/70 p-1"
                        >
                          <img
                            src={player.image}
                            alt={player.name}
                            className="h-10 w-10 rounded object-cover"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-base text-white">
                              {player.name} {player.is_foreigner ? '✈' : ''}
                            </p>
                            <p className="text-xs text-cyan-200">Bought: {formatCrAmount(player.soldPrice)}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          </article>
        )
      })}
    </div>
  )
}
