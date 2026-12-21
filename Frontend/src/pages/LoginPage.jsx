import { useState } from 'react'
import { Link } from 'react-router-dom'
import AuthLayout from '../components/AuthLayout.jsx'
import { loginStudent } from '../services/authService.js'

export default function LoginPage({ onLogin }) {
  const [usn, setUsn] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      onLogin(await loginStudent({ usn: usn.trim().toUpperCase(), password }))
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthLayout
      eyebrow="Welcome back"
      title="Sign in to RideEase"
      description="Use your USN and the secret password you received when you registered."
    >
      <form className="space-y-5" onSubmit={submit}>
        <label className="block space-y-2 text-sm font-medium">
          USN
          <input
            className="form-input uppercase"
            name="usn"
            autoComplete="username"
            value={usn}
            onChange={(event) => setUsn(event.target.value)}
            minLength={6}
            maxLength={20}
            required
            placeholder="e.g. 1GA24CS035"
          />
        </label>
        <label className="block space-y-2 text-sm font-medium">
          Secret password
          <div className="relative">
            <input
              className="form-input pr-20"
              type={showPassword ? 'text' : 'password'}
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              placeholder="Your generated password"
            />
            <button
              type="button"
              className="absolute inset-y-0 right-3 text-xs font-semibold text-slate-400 hover:text-white"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
        </label>
        {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
        <button className="primary-button w-full" disabled={loading} type="submit">
          {loading ? 'Signing in...' : 'Sign in'}
        </button>
        <p className="text-center text-sm text-slate-400">
          New to RideEase?{' '}
          <Link className="font-semibold text-lime-300 hover:text-lime-200" to="/register">Create an account</Link>
        </p>
        <p className="text-center text-sm text-slate-500">
          Temporary password expired or missing?{' '}
          <Link className="font-semibold text-slate-300 hover:text-white" to="/register">Request credentials</Link>
        </p>
      </form>
    </AuthLayout>
  )
}
