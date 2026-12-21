import { Link } from 'react-router-dom'

export default function RideNavigation() {
  return (
    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
      <Link className="rounded-xl border border-slate-700 px-3 py-2 text-sm font-semibold text-slate-200 transition hover:border-slate-500 hover:bg-slate-900 sm:px-4" to="/rides">
        Available rides
      </Link>
      <Link className="rounded-xl border border-slate-700 px-3 py-2 text-sm font-semibold text-slate-200 transition hover:border-slate-500 hover:bg-slate-900 sm:px-4" to="/rides/mine">
        My rides
      </Link>
      <Link className="rounded-xl border border-slate-700 px-3 py-2 text-sm font-semibold text-slate-200 transition hover:border-slate-500 hover:bg-slate-900 sm:px-4" to="/rides/requests">
        My requests
      </Link>
      <Link className="rounded-xl border border-slate-700 px-3 py-2 text-sm font-semibold text-slate-200 transition hover:border-slate-500 hover:bg-slate-900 sm:px-4" to="/rides/joined">
        Joined rides
      </Link>
      <Link className="rounded-xl border border-slate-700 px-3 py-2 text-sm font-semibold text-slate-200 transition hover:border-slate-500 hover:bg-slate-900 sm:px-4" to="/rides/incoming">
        Incoming
      </Link>
      <Link className="rounded-xl border border-slate-700 px-3 py-2 text-sm font-semibold text-slate-200 transition hover:border-slate-500 hover:bg-slate-900 sm:px-4" to="/rides/suggestions">
        Suggestions
      </Link>
      <Link className="rounded-xl bg-lime-300 px-3 py-2 text-sm font-bold text-slate-950 transition hover:bg-lime-200 sm:px-4" to="/rides/new">
        Create ride
      </Link>
    </div>
  )
}
