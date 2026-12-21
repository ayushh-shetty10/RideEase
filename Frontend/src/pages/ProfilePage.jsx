import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchProfile, updatePreferences, updateProfile } from '../services/authService.js'

const preferenceLabels = {
  same_gender: 'Same gender only',
  any_gender: 'Any gender',
}

const createDraft = (profile) => ({
  name: profile.name,
  gender: profile.gender || '',
  genderConnectionPreference: profile.genderConnectionPreference,
})

export default function ProfilePage() {
  const [profile, setProfile] = useState(null)
  const [draft, setDraft] = useState({ name: '', gender: '', genderConnectionPreference: 'any_gender' })
  const [editing, setEditing] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    let active = true
    fetchProfile()
      .then((result) => {
        if (!active) return
        setProfile(result)
        setDraft(createDraft(result))
      })
      .catch((requestError) => {
        if (active) setError(requestError.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const cancelEdit = () => {
    setDraft(createDraft(profile))
    setEditing(false)
    setError('')
    setSuccess('')
  }

  const saveChanges = async (event) => {
    event.preventDefault()
    if (!profile || saving) return
    setError('')
    setSuccess('')

    const cleanName = draft.name.trim()
    if (cleanName.length < 2 || cleanName.length > 80) {
      setError('Name must be between 2 and 80 characters.')
      return
    }
    if (!['male', 'female'].includes(draft.gender)) {
      setError('Choose a gender to save your connection preference.')
      return
    }
    if (!['same_gender', 'any_gender'].includes(draft.genderConnectionPreference)) {
      setError('Choose a valid gender connection preference.')
      return
    }

    setSaving(true)
    try {
      let updatedProfile = profile
      if (cleanName !== profile.name) {
        const result = await updateProfile(cleanName)
        updatedProfile = { ...updatedProfile, ...result.profile }
      }
      if (
        draft.gender !== profile.gender ||
        draft.genderConnectionPreference !== profile.genderConnectionPreference
      ) {
        const result = await updatePreferences({
          gender: draft.gender,
          genderConnectionPreference: draft.genderConnectionPreference,
        })
        updatedProfile = { ...updatedProfile, ...result.preferences }
      }
      setProfile(updatedProfile)
      setDraft(createDraft(updatedProfile))
      setEditing(false)
      setSuccess('Profile changes saved successfully.')
    } catch (requestError) {
      setError(requestError.message)
      try {
        const latestProfile = await fetchProfile()
        setProfile(latestProfile)
      } catch (refreshError) {
        setError(`${requestError.message} Saved values could not be refreshed: ${refreshError.message}`)
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="min-h-screen bg-slate-950 px-5 py-8 text-slate-100 sm:px-8">
      <header className="mx-auto flex max-w-3xl items-center justify-between">
        <Link to="/dashboard" className="flex items-center gap-3 font-semibold tracking-tight">
          <span className="grid size-10 place-items-center rounded-xl bg-lime-300 text-lg font-black text-slate-950">R</span>
          RideEase
        </Link>
        <Link to="/dashboard" className="text-sm text-slate-400 hover:text-white">Back to dashboard</Link>
      </header>

      <section className="mx-auto mt-12 max-w-3xl">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-lime-300">Your account</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight">Profile & preferences</h1>
        <p className="mt-3 text-slate-400">Manage the details and connection preference used for future ride matching.</p>

        {loading ? (
          <p className="mt-8 animate-pulse text-sm text-slate-400">Loading your profile...</p>
        ) : !profile ? (
          <p role="alert" className="mt-8 text-sm text-rose-300">{error || 'Profile could not be loaded.'}</p>
        ) : (
          <form
            className="mt-8 space-y-6"
            onSubmit={saveChanges}
          >
            <section className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-semibold">Student details</h2>
                {!editing && (
                  <button
                    type="button"
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-sm font-medium text-slate-200 transition hover:border-lime-300/60 hover:text-lime-200"
                    onClick={() => {
                      setDraft(createDraft(profile))
                      setEditing(true)
                      setError('')
                      setSuccess('')
                    }}
                    aria-label="Edit profile"
                  >
                    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="size-4">
                      <path d="m13.5 3.5 3 3M3.5 16.5l3.2-.7L16 6.5a2.1 2.1 0 0 0-3-3L3.7 12.8l-.2 3.7Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    Edit profile
                  </button>
                )}
              </div>

              <label className="block space-y-2 text-sm font-medium">
                Name
                {editing ? (
                  <input
                    className="form-input"
                    value={draft.name}
                    onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                    minLength={2}
                    maxLength={80}
                    required
                    autoFocus
                  />
                ) : (
                  <p className="rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3 text-slate-200">{profile.name}</p>
                )}
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="text-sm font-medium text-slate-300">USN</p>
                  <p className="mt-2 break-all text-sm text-slate-400">{profile.usn}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-slate-300">College email</p>
                  <p className="mt-2 break-all text-sm text-slate-400">{profile.email}</p>
                </div>
              </div>
            </section>

            <section className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
              <div>
                <h2 className="text-lg font-semibold">Gender connection preference</h2>
                <p className="mt-1 text-sm leading-6 text-slate-400">
                  Your gender and preference are private to you and are not shown on public pages.
                </p>
              </div>
              <fieldset className="space-y-3">
                <legend className="mb-2 text-sm font-medium">Your gender</legend>
                {!editing && (
                  <p className="text-sm text-slate-400">
                    {profile.gender ? `${profile.gender[0].toUpperCase()}${profile.gender.slice(1)}` : 'Not set'}
                  </p>
                )}
                {[
                  ['male', 'Male'],
                  ['female', 'Female'],
                ].map(([value, label]) => (
                  <label key={value} className={`flex items-center gap-3 rounded-xl border border-slate-800 px-4 py-3 text-sm ${editing ? 'cursor-pointer hover:border-slate-600' : 'cursor-default'}`}>
                    <input
                      type="radio"
                      name="gender"
                      value={value}
                      checked={draft.gender === value}
                      onChange={(event) => setDraft({ ...draft, gender: event.target.value })}
                      disabled={!editing || saving}
                      required={editing}
                      className="accent-lime-300 disabled:opacity-70"
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
              <fieldset className="space-y-3">
                <legend className="mb-2 text-sm font-medium">Who are you comfortable connecting with?</legend>
                {[
                  ['same_gender', 'Same gender only'],
                  ['any_gender', 'Any gender'],
                ].map(([value, label]) => (
                  <label key={value} className={`flex items-center gap-3 rounded-xl border border-slate-800 px-4 py-3 text-sm ${editing ? 'cursor-pointer hover:border-slate-600' : 'cursor-default'}`}>
                    <input
                      type="radio"
                      name="genderConnectionPreference"
                      value={value}
                      checked={draft.genderConnectionPreference === value}
                      onChange={(event) => setDraft({ ...draft, genderConnectionPreference: event.target.value })}
                      disabled={!editing || saving}
                      className="accent-lime-300 disabled:opacity-70"
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
              {!editing && (
                <p className="text-xs text-slate-500">
                  Current preference: {preferenceLabels[profile.genderConnectionPreference]}
                </p>
              )}
            </section>

            {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
            {success && <p role="status" className="rounded-xl border border-lime-300/20 bg-lime-300/10 px-4 py-3 text-sm text-lime-200">{success}</p>}

            {editing && (
              <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  className="rounded-xl border border-slate-700 px-5 py-3 text-sm font-semibold text-slate-200 transition hover:border-slate-500 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                  onClick={cancelEdit}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button className="primary-button w-full sm:w-auto" disabled={saving} type="submit">
                  {saving ? 'Saving changes...' : 'Save changes'}
                </button>
              </div>
            )}
          </form>
        )}
      </section>
    </main>
  )
}
