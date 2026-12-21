import { useCallback, useEffect, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import GuestRoute from './components/GuestRoute.jsx'
import ProtectedRoute from './components/ProtectedRoute.jsx'
import DashboardPage from './pages/DashboardPage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import ChangePasswordPage from './pages/ChangePasswordPage.jsx'
import ProfilePage from './pages/ProfilePage.jsx'
import RegisterPage from './pages/RegisterPage.jsx'
import RideListPage from './pages/RideListPage.jsx'
import RideFormPage from './pages/RideFormPage.jsx'
import RideDetailsPage from './pages/RideDetailsPage.jsx'
import SmartRideSuggestionsPage from './pages/SmartRideSuggestionsPage.jsx'
import { clearToken, fetchCurrentStudent, getToken } from './services/authService.js'

export default function App() {
  const [student, setStudent] = useState(null)
  const [loading, setLoading] = useState(() => Boolean(getToken()))
  const [sessionError, setSessionError] = useState('')

  const restoreSession = useCallback(async () => {
    setSessionError('')
    if (!getToken()) {
      setStudent(null)
      setLoading(false)
      return
    }

    setLoading(true)
    try {
      setStudent(await fetchCurrentStudent())
    } catch (error) {
      if (error.status === 401 || error.status === 404) {
        clearToken()
        setStudent(null)
      } else {
        setSessionError(error.message)
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!getToken()) return undefined

    let active = true
    fetchCurrentStudent()
      .then((currentStudent) => {
        if (active) setStudent(currentStudent)
      })
      .catch((error) => {
        if (!active) return
        if (error.status === 401 || error.status === 404) {
          clearToken()
        } else {
          setSessionError(error.message)
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  if (sessionError) {
    return (
      <main className="grid min-h-screen place-items-center bg-slate-950 px-6 text-center text-white">
        <div className="max-w-md">
          <h1 className="text-xl font-semibold">Could not restore your session</h1>
          <p className="mt-3 text-sm text-slate-400">{sessionError}</p>
          <button className="primary-button mt-6" onClick={restoreSession}>Try again</button>
          <button
            className="ml-3 text-sm text-slate-300 underline"
            onClick={() => {
              clearToken()
              setStudent(null)
              setSessionError('')
            }}
          >
            Sign in again
          </button>
        </div>
      </main>
    )
  }

  const logout = () => {
    clearToken()
    setStudent(null)
  }

  return (
    <Routes>
      <Route element={<GuestRoute student={student} loading={loading} />}>
        <Route path="/login" element={<LoginPage onLogin={setStudent} />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>
      <Route
        element={<ProtectedRoute student={student} loading={loading} passwordChange />}
      >
        <Route
          path="/change-password"
          element={<ChangePasswordPage onPasswordChanged={setStudent} onSignOut={logout} />}
        />
      </Route>
      <Route element={<ProtectedRoute student={student} loading={loading} />}>
        <Route path="/dashboard" element={<DashboardPage student={student} onLogout={logout} />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/rides" element={<RideListPage />} />
        <Route path="/rides/mine" element={<RideListPage mine />} />
        <Route path="/rides/requests" element={<RideListPage mode="sent" />} />
        <Route path="/rides/joined" element={<RideListPage mode="joined" />} />
        <Route path="/rides/incoming" element={<RideListPage mode="incoming" />} />
        <Route path="/rides/suggestions" element={<SmartRideSuggestionsPage />} />
        <Route path="/rides/new" element={<RideFormPage />} />
        <Route path="/rides/:id/edit" element={<RideFormPage />} />
        <Route path="/rides/:id" element={<RideDetailsPage />} />
      </Route>
      <Route path="*" element={<Navigate to={student ? '/dashboard' : '/login'} replace />} />
    </Routes>
  )
}
