import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import RideNavigation from '../components/RideNavigation.jsx'
import LocationMapPicker, { LocationMapPreview } from '../components/LocationMapPicker.jsx'
import { fetchStudentProfile } from '../services/authService.js'
import { createRide, fetchRide, updateRide } from '../services/rideService.js'

const emptyForm = {
  source: '',
  sourceCoordinates: null,
  destination: '',
  destinationCoordinates: null,
  departureAt: '',
  passengerCapacity: '3',
  notes: '',
  genderPreference: 'any_gender',
  vehicleCategory: 'economy_cab',
}

function toLocalDateTime(value) {
  const date = new Date(value)
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
  return date.toISOString().slice(0, 16)
}

function getLocalDateTimeMinimum() {
  const date = new Date(Date.now() + 60_000)
  date.setSeconds(0, 0)
  return toLocalDateTime(date)
}

export default function RideFormPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const editing = Boolean(id)
  const [form, setForm] = useState(emptyForm)
  const [pickerField, setPickerField] = useState('')
  const [loading, setLoading] = useState(editing)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notCreator, setNotCreator] = useState(false)
  const [notEditable, setNotEditable] = useState(false)
  const minimumDeparture = getLocalDateTimeMinimum()

  useEffect(() => {
    let active = true
    const loadForm = async () => {
      try {
        const [profile, rideResult] = await Promise.all([
          fetchStudentProfile(),
          editing ? fetchRide(id) : Promise.resolve(null),
        ])
        if (!active) return
        if (rideResult && !rideResult.isCreator) {
          setNotCreator(true)
          return
        }
        const ride = rideResult?.ride
        if (ride && ride.status !== 'Open') {
          setNotEditable(true)
          return
        }
        setForm(ride ? {
          source: ride.source,
          sourceCoordinates: ride.sourceCoordinates || null,
          destination: ride.destination,
          destinationCoordinates: ride.destinationCoordinates || null,
          departureAt: toLocalDateTime(ride.departureAt),
          passengerCapacity: String(ride.passengerCapacity),
          notes: ride.notes || '',
          genderPreference: ride.genderPreference,
          vehicleCategory: ride.vehicleCategory || 'economy_cab',
        } : {
          ...emptyForm,
          genderPreference: profile.genderConnectionPreference || 'any_gender',
        })
      } catch (requestError) {
        if (active) setError(requestError.message)
      } finally {
        if (active) setLoading(false)
      }
    }
    loadForm()
    return () => {
      active = false
    }
  }, [editing, id])

  const updateField = (event) => {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  const confirmLocation = ({ name, coordinates }) => {
    setForm((current) => ({
      ...current,
      [pickerField]: name,
      [`${pickerField}Coordinates`]: coordinates,
    }))
    setPickerField('')
  }

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    const source = form.source.trim()
    const destination = form.destination.trim()
    if (source.length < 2 || source.length > 120 || destination.length < 2 || destination.length > 120) {
      setError('Source and destination must each be between 2 and 120 characters.')
      return
    }
    if (source.toLowerCase() === destination.toLowerCase()) {
      setError('Source and destination must be different.')
      return
    }
    const validCoordinates = (coordinates) => Array.isArray(coordinates) &&
      coordinates.length === 2 &&
      Number.isFinite(coordinates[0]) &&
      Number.isFinite(coordinates[1]) &&
      coordinates[0] >= -180 && coordinates[0] <= 180 &&
      coordinates[1] >= -90 && coordinates[1] <= 90
    if (!editing && (!validCoordinates(form.sourceCoordinates) || !validCoordinates(form.destinationCoordinates))) {
      setError('Select both pickup and destination points on the map.')
      return
    }
    if (
      (form.sourceCoordinates && !validCoordinates(form.sourceCoordinates)) ||
      (form.destinationCoordinates && !validCoordinates(form.destinationCoordinates))
    ) {
      setError('The selected map coordinates are invalid. Please select the location again.')
      return
    }
    if (!form.departureAt || new Date(form.departureAt).getTime() <= Date.now()) {
      setError('Choose a departure time in the future.')
      return
    }
    const capacity = Number(form.passengerCapacity)
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 4) {
      setError('Passenger capacity must be between 1 and 4.')
      return
    }
    if (form.notes.trim().length > 500) {
      setError('Additional notes must be 500 characters or fewer.')
      return
    }

    setSaving(true)
    try {
      const rideData = {
        source,
        destination,
        departureAt: new Date(form.departureAt).toISOString(),
        passengerCapacity: capacity,
        notes: form.notes.trim(),
        genderPreference: form.genderPreference,
        vehicleCategory: form.vehicleCategory,
        ...(form.sourceCoordinates ? { sourceCoordinates: form.sourceCoordinates } : {}),
        ...(form.destinationCoordinates ? { destinationCoordinates: form.destinationCoordinates } : {}),
      }
      const result = editing ? await updateRide(id, rideData) : await createRide(rideData)
      navigate(editing ? `/rides/${id}` : '/rides/mine', {
        replace: true,
        state: { message: result.message, routeMessage: result.routeMessage },
      })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="min-h-screen bg-slate-950 px-5 py-8 text-slate-100 sm:px-8">
      <header className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4">
        <Link to="/dashboard" className="flex items-center gap-3 font-semibold tracking-tight">
          <span className="grid size-10 place-items-center rounded-xl bg-lime-300 text-lg font-black text-slate-950">R</span>
          RideEase
        </Link>
        <RideNavigation />
      </header>

      <section className="mx-auto mt-12 max-w-2xl">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-lime-300">
          {editing ? 'Manage your ride' : 'Coordinate a shared ride'}
        </p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight">
          {editing ? 'Edit ride' : 'Create a ride'}
        </h1>
        <p className="mt-3 text-slate-400">
          RideEase helps students coordinate public-hire cabs and auto-rickshaws. It does not book vehicles.
        </p>

        {loading ? (
          <p className="mt-8 animate-pulse text-sm text-slate-400">Loading ride details...</p>
        ) : notCreator ? (
          <div className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <p className="text-sm text-slate-300">Only the ride creator can edit this ride.</p>
            <Link className="mt-4 inline-block text-sm font-semibold text-lime-300" to="/rides">Browse rides</Link>
          </div>
        ) : notEditable ? (
          <div className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <p className="text-sm text-slate-300">Only open rides can be edited.</p>
            <Link className="mt-4 inline-block text-sm font-semibold text-lime-300" to={`/rides/${id}`}>Back to ride details</Link>
          </div>
        ) : error && editing && !form.source ? (
          <div className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <p role="alert" className="text-sm text-rose-300">{error}</p>
            <Link className="mt-4 inline-block text-sm font-semibold text-lime-300" to="/rides/mine">Back to my rides</Link>
          </div>
        ) : (
          <form className="mt-8 space-y-5 rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-7" onSubmit={submit}>
            <div className="space-y-2 text-sm font-medium">
              <label htmlFor="source">Pickup location name</label>
              <input
                className="form-input"
                id="source"
                name="source"
                value={form.source}
                onChange={updateField}
                minLength={2}
                maxLength={120}
                required
                placeholder="Enter a readable pickup name"
              />
              <button className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 hover:border-slate-500" onClick={() => setPickerField('source')} type="button">
                {form.sourceCoordinates ? 'Edit Pickup on Map' : 'Select Pickup on Map'}
              </button>
              {form.sourceCoordinates && (
                <span className="block text-xs font-normal text-lime-200">
                  Map point confirmed · {form.sourceCoordinates[1].toFixed(6)}, {form.sourceCoordinates[0].toFixed(6)}
                </span>
              )}
            </div>
            <div className="space-y-2 text-sm font-medium">
              <label htmlFor="destination">Destination location name</label>
              <input
                className="form-input"
                id="destination"
                name="destination"
                value={form.destination}
                onChange={updateField}
                minLength={2}
                maxLength={120}
                required
                placeholder="Enter a readable destination name"
              />
              <button className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 hover:border-slate-500" onClick={() => setPickerField('destination')} type="button">
                {form.destinationCoordinates ? 'Edit Destination on Map' : 'Select Destination on Map'}
              </button>
              {form.destinationCoordinates && (
                <span className="block text-xs font-normal text-lime-200">
                  Map point confirmed · {form.destinationCoordinates[1].toFixed(6)}, {form.destinationCoordinates[0].toFixed(6)}
                </span>
              )}
            </div>
            <p className="-mt-2 text-xs leading-5 text-slate-500">
              Select and confirm both map points. You can edit each readable location name without changing its coordinates.
            </p>
            {!pickerField && form.sourceCoordinates && form.destinationCoordinates && (
              <section className="space-y-3" aria-label="Selected route preview">
                <h2 className="text-sm font-semibold text-slate-200">Selected pickup and destination</h2>
                <LocationMapPreview
                  destinationCoordinates={form.destinationCoordinates}
                  sourceCoordinates={form.sourceCoordinates}
                />
              </section>
            )}
            <div className="grid gap-5 sm:grid-cols-2">
              <label className="block space-y-2 text-sm font-medium">
                Departure date & time
                <input
                  className="form-input"
                  type="datetime-local"
                  name="departureAt"
                  value={form.departureAt}
                  onChange={updateField}
                  min={minimumDeparture}
                  required
                />
              </label>
              <label className="block space-y-2 text-sm font-medium">
                Available passenger seats
                <select className="form-input" name="passengerCapacity" value={form.passengerCapacity} onChange={updateField}>
                  {[1, 2, 3, 4].map((capacity) => (
                    <option key={capacity} value={capacity}>{capacity} {capacity === 1 ? 'seat' : 'seats'}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="block space-y-2 text-sm font-medium">
              Vehicle / fare category
              <select className="form-input" name="vehicleCategory" value={form.vehicleCategory} onChange={updateField}>
                <option value="economy_cab">Cab — economy (estimate)</option>
                <option value="next_cab">Cab — next category (estimate)</option>
                <option value="auto">Auto (estimate)</option>
              </select>
              <span className="block text-xs font-normal leading-5 text-slate-500">
                Used only to estimate a shared public-hire fare. RideEase does not book a vehicle or quote a live fare.
              </span>
            </label>
            <label className="block space-y-2 text-sm font-medium">
              Co-passenger preference
              <select className="form-input" name="genderPreference" value={form.genderPreference} onChange={updateField} required>
                <option value="same_gender">Same gender only</option>
                <option value="any_gender">Any gender</option>
              </select>
              <span className="block text-xs font-normal leading-5 text-slate-500">
                Defaults to your saved profile preference. It is not shown on public ride listings.
              </span>
            </label>
            <label className="block space-y-2 text-sm font-medium">
              Additional notes <span className="font-normal text-slate-500">(optional)</span>
              <textarea
                className="form-input min-h-24 resize-y"
                name="notes"
                value={form.notes}
                onChange={updateField}
                maxLength={500}
                placeholder="Meeting point or other useful details"
              />
              <span className="block text-right text-xs font-normal text-slate-500">{form.notes.length}/500</span>
            </label>
            {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <Link className="rounded-xl border border-slate-700 px-5 py-3 text-center text-sm font-semibold text-slate-200 hover:border-slate-500" to={editing ? `/rides/${id}` : '/rides'}>
                Cancel
              </Link>
              <button className="primary-button w-full sm:w-auto" disabled={saving} type="submit">
                {saving ? 'Saving ride...' : editing ? 'Save changes' : 'Create ride'}
              </button>
            </div>
          </form>
        )}
        {pickerField && (
          <LocationMapPicker
            currentCoordinates={form[`${pickerField}Coordinates`]}
            currentName={form[pickerField]}
            field={pickerField}
            onClose={() => setPickerField('')}
            onConfirm={confirmLocation}
          />
        )}
      </section>
    </main>
  )
}
