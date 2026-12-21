import { useState } from 'react'
import { Link } from 'react-router-dom'
import AuthLayout from '../components/AuthLayout.jsx'
import { registerStudent, resendCredentials } from '../services/authService.js'

export default function RegisterPage() {
  const [form, setForm] = useState({ name: '', email: '', usn: '' })
  const [success, setSuccess] = useState('')
  const [error, setError] = useState('')
  const [resendMessage, setResendMessage] = useState('')
  const [showResend, setShowResend] = useState(false)
  const [loading, setLoading] = useState(false)
  const [resending, setResending] = useState(false)

  const updateField = (event) => {
    setForm({ ...form, [event.target.name]: event.target.value })
  }

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    setSuccess('')
    setLoading(true)
    try {
      const result = await registerStudent({
        name: form.name.trim(),
        email: form.email.trim(),
        usn: form.usn.trim().toUpperCase(),
      })
      setSuccess(result.message)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }

  const submitResend = async (event) => {
    event.preventDefault()
    setError('')
    setResendMessage('')
    setResending(true)
    try {
      const result = await resendCredentials({
        email: form.email.trim(),
        usn: form.usn.trim().toUpperCase(),
      })
      setResendMessage(result.message)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setResending(false)
    }
  }

  return (
    <AuthLayout
      eyebrow="Create your account"
      title={success ? 'Check your inbox.' : 'Join RideEase'}
      description={success
        ? 'Your temporary login credentials have been sent to your college email.'
        : 'Register with your college details to get started.'}
    >
      {success ? (
        <div className="space-y-5">
          <div className="rounded-2xl border border-lime-300/30 bg-lime-300/10 p-5">
            <p className="leading-7 text-lime-100">{success}</p>
            <p className="mt-3 text-sm leading-6 text-slate-300">
              The temporary password is not displayed here. It expires in 24 hours, and you’ll choose a new password after signing in.
            </p>
          </div>
          <Link className="block text-center text-sm font-semibold text-lime-300 hover:text-lime-200" to="/login">
            Continue to sign in
          </Link>
        </div>
      ) : (
        <div className="space-y-5">
          <form className="space-y-5" onSubmit={submit}>
            <label className="block space-y-2 text-sm font-medium">
              Student name
              <input
                className="form-input"
                name="name"
                autoComplete="name"
                value={form.name}
                onChange={updateField}
                minLength={2}
                maxLength={80}
                required
                placeholder="Your full name"
              />
            </label>
            <label className="block space-y-2 text-sm font-medium">
              College email
              <input
                className="form-input"
                type="email"
                name="email"
                autoComplete="email"
                value={form.email}
                onChange={updateField}
                maxLength={254}
                required
                placeholder="you@college.edu"
              />
            </label>
            <label className="block space-y-2 text-sm font-medium">
              USN
              <input
                className="form-input uppercase"
                name="usn"
                autoComplete="username"
                value={form.usn}
                onChange={updateField}
                minLength={10}
                maxLength={10}
                pattern="1GA[0-9]{2}[A-Za-z]{2}[0-9]{3}"
                required
                placeholder="e.g. 1GA24CS035"
              />
            </label>
            {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
            <button className="primary-button w-full" disabled={loading} type="submit">
              {loading ? 'Sending credentials...' : 'Create account'}
            </button>
          </form>

          <div className="text-center text-sm text-slate-400">
            Already registered?{' '}
            <Link className="font-semibold text-lime-300 hover:text-lime-200" to="/login">Sign in</Link>
          </div>

          <div className="border-t border-slate-800 pt-4">
            <button
              type="button"
              className="w-full text-center text-sm text-slate-400 underline decoration-slate-600 underline-offset-4 hover:text-slate-200"
              onClick={() => setShowResend(!showResend)}
            >
              Already started registration? Resend credentials
            </button>
            {showResend && (
              <form className="mt-4 space-y-3" onSubmit={submitResend}>
                <p className="text-xs leading-5 text-slate-500">
                  Enter the same college email and USN you used to register.
                </p>
                <label className="block space-y-2 text-sm font-medium">
                  College email
                  <input
                    className="form-input"
                    type="email"
                    value={form.email}
                    onChange={(event) => setForm({ ...form, email: event.target.value })}
                    required
                    placeholder="you@college.edu"
                  />
                </label>
                <label className="block space-y-2 text-sm font-medium">
                  USN
                  <input
                    className="form-input uppercase"
                    value={form.usn}
                    onChange={(event) => setForm({ ...form, usn: event.target.value })}
                    minLength={10}
                    maxLength={10}
                    required
                    placeholder="e.g. 1GA24CS035"
                  />
                </label>
                {resendMessage && <p role="status" className="text-sm text-lime-200">{resendMessage}</p>}
                <button className="primary-button w-full" disabled={resending} type="submit">
                  {resending ? 'Sending...' : 'Resend credentials'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </AuthLayout>
  )
}
