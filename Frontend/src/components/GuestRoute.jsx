import { Navigate, Outlet } from 'react-router-dom'

export default function GuestRoute({ student, loading }) {
  if (loading) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-950 text-slate-200">
        <p className="animate-pulse text-sm">Checking your RideEase session...</p>
      </main>
    )
  }
  if (!student) return <Outlet />
  return <Navigate to={student.mustChangePassword ? '/change-password' : '/dashboard'} replace />
}
