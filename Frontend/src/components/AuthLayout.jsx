import { Link } from 'react-router-dom'

export default function AuthLayout({ children, eyebrow, title, description }) {
  return (
    <main className="min-h-screen bg-slate-950 px-5 py-8 text-slate-100 sm:px-8">
      <div className="mx-auto flex max-w-6xl items-center justify-between">
        <Link to="/login" className="flex items-center gap-3 font-semibold tracking-tight">
          <span className="grid size-10 place-items-center rounded-xl bg-lime-300 text-lg font-black text-slate-950">R</span>
          <span>RideEase</span>
        </Link>
        <span className="hidden text-xs font-medium uppercase tracking-[0.2em] text-slate-500 sm:block">
          Campus rides, together
        </span>
      </div>

      <div className="mx-auto grid min-h-[calc(100vh-7rem)] max-w-6xl items-center gap-12 py-10 lg:grid-cols-[1fr_0.85fr]">
        <section className="hidden max-w-xl lg:block">
          <p className="text-sm font-semibold uppercase tracking-[0.22em] text-lime-300">{eyebrow}</p>
          <h1 className="mt-5 text-5xl font-semibold leading-[1.08] tracking-tight xl:text-6xl">
            Your campus commute, <span className="text-lime-300">a little easier.</span>
          </h1>
          <p className="mt-6 max-w-md text-lg leading-8 text-slate-400">
            Sign in with your student USN and travel together with your campus community.
          </p>
          <div className="mt-12 flex items-center gap-3 text-sm text-slate-400">
            <span className="size-2 rounded-full bg-lime-300" />
            A student-first space for campus travel
          </div>
        </section>

        <section className="mx-auto w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900/80 p-6 shadow-2xl shadow-black/20 sm:p-9">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-lime-300">{eyebrow}</p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight">{title}</h2>
          <p className="mt-2 text-sm leading-6 text-slate-400">{description}</p>
          <div className="mt-8">{children}</div>
        </section>
      </div>
    </main>
  )
}
