import { Navigate, Outlet } from 'react-router-dom'

export default function ProtectedRoute({ student, loading, passwordChange = false }) {
  if (loading) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-950 text-slate-200">
        <p className="animate-pulse text-sm">Checking your RideEase session...</p>
      </main>
    )
  }
  if (!student) return <Navigate to="/login" replace />
  if (student.mustChangePassword && !passwordChange) {
    return <Navigate to="/change-password" replace />
  }
  if (!student.mustChangePassword && passwordChange) {
    return <Navigate to="/dashboard" replace />
  }
  return <Outlet />
}
