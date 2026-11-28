import { useState } from 'react'
import axios from 'axios'
import { playClickSound } from '../lib/sound'
import createPlaceholderSession from '../lib/createPlaceholderSession'
import LinkRow from '../components/LinkRow'
import JoinInfoPopup from '../components/JoinInfoPopup'
import SavedSessions from '../components/SavedSessions'
import { saveLink } from '../lib/savedLinks'
import type { Links, Session } from '../types'

function HomePage() {
  const [session, setSession] = useState<Session | null>(null)
  const [isPopupOpen, setIsPopupOpen] = useState(false)

  return (
    <div className="flex min-h-screen flex-col items-center bg-gradient-to-b from-emerald-50 via-neutral-50 to-neutral-50 px-6 py-20">
      <h1 className="text-3xl font-semibold tracking-tight text-emerald-600">
        Slime Volleyball
      </h1>
      <p className="mt-3 text-neutral-500">Host a match, share a link, start playing.</p>

      <div className="mt-16 w-full max-w-sm">
        {!session ? (
          <button
            onClick={() => {
              playClickSound()
              setIsPopupOpen(true)
            }}
            className="w-full cursor-pointer rounded-xl bg-amber-500 px-8 py-3 font-semibold text-white shadow-md shadow-amber-500/25 transition-all duration-150 hover:-translate-y-0.5 hover:bg-amber-600 hover:shadow-lg hover:shadow-amber-500/30 active:translate-y-0 active:bg-amber-700"
          >
            Create Session
          </button>
        ) : (
          <div className="space-y-3">
            <LinkRow label="Your host link" value={session.hostLink} isPrivate />
            <LinkRow label="Share with players" value={session.joinLink} />
            {session.courtName && (
              <p className="text-center text-sm text-neutral-400">
                Court: {session.courtName}
              </p>
            )}
            <p className="text-center text-sm text-neutral-400">
              Capacity: {session.capacity} players
            </p>
            <p className="text-center text-sm text-neutral-400">
              {session.date}, {session.startTime}–{session.endTime}
            </p>
            <p className="text-center text-sm text-neutral-400">
              Price: ${session.cost_cents.toFixed(2)}
            </p>
            <button
              onClick={() => setSession(null)}
              className="mx-auto block pt-2 text-sm text-neutral-400 underline hover:text-neutral-600"
            >
              Start over
            </button>
          </div>
        )}
      </div>

      {!session && <SavedSessions />}

      {isPopupOpen && (
        <JoinInfoPopup
          onClose={() => setIsPopupOpen(false)}
          onSubmit={async (host_email, host_name, capacity, date, time_start, time_end, cost_cents, court_name, host_is_player) => {
            const session_details = {capacity, date, time_start, time_end, cost_cents, host_email, host_name, court_name, host_is_player,};
            const links: Links = (await axios.post("/api/session/create", session_details)).data.data;
            saveLink({
              role: 'host',
              sessionId: links.session_id,
              link: links.host_link,
              joinLink: links.join_link,
              courtName: court_name,
              date,
              timeStart: time_start,
              timeEnd: time_end,
            })
            setSession(createPlaceholderSession(capacity, date, time_start, time_end, cost_cents, links.host_link, links.join_link, court_name))
            setIsPopupOpen(false)
          }}
        />
      )}
    </div>
  )
}

// Not working links aren't connecting to front end. 
// That's it rn. 

export default HomePage
