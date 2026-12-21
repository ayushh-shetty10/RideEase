import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import RideNavigation from '../components/RideNavigation.jsx'
import { fetchNotificationCounts } from '../services/rideService.js'

function CountBadge({ count }) {
  if (!count) return null
  return (
    <span className="absolute -right-2 -top-2 z-10 grid h-6 min-w-6 place-items-center rounded-full bg-rose-500 px-1.5 text-xs font-bold leading-none text-white ring-2 ring-slate-950">
      {count > 99 ? '99+' : count}
    </span>
  )
}

export default function DashboardPage({ student, onLogout }) {
  const navigate = useNavigate()
  const [counts, setCounts] = useState({ incomingRequests: 0, suggestions: 0 })

  useEffect(() => {
    let active = true
    const load = () => {
      fetchNotificationCounts()
        .then((result) => {
          if (active) setCounts({
            incomingRequests: result.incomingRequests || 0,
            suggestions: result.suggestions || 0,
          })
        })
        .catch(() => {})
    }
    load()
    const interval = setInterval(load, 60000)
    window.addEventListener('focus', load)
    return () => {
      active = false
      clearInterval(interval)
      window.removeEventListener('focus', load)
    }
  }, [])

  const logout = () => {
    onLogout()
    navigate('/login', { replace: true })
  }

  return (
    <main className="min-h-screen bg-slate-950 px-5 py-8 text-slate-100 sm:px-8">
      <header className="mx-auto flex max-w-5xl items-center justify-between">
        <div className="flex items-center gap-3 font-semibold tracking-tight">
          <span className="grid size-10 place-items-center rounded-xl bg-lime-300 text-lg font-black text-slate-950">R</span>
          RideEase
        </div>
        <nav className="flex flex-wrap items-center justify-end gap-2 sm:gap-3">
          <RideNavigation />
          <Link
            to="/profile"
            className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:border-slate-500 hover:bg-slate-900"
          >
            Profile
          </Link>
          <button
            type="button"
            onClick={logout}
            className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:border-slate-500 hover:bg-slate-900"
          >
            Log out
          </button>
        </nav>
      </header>

      <section className="mx-auto mt-16 max-w-5xl">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-lime-300">Your campus account</p>
        <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">
          Welcome, {student.name.split(' ')[0]}.
        </h1>
        <p className="mt-4 max-w-xl text-slate-400">
          You’re signed in to RideEase. Your student details are below.
        </p>

        <div className="mt-10 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <p className="text-sm text-slate-400">Student name</p>
            <p className="mt-2 text-lg font-semibold">{student.name}</p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <p className="text-sm text-slate-400">USN</p>
            <p className="mt-2 text-lg font-semibold">{student.usn}</p>
          </div>
        </div>
        <div className="mt-8 grid gap-3 sm:grid-cols-2">
          <Link to="/rides/incoming" className="relative rounded-2xl border border-slate-800 bg-slate-900 p-5 transition hover:border-slate-600">
            <CountBadge count={counts.incomingRequests} />
            <h2 className="font-semibold">Incoming join requests</h2>
            <p className="mt-2 text-sm text-slate-400">Review requests for rides you created.</p>
          </Link>
          <Link to="/rides/suggestions" className="relative rounded-2xl border border-slate-800 bg-slate-900 p-5 transition hover:border-slate-600">
            <CountBadge count={counts.suggestions} />
            <h2 className="font-semibold">Smart ride suggestions</h2>
            <p className="mt-2 text-sm text-slate-400">See compatible rides with seats for your travel group.</p>
          </Link>
        </div>
      </section>
    </main>
  )
}
