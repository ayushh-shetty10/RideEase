import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AuthLayout from '../components/AuthLayout.jsx'
import { changeTemporaryPassword } from '../services/authService.js'

export default function ChangePasswordPage({ onPasswordChanged, onSignOut }) {
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')
  const [expired, setExpired] = useState(false)
  const [loading, setLoading] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    if (password !== confirmation) {
      setError('The passwords do not match.')
      return
    }
    if (password.length < 12) {
      setError('Choose a password with at least 12 characters.')
      return
    }

    setLoading(true)
    setExpired(false)
    try {
      onPasswordChanged(await changeTemporaryPassword(password))
    } catch (requestError) {
      setError(requestError.message)
      setExpired(requestError.status === 401)
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthLayout
      eyebrow="One more step"
      title="Set a new password"
      description="Your emailed password is temporary. Choose a new password to finish signing in."
    >
      <form className="space-y-5" onSubmit={submit}>
        <label className="block space-y-2 text-sm font-medium">
          New password
          <input
            className="form-input"
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={72}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            placeholder="At least 12 characters"
          />
        </label>
        <label className="block space-y-2 text-sm font-medium">
          Confirm new password
          <input
            className="form-input"
            type="password"
            autoComplete="new-password"
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            required
            placeholder="Enter your new password again"
          />
        </label>
        {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
        {expired && (
          <button
            type="button"
            className="w-full text-sm text-slate-300 underline underline-offset-4"
            onClick={() => {
              onSignOut()
              navigate('/register')
            }}
          >
            Sign out and request a new credential email
          </button>
        )}
        <button className="primary-button w-full" disabled={loading} type="submit">
          {loading ? 'Updating password...' : 'Set password and continue'}
        </button>
      </form>
    </AuthLayout>
  )
}
