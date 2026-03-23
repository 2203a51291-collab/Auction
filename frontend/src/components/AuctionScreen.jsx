import { useMemo } from 'react'
import TeamsPanel from './TeamsPanel'
import { formatCrAmount } from '../lib/currency'

export default function AuctionScreen({
  roomState,
  user,
  onBid,
  onPause,
  onResume,
  onToggleReauction,
  onSkipPlayer,
  onCompleteAuction,
  onLeaveAuction,
  auctionCelebration
}) {
  const auction = roomState.auction
  const player = auction.currentPlayer
  const isHost = roomState.hostUserId === user.userId
  const highestBidderTeam = roomState.teams.find((team) => team.userId === auction.highestBidder)?.teamName
  const lastThreePurchased = useMemo(
    () => [...(auction.soldPlayers || [])].slice(-3).reverse(),
    [auction.soldPlayers]
  )
  const topThreeExpensive = useMemo(
    () => [...(auction.soldPlayers || [])].sort((a, b) => b.soldPrice - a.soldPrice).slice(0, 3),
    [auction.soldPlayers]
  )

  const isMyTurn = useMemo(() => {
    return roomState.teams.some((team) => team.userId === user.userId)
  }, [roomState.teams, user.userId])

  if (!player) {
    return (
      <section className="mx-auto max-w-6xl px-4 py-10">
        <div className="rounded-2xl bg-slate-900/80 p-8 text-center text-white">
          Waiting for next player...
        </div>
      </section>
    )
  }

  return (
    <section className="mx-auto max-w-7xl px-4 py-6">
      {auctionCelebration ? (
        <div
          className={`${auctionCelebration.type === 'sold' ? 'sold-celebration-overlay' : 'unsold-celebration-overlay'}`}
          aria-live="polite"
          aria-atomic="true"
        >
          <div
            className={`${auctionCelebration.type === 'sold' ? 'sold-celebration-vignette' : 'unsold-celebration-vignette'}`}
          />
          <div
            className={`${auctionCelebration.type === 'sold' ? 'sold-celebration-beams' : 'unsold-celebration-rain'}`}
          />
          {auctionCelebration.type === 'sold' ? <div className="sold-celebration-shockwave" /> : null}
          <div
            className={`${auctionCelebration.type === 'sold' ? 'sold-celebration-cracks' : 'unsold-celebration-shards'}`}
          />
          <div
            className={`${auctionCelebration.type === 'sold' ? 'sold-celebration-particles' : 'unsold-celebration-particles'}`}
            aria-hidden="true"
          >
            {Array.from({ length: 18 }).map((_, index) => (
              <span
                key={`particle-${auctionCelebration.id}-${index}`}
                style={{
                  '--angle': `${index * 20}deg`,
                  '--delay': `${(index % 6) * 0.04}s`,
                  '--distance': `${140 + (index % 5) * 24}px`
                }}
              />
            ))}
          </div>

          <div className={`${auctionCelebration.type === 'sold' ? 'sold-celebration-card' : 'unsold-celebration-card'}`}>
            <p className={`${auctionCelebration.type === 'sold' ? 'sold-celebration-tag' : 'unsold-celebration-tag'}`}>
              {auctionCelebration.type === 'sold' ? 'SOLD' : 'UNSOLD'}
            </p>
            <h2
              className={`${auctionCelebration.type === 'sold' ? 'sold-celebration-title' : 'unsold-celebration-title'}`}
            >
              {auctionCelebration.name}
            </h2>
            {auctionCelebration.type === 'sold' ? (
              <>
                <p className="sold-celebration-subtitle">to {auctionCelebration.soldToTeam}</p>
                <p className="sold-celebration-price">{formatCrAmount(auctionCelebration.soldPrice)}</p>
              </>
            ) : (
              <p className="unsold-celebration-subtitle">
                {auctionCelebration.skippedByHost ? 'Skipped By Host' : 'No Final Bid'}
              </p>
            )}
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <div className="rounded-3xl bg-slate-900/80 p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-2xl font-black text-white">
              Round {auction.round} - Player #{auction.currentPlayerIndex + 1}/{auction.totalPlayers}
            </h2>
            <div className="rounded-full bg-rose-500 px-4 py-1 text-lg font-bold text-white">
              {auction.timerRemaining}s
            </div>
          </div>

          <div className="grid gap-6 md:grid-cols-[200px_1fr]">
            <img
              key={`current-${roomState.roomId}-${auction.currentPlayerIndex}-${player.name}`}
              src={player.image}
              alt={player.name}
              className="h-48 w-48 rounded-2xl bg-slate-950 p-1 object-contain ring-4 ring-cyan-300/30"
            />
            <div>
              <h3 className="text-5xl font-extrabold text-white">{player.name}</h3>
              <p className="text-3xl text-cyan-200">{player.role}</p>
              <p className="mt-3 text-2xl text-slate-100">Base Price: {formatCrAmount(player.base_price)}</p>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-3xl bg-slate-900/80 p-6 text-white">
            <p className="text-sm text-slate-300">Current Highest Bid</p>
            <p className="text-3xl font-black">{formatCrAmount(auction.highestBid || player.base_price)}</p>
            <p className="mt-1 text-sm text-amber-200">Highest Bidder Team: {highestBidderTeam || 'None yet'}</p>
            <p className="mt-2 text-sm text-cyan-200">Next Bid: {formatCrAmount(auction.nextBid)}</p>

            <button
              type="button"
              disabled={!isMyTurn || auction.isPaused}
              onClick={() => onBid()}
              className="mt-4 w-full rounded-xl bg-emerald-300 px-4 py-3 text-lg font-bold text-slate-950 disabled:opacity-50"
            >
              Place Bid {formatCrAmount(auction.nextBid)}
            </button>

            {auction.isPaused ? <p className="mt-2 text-xs text-rose-300">Auction paused by host</p> : null}

            <button
              type="button"
              onClick={onLeaveAuction}
              className="mt-3 w-full rounded-xl bg-rose-400 px-4 py-2 text-sm font-bold text-slate-950"
            >
              Exit Auction
            </button>

            {isHost ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {auction.isPaused ? (
                  <button
                    type="button"
                    onClick={onResume}
                    className="min-w-32 flex-1 rounded-lg bg-emerald-400 px-4 py-2 text-sm font-bold text-slate-950"
                  >
                    Resume
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onPause}
                    className="min-w-32 flex-1 rounded-lg bg-amber-300 px-4 py-2 text-sm font-bold text-slate-950"
                  >
                    Pause
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onToggleReauction(!roomState.config?.reauctionUnsold)}
                  className="min-w-40 flex-1 rounded-lg bg-cyan-300 px-4 py-2 text-sm font-bold text-slate-950"
                >
                  Unsold Re-Auction: {roomState.config?.reauctionUnsold ? 'ON' : 'OFF'}
                </button>

                <button
                  type="button"
                  onClick={onSkipPlayer}
                  className="min-w-32 flex-1 rounded-lg bg-rose-300 px-4 py-2 text-sm font-bold text-slate-950"
                >
                  Skip Player
                </button>

                <button
                  type="button"
                  onClick={onCompleteAuction}
                  className="min-w-36 flex-1 rounded-lg bg-red-500 px-4 py-2 text-sm font-bold text-white"
                >
                  Complete Auction
                </button>
              </div>
            ) : null}
          </div>

          <div className="rounded-3xl bg-slate-900/80 p-4 text-white">
            <p className="text-sm font-semibold text-slate-300">Recent Insights</p>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <div>
                <p className="mb-1 text-xs uppercase tracking-wide text-cyan-200">Last 3 Purchased</p>
                {lastThreePurchased.length ? (
                  <div className="space-y-1">
                    {lastThreePurchased.map((entry) => (
                      <p key={`last-${entry.name}-${entry.soldPrice}`} className="rounded bg-slate-950/70 px-2 py-1 text-xs">
                        {entry.name} - {entry.soldToTeam} - {formatCrAmount(entry.soldPrice)}
                      </p>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">No purchases yet</p>
                )}
              </div>

              <div>
                <p className="mb-1 text-xs uppercase tracking-wide text-amber-200">Top 3 Expensive</p>
                {topThreeExpensive.length ? (
                  <div className="space-y-1">
                    {topThreeExpensive.map((entry) => (
                      <p key={`top-${entry.name}-${entry.soldPrice}`} className="rounded bg-slate-950/70 px-2 py-1 text-xs">
                        {entry.name} - {formatCrAmount(entry.soldPrice)}
                      </p>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">No purchases yet</p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-5">
        <h3 className="mb-2 text-lg font-semibold text-white">Teams</h3>
        <TeamsPanel teams={roomState.teams} activeUserId={user.userId} highestBidder={auction.highestBidder} />
      </div>

      <div className="mt-5 rounded-2xl bg-slate-900/75 p-4">
        <h3 className="text-sm font-semibold text-slate-200">Unsold Players ({auction.unsoldPlayers.length})</h3>
        {auction.unsoldPlayers.length ? (
          <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
            {auction.unsoldPlayers.map((unsoldPlayer) => (
              <div
                key={`unsold-${unsoldPlayer.name}-${unsoldPlayer.role}`}
                className="w-24 shrink-0 rounded-lg bg-slate-950/80 p-2 text-center"
              >
                <img
                  key={`unsold-${roomState.roomId}-${unsoldPlayer.name}-${unsoldPlayer.role}`}
                  src={unsoldPlayer.image}
                  alt={unsoldPlayer.name}
                  className="mx-auto h-12 w-12 rounded bg-slate-900 object-contain"
                />
                <p className="mt-1 line-clamp-2 text-[10px] font-semibold text-white">{unsoldPlayer.name}</p>
                <p className="text-[10px] text-cyan-200">{unsoldPlayer.role}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-xs text-slate-400">No unsold players yet</p>
        )}
      </div>
    </section>
  )
}
