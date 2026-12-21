import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import RideNavigation from '../components/RideNavigation.jsx'
import { fetchDemandClusters } from '../services/rideService.js'

const toInputDate = (date) => {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return localDate.toISOString().slice(0, 10)
}

const initialStart = toInputDate(new Date())
const initialEnd = toInputDate(new Date(Date.now() + 14 * 24 * 60 * 60 * 1000))

const formatTime = (value) => new Date(value).toLocaleString(undefined, {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

export default function SmartRideSuggestionsPage() {
  const [startDate, setStartDate] = useState(initialStart)
  const [endDate, setEndDate] = useState(initialEnd)
  const [clusters, setClusters] = useState([])
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [rideLimitReached, setRideLimitReached] = useState(false)
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let active = true
    fetchDemandClusters(startDate, endDate)
      .then((result) => {
        if (!active) return
        setClusters(result.clusters)
        setMessage(result.message)
        setRideLimitReached(result.rideLimitReached)
        setError('')
      })
      .catch((requestError) => {
        if (!active) return
        setError(requestError.message)
        setClusters([])
        setRideLimitReached(false)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [startDate, endDate, refresh])

  return (
    <main className="min-h-screen bg-slate-950 px-5 py-8 text-slate-100 sm:px-8">
      <header className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4">
        <Link to="/dashboard" className="flex items-center gap-3 font-semibold tracking-tight">
          <span className="grid size-10 place-items-center rounded-xl bg-lime-300 text-lg font-black text-slate-950">R</span>
          RideEase
        </Link>
        <RideNavigation />
      </header>

      <section className="mx-auto mt-12 max-w-5xl">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-lime-300">Travel demand</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight">Smart Ride Suggestions</h1>
        <p className="mt-3 max-w-3xl text-slate-400">
          When at least two ride creators have been waiting on similar open rides, see whether everyone can travel together in one ride.
          Suggestions do not combine rides or send join requests.
        </p>

        <form
          className="mt-7 flex flex-wrap items-end gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-5"
          onSubmit={(event) => {
            event.preventDefault()
            setLoading(true)
            setRefresh((value) => value + 1)
          }}
        >
          <label className="grid gap-2 text-sm text-slate-300">
            From
            <input className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white" type="date" value={startDate} onChange={(event) => {
              setLoading(true)
              setStartDate(event.target.value)
            }} />
          </label>
          <label className="grid gap-2 text-sm text-slate-300">
            To
            <input className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-white" type="date" value={endDate} min={startDate} onChange={(event) => {
              setLoading(true)
              setEndDate(event.target.value)
            }} />
          </label>
          <button type="submit" className="primary-button sm:w-auto" disabled={loading}>
            {loading ? 'Updating...' : 'Update dates'}
          </button>
        </form>

        {error && <p role="alert" className="mt-6 rounded-xl border border-rose-300/20 bg-rose-300/10 px-4 py-3 text-sm text-rose-200">{error}</p>}
        {message && !error && !loading && <p role="status" className="mt-6 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-slate-300">{message}</p>}
        {rideLimitReached && !loading && <p role="status" className="mt-3 rounded-xl border border-amber-300/20 bg-amber-300/10 px-4 py-3 text-sm text-amber-200">Showing suggestions from a bounded sample of rides. Narrow the date range for a more complete result.</p>}
        {loading ? (
          <p className="mt-8 animate-pulse text-sm text-slate-400">Finding nearby travel demand...</p>
        ) : !error && clusters.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-slate-700 bg-slate-900/50 px-6 py-12 text-center">
            <p className="text-lg font-semibold">No suggestions yet</p>
            <p className="mt-2 text-sm text-slate-400">
              Suggestions appear after at least two ride creators' open rides have waited the configured time and all participants fit in one compatible ride.
            </p>
          </div>
        ) : (
          <div className="mt-8 grid gap-5">
            {clusters.map((cluster) => (
              <article key={cluster.id} className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xl font-semibold">{cluster.source} <span className="text-lime-300">→</span> {cluster.destination}</p>
                    <p className="mt-2 text-sm text-slate-400">
                      {formatTime(cluster.departureStart)}
                      {new Date(cluster.departureStart).getTime() !== new Date(cluster.departureEnd).getTime() && ` – ${formatTime(cluster.departureEnd)}`}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <span className="rounded-full border border-lime-300/30 bg-lime-300/10 px-3 py-1 text-xs font-semibold text-lime-200">{cluster.demandLevel} demand · {cluster.requestCount} rides · {cluster.studentCount} students</span>
                    <span className="rounded-full border border-slate-700 px-3 py-1 text-xs font-semibold text-slate-300">{cluster.mode === 'coordinates' ? 'Coordinate DBSCAN' : 'Exact location-name fallback'}</span>
                  </div>
                </div>

                <p className="mt-4 text-sm text-slate-400">
                  {cluster.mode === 'coordinates'
                    ? 'Grouped using saved origin/destination coordinates and departure time.'
                    : 'Grouped by normalized identical source and destination names; this does not estimate geographic proximity.'}
                </p>
                <div className="mt-4">
                  <h2 className="text-sm font-semibold text-slate-300">Students in this travel cluster</h2>
                  <p className="mt-2 text-sm text-slate-400">{cluster.members.map((member) => member.name).join(', ') || 'No passenger profile names available'}</p>
                </div>

                <div className="mt-5">
                  <h2 className="text-sm font-semibold text-slate-300">Rides in this cluster</h2>
                  <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                    {cluster.rides.map((ride) => (
                      <li key={ride.id} className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-sm">
                        <Link className="font-semibold hover:text-lime-200" to={`/rides/${ride.id}`}>{ride.source} → {ride.destination}</Link>
                        <p className="mt-1 text-slate-400">{formatTime(ride.departureAt)} · {ride.status}</p>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-5">
                  <h2 className="text-sm font-semibold text-slate-300">Shared ride options with seats for everyone</h2>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {cluster.suggestedRides.map((ride) => (
                      <div key={ride.id} className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                        <p className="font-semibold">{ride.source} <span className="text-lime-300">→</span> {ride.destination}</p>
                        <p className="mt-2 text-sm text-slate-400">{formatTime(ride.departureAt)}</p>
                        <p className="mt-2 text-sm text-slate-400">Creator: {ride.creator?.name || 'Student'} · {ride.availableSeats} seat{ride.availableSeats === 1 ? '' : 's'} available</p>
                        <Link className="mt-4 inline-flex rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 hover:border-slate-500" to={`/rides/${ride.id}`}>
                          View ride
                        </Link>
                      </div>
                    ))}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  )
}
