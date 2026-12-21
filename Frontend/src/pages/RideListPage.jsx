import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import RideNavigation from '../components/RideNavigation.jsx'
import LocationMapPicker from '../components/LocationMapPicker.jsx'
import {
  acceptJoinRequest,
  cancelJoinRequest,
  cancelRide,
  createJoinRequest,
  fetchAvailableRides,
  fetchIncomingJoinRequests,
  fetchJoinedRides,
  fetchMyRides,
  fetchSentJoinRequests,
  leaveJoinedRide,
  rejectJoinRequest,
  searchAvailableRides,
  estimateJoinFare,
} from '../services/rideService.js'

const statusStyles = {
  Open: 'border-lime-300/30 bg-lime-300/10 text-lime-200',
  Full: 'border-amber-300/30 bg-amber-300/10 text-amber-200',
  Cancelled: 'border-rose-300/30 bg-rose-300/10 text-rose-200',
  Completed: 'border-slate-600 bg-slate-800 text-slate-300',
  Closed: 'border-slate-600 bg-slate-800 text-slate-300',
}

function formatDeparture(value) {
  return new Date(value).toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function RideCard({ entry, mine, onCancel, onJoin, joiningId }) {
  const { ride } = entry
  return (
    <article className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xl font-semibold">{ride.source} <span className="text-lime-300">→</span> {ride.destination}</p>
          <p className="mt-2 text-sm text-slate-400">{formatDeparture(ride.departureAt)}</p>
        </div>
        <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusStyles[ride.status] || statusStyles.Open}`}>
          {ride.status}
        </span>
      </div>
      {entry.matchType && (
        <div className="mt-3">
          <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${entry.matchType === 'same_destination' ? 'border-lime-300/30 bg-lime-300/10 text-lime-200' : 'border-amber-300/30 bg-amber-300/10 text-amber-200'}`}>
            {entry.matchType === 'same_destination' ? 'Same destination' : 'Middle stop ride'}
          </span>
          {entry.searchedDestination?.name && (
            <p className="mt-2 text-sm text-slate-400">Searched drop-off: {entry.searchedDestination.name}</p>
          )}
        </div>
      )}
      <div className="mt-5 grid gap-3 text-sm text-slate-300 sm:grid-cols-2">
        <p>Available seats: <span className="font-semibold text-white">{ride.availableSeats ?? ride.passengerCapacity}</span></p>
        <p>Ride created by: <span className="font-semibold text-white">{ride.creator?.name || 'Student'}</span></p>
      </div>
      <p className="mt-3 text-sm text-slate-400">
        Passengers: {ride.passengers.length ? ride.passengers.map((passenger) => passenger.name).join(', ') : 'None yet'}
      </p>
      {entry.matchType === 'middle_stop' && (
        <p className="mt-3 text-sm text-slate-300">Creator continues to {ride.destination}. Your searched stop is {entry.searchedDestination?.name}.</p>
      )}
      {Number.isFinite(entry.studentShareRupees) && (
        <p className="mt-3 text-sm text-lime-200">
          Estimated share to {entry.matchType === 'middle_stop' ? entry.searchedDestination?.name : ride.destination}: ₹{Number(entry.studentShareRupees).toFixed(2)}
          {Number.isFinite(entry.estimatedTotalFareRupees) ? ` · trip estimate ₹${Number(entry.estimatedTotalFareRupees).toFixed(2)}` : ''}
        </p>
      )}
      {Number.isFinite(entry.departureDeltaMinutes) && (
        <p className="mt-1 text-xs text-slate-400">Departs {entry.departureDeltaMinutes} min from your chosen time</p>
      )}
      {entry.matchType && <p className="mt-1 text-xs text-slate-500">Estimated only — actual fare may vary. Surge, tolls and waiting charges are excluded.</p>}
      {ride.notes && <p className="mt-4 line-clamp-2 text-sm leading-6 text-slate-400">{ride.notes}</p>}
      <div className="mt-5 flex flex-wrap gap-3">
        <Link className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 hover:border-slate-500" to={`/rides/${ride.id}`}>
          Ride details
        </Link>
        {entry.isCreator ? (
          <span className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-300">Your created ride</span>
        ) : !mine && (entry.isPassenger || entry.myJoinRequestStatus === 'Accepted') ? (
          <span className="rounded-xl border border-lime-300/30 px-4 py-2 text-sm font-semibold text-lime-200">Joined</span>
        ) : !mine && entry.myJoinRequestStatus === 'Pending' ? (
          <span className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-300">Request sent</span>
        ) : !mine && ride.status === 'Open' && (
          <button type="button" disabled={Boolean(joiningId)} onClick={() => onJoin(entry)} className="rounded-xl bg-lime-300 px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-60">
            {joiningId === ride.id ? 'Sending...' : 'Request to Join'}
          </button>
        )}
        {mine && ['Open', 'Full'].includes(ride.status) && (
          <>
            <Link className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 hover:border-slate-500" to={`/rides/${ride.id}/edit`}>
              Edit
            </Link>
            <button
              type="button"
              onClick={() => onCancel(ride.id)}
              className="rounded-xl border border-rose-300/30 px-4 py-2 text-sm font-semibold text-rose-200 hover:bg-rose-300/10"
            >
              Cancel ride
            </button>
          </>
        )}
      </div>
    </article>
  )
}

export default function RideListPage({ mine = false, mode = 'available' }) {
  const location = useLocation()
  const [rides, setRides] = useState([])
  const [loading, setLoading] = useState(true)
  const [cancellingId, setCancellingId] = useState('')
  const [joiningId, setJoiningId] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState(location.state?.message || '')
  const [routeMessage, setRouteMessage] = useState(location.state?.routeMessage || '')
  const [searchPickup, setSearchPickup] = useState({ name: '', coordinates: null })
  const [searchDestination, setSearchDestination] = useState({ name: '', coordinates: null })
  const [searchDate, setSearchDate] = useState('')
  const [searchTime, setSearchTime] = useState('')
  const [searchPicker, setSearchPicker] = useState('')
  const searchRef = useRef(null)
  const [searching, setSearching] = useState(false)
  const [joinEntry, setJoinEntry] = useState(null)
  const [dropOffChoice, setDropOffChoice] = useState('')
  const [provisionalFare, setProvisionalFare] = useState(null)
  const [fareNote, setFareNote] = useState('')

  const applyListResult = (result) => {
    setRides(mode === 'sent' || mode === 'incoming'
      ? result.requests
      : result.rides)
  }

  const loadCurrentList = async () => {
    if (!mine && mode === 'available' && searchRef.current) {
      const result = await searchAvailableRides(searchRef.current)
      setRides(result.rides)
      return
    }
    const result = mode === 'sent'
      ? await fetchSentJoinRequests()
      : mode === 'incoming'
        ? await fetchIncomingJoinRequests()
        : mode === 'joined'
          ? await fetchJoinedRides()
          : mine ? await fetchMyRides() : await fetchAvailableRides()
    applyListResult(result)
  }

  useEffect(() => {
    let active = true
    const load = async (background) => {
      try {
        if (!mine && mode === 'available' && searchRef.current) {
          const result = await searchAvailableRides(searchRef.current)
          if (active) setRides(result.rides)
          return
        }
        const result = mode === 'sent'
          ? await fetchSentJoinRequests()
          : mode === 'incoming'
            ? await fetchIncomingJoinRequests()
            : mode === 'joined'
              ? await fetchJoinedRides()
              : mine ? await fetchMyRides() : await fetchAvailableRides()
        if (active) applyListResult(result)
      } catch (requestError) {
        if (active && !background) setError(requestError.message)
      } finally {
        if (active && !background) setLoading(false)
      }
    }
    load(false)
    const interval = setInterval(() => load(true), 60000)
    return () => {
      active = false
      clearInterval(interval)
    }
  }, [mine, mode])

  useEffect(() => {
    const deadlines = rides.map((entry) => {
      const ride = entry.ride || entry
      return ride?.cancelledVisibleUntil ? new Date(ride.cancelledVisibleUntil).getTime() : NaN
    }).filter((time) => Number.isFinite(time) && time > Date.now())
    if (!deadlines.length) return undefined
    const timer = setTimeout(() => {
      loadCurrentList().catch((requestError) => setError(requestError.message))
    }, Math.min(...deadlines) - Date.now() + 500)
    return () => clearTimeout(timer)
  }, [rides, mine, mode])

  const confirmSearchLocation = ({ name, coordinates }) => {
    if (searchPicker === 'pickup') setSearchPickup({ name, coordinates })
    if (searchPicker === 'destination') setSearchDestination({ name, coordinates })
    setSearchPicker('')
  }

  const handleRideSearch = async (event) => {
    event.preventDefault()
    const pickupName = searchPickup.name.trim()
    const destinationName = searchDestination.name.trim()
    if (pickupName.length < 2 || destinationName.length < 2 || !searchPickup.coordinates || !searchDestination.coordinates) {
      setError('Enter a source and destination, then confirm both points on the map.')
      return
    }
    if (!searchDate || !searchTime) {
      setError('Choose a travel date and departure time.')
      return
    }
    const departureAt = new Date(`${searchDate}T${searchTime}`)
    if (Number.isNaN(departureAt.getTime())) {
      setError('Choose a valid travel date and departure time.')
      return
    }
    const search = {
      pickupName,
      pickupCoordinates: searchPickup.coordinates,
      destinationName,
      destinationCoordinates: searchDestination.coordinates,
      departureAt: departureAt.toISOString(),
    }
    setSearching(true)
    setError('')
    try {
      const result = await searchAvailableRides(search)
      searchRef.current = search
      setRides(result.rides)
      setMessage(result.message)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSearching(false)
    }
  }

  const handleCancel = async (id) => {
    if (cancellingId || !window.confirm('Cancel this ride? This cannot be undone.')) return
    setCancellingId(id)
    setError('')
    setMessage('')
    try {
      const result = await cancelRide(id)
      setMessage(result.message)
      setRouteMessage('')
      const refreshed = mine ? await fetchMyRides() : await fetchAvailableRides()
      setRides(refreshed.rides)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setCancellingId('')
    }
  }

  const reload = async () => {
    const result = mode === 'sent'
      ? await fetchSentJoinRequests()
      : mode === 'incoming'
        ? await fetchIncomingJoinRequests()
        : mode === 'joined'
          ? await fetchJoinedRides()
          : await fetchMyRides()
    setRides(mode === 'sent' || mode === 'incoming' ? result.requests : result.rides)
  }

  const loadProvisionalFare = async (entry, choice) => {
    const distance = choice === 'middle'
      ? entry.middleStopDistanceMeters
      : entry.ride.route?.distanceMeters
    if (!Number.isFinite(Number(distance)) || Number(distance) <= 0) {
      setProvisionalFare(null)
      setFareNote('Fare estimate is unavailable until this drop-off is validated on the stored route.')
      return
    }
    try {
      const result = await estimateJoinFare(entry.ride.id, Number(distance))
      const you = result.estimate?.breakdown?.find((item) => item.name === 'You')
      setProvisionalFare({
        share: result.studentShareRupees,
        distanceMeters: you?.distanceMeters ?? Number(distance),
        total: result.estimate?.totalFareRupees,
      })
      setFareNote('Provisional amount based on current accepted passengers plus you. Pending requests are not included.')
    } catch (requestError) {
      setProvisionalFare(null)
      setFareNote(requestError.message)
    }
  }

  const openJoinConfirmation = (entry) => {
    const choice = entry.matchType === 'middle_stop' ? '' : 'final'
    setDropOffChoice(choice)
    setProvisionalFare(null)
    setFareNote('')
    setJoinEntry(entry)
    if (choice === 'final') loadProvisionalFare(entry, 'final')
  }

  const chooseDropOff = (choice) => {
    setDropOffChoice(choice)
    setError('')
    if (joinEntry) loadProvisionalFare(joinEntry, choice)
  }

  const submitJoin = async () => {
    if (!joinEntry || joiningId) return
    const ride = joinEntry.ride
    if (joinEntry.matchType === 'middle_stop' && !dropOffChoice) {
      setError('Select a drop-off option before sending the request.')
      return
    }
    if (joiningId) return
    setJoiningId(ride.id)
    setError('')
    setMessage('')
    try {
      const destination = joinEntry.matchType === 'middle_stop'
        ? dropOffChoice === 'middle'
          ? {
              pickupName: joinEntry.searched?.pickup?.name || searchPickup.name,
              pickupCoordinates: joinEntry.searched?.pickup?.coordinates || searchPickup.coordinates,
              dropOffName: joinEntry.searchedDestination.name,
              dropOffCoordinates: joinEntry.searchedDestination.coordinates,
              dropOffType: 'middle',
            }
          : {
              pickupName: joinEntry.searched?.pickup?.name || searchPickup.name,
              pickupCoordinates: joinEntry.searched?.pickup?.coordinates || searchPickup.coordinates,
              dropOffName: ride.destination,
              dropOffCoordinates: ride.destinationCoordinates,
              dropOffType: 'final',
            }
        : joinEntry.matchType === 'same_destination'
          ? {
              pickupName: joinEntry.searched?.pickup?.name || searchPickup.name,
              pickupCoordinates: joinEntry.searched?.pickup?.coordinates || searchPickup.coordinates,
              dropOffName: ride.destination,
              dropOffCoordinates: ride.destinationCoordinates,
              dropOffType: 'final',
            }
          : {
              pickupName: ride.source,
              pickupCoordinates: ride.sourceCoordinates,
              dropOffName: ride.destination,
              dropOffCoordinates: ride.destinationCoordinates,
              dropOffType: 'final',
            }
      const result = await createJoinRequest(ride.id, destination)
      setMessage(result.message)
      setRides((current) => current.map((entry) => entry.ride.id === ride.id
        ? { ...entry, myJoinRequestStatus: 'Pending' }
        : entry))
      setJoinEntry(null)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setJoiningId('')
    }
  }

  const handleRequestAction = async (id, action) => {
    if (cancellingId) return
    setCancellingId(id)
    setError('')
    setMessage('')
    try {
      const result = action === 'accept'
        ? await acceptJoinRequest(id)
        : action === 'reject'
          ? await rejectJoinRequest(id)
          : await cancelJoinRequest(id)
      setMessage(result.message)
      await reload()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setCancellingId('')
    }
  }

  const handleLeave = async (rideId) => {
    if (cancellingId || !window.confirm('Leave this ride?')) return
    setCancellingId(rideId)
    setError('')
    try {
      const result = await leaveJoinedRide(rideId)
      setMessage(result.message)
      await reload()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setCancellingId('')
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

      <section className="mx-auto mt-12 max-w-5xl">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-lime-300">
          {mode === 'incoming' ? 'Ride management' : 'Your ride coordination'}
        </p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight">
          {mode === 'sent' ? 'My join requests' : mode === 'incoming' ? 'Incoming requests' : mode === 'joined' ? 'My joined rides' : mine ? 'My rides' : 'Available rides'}
        </h1>
        <p className="mt-3 max-w-2xl text-slate-400">
          {mine
            ? 'Manage the rides you have created. Only open rides can be edited or cancelled.'
            : mode === 'sent'
              ? 'Track pending, accepted, rejected and cancelled join requests.'
              : mode === 'incoming'
                ? 'Review and respond to students requesting to join your rides.'
                : mode === 'joined'
                  ? 'View accepted rides, confirmed passengers and available seats.'
                  : 'Find students coordinating a public-hire cab or auto-rickshaw for a similar trip.'}
        </p>

        {message && <p role="status" className="mt-6 rounded-xl border border-lime-300/20 bg-lime-300/10 px-4 py-3 text-sm text-lime-200">{message}</p>}
        {routeMessage && <p role="status" className="mt-3 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-slate-300">{routeMessage}</p>}
        {error && <p role="alert" className="mt-6 rounded-xl border border-rose-300/20 bg-rose-300/10 px-4 py-3 text-sm text-rose-200">{error}</p>}

        {!mine && mode === 'available' && (
          <form onSubmit={handleRideSearch} className="mt-6 grid gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label className="block text-sm text-slate-300" htmlFor="search-source">Source</label>
              <input
                id="search-source"
                className="form-input w-full"
                maxLength={120}
                value={searchPickup.name}
                onChange={(event) => setSearchPickup((current) => ({ ...current, name: event.target.value }))}
                placeholder="Pickup name"
              />
              <button type="button" onClick={() => setSearchPicker('pickup')} className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200">
                Choose on Map
              </button>
              {searchPickup.coordinates && <p className="text-xs text-lime-200">Map point confirmed · {searchPickup.coordinates[1].toFixed(5)}, {searchPickup.coordinates[0].toFixed(5)}</p>}
            </div>
            <div className="space-y-2">
              <label className="block text-sm text-slate-300" htmlFor="search-destination">Destination</label>
              <input
                id="search-destination"
                className="form-input w-full"
                maxLength={120}
                value={searchDestination.name}
                onChange={(event) => setSearchDestination((current) => ({ ...current, name: event.target.value }))}
                placeholder="Destination name"
              />
              <button type="button" onClick={() => setSearchPicker('destination')} className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200">
                Choose on Map
              </button>
              {searchDestination.coordinates && <p className="text-xs text-lime-200">Map point confirmed · {searchDestination.coordinates[1].toFixed(5)}, {searchDestination.coordinates[0].toFixed(5)}</p>}
            </div>
            <label className="block space-y-2 text-sm text-slate-300">
              Travel date
              <input className="form-input w-full" type="date" value={searchDate} onChange={(event) => setSearchDate(event.target.value)} required />
            </label>
            <label className="block space-y-2 text-sm text-slate-300">
              Departure time
              <input className="form-input w-full" type="time" value={searchTime} onChange={(event) => setSearchTime(event.target.value)} required />
            </label>
            <div className="sm:col-span-2">
              <button type="submit" disabled={searching} className="primary-button w-full sm:w-auto disabled:opacity-60">
                {searching ? 'Searching...' : 'Search'}
              </button>
              <p className="mt-3 text-xs leading-5 text-slate-500">
                Editing a name keeps its map point. Coordinates change only when you choose and confirm a new point. Results stay on the same travel date, within the configured departure window, with the closest time first.
              </p>
            </div>
          </form>
        )}

        {loading ? (
          <p className="mt-8 animate-pulse text-sm text-slate-400">Loading rides...</p>
        ) : rides.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-slate-700 bg-slate-900/50 px-6 py-12 text-center">
            <p className="text-lg font-semibold">
              {mode === 'sent'
                ? 'You have not sent any join requests yet.'
                : mode === 'incoming'
                  ? 'You have no incoming join requests.'
                  : mode === 'joined'
                    ? 'You have no accepted joined rides yet.'
                    : mine
                      ? 'You have not created any rides yet.'
                      : 'No future rides are available right now.'}
            </p>
            <p className="mt-2 text-sm text-slate-400">
              {mode === 'sent'
                ? 'Request to join an open ride to see its status here.'
                : mode === 'incoming'
                  ? 'Requests from students will appear here.'
                  : mode === 'joined'
                    ? 'Rides appear here after their creator accepts your request.'
                    : 'You can coordinate a public-hire cab or auto with other students.'}
            </p>
            {(mine || mode === 'available') && <Link className="primary-button mt-6 inline-flex" to="/rides/new">Create a ride</Link>}
          </div>
        ) : (
          <div className="mt-8 grid gap-4">
            {(mode === 'sent' || mode === 'incoming') ? rides.map((request) => (
              <article key={request.id} className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xl font-semibold">{request.ride?.source} <span className="text-lime-300">→</span> {request.ride?.destination}</p>
                    {request.ride?.departureAt && <p className="mt-2 text-sm text-slate-400">{formatDeparture(request.ride.departureAt)}</p>}
                    {mode === 'incoming' && request.student && <p className="mt-2 text-sm text-slate-300">Student: {request.student.name} · {request.student.usn}</p>}
                  </div>
                  <span className="rounded-full border border-slate-700 px-3 py-1 text-xs font-semibold">{request.status}</span>
                </div>
                <p className="mt-3 text-sm text-slate-400">Requested {new Date(request.createdAt).toLocaleString()}</p>
                {mode === 'incoming' && (
                  <div className="mt-3 space-y-1 text-sm text-slate-300">
                    {request.requestedPickupName && <p>Requested pickup: {request.requestedPickupName}</p>}
                    <p>
                      Requested drop-off: {request.requestedDropOffName || request.ride?.destination || 'Creator destination'}
                      {' · '}
                      <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${request.requestedDropOffType === 'middle' ? 'border-amber-300/30 bg-amber-300/10 text-amber-200' : 'border-lime-300/30 bg-lime-300/10 text-lime-200'}`}>
                        {request.requestedDropOffType === 'middle' ? 'Early drop-off' : 'Same as creator destination'}
                      </span>
                    </p>
                    {Number.isFinite(request.requestedDropOffDistanceMeters) && (
                      <p>Estimated distance: {(request.requestedDropOffDistanceMeters / 1000).toFixed(1)} km</p>
                    )}
                    {Number.isFinite(request.provisionalFareShare) && (
                      <p>Estimated contribution: ₹{Number(request.provisionalFareShare).toFixed(2)}</p>
                    )}
                    <p className="text-xs text-slate-500">Estimated only — actual fare may vary. Surge, tolls and waiting charges are excluded.</p>
                  </div>
                )}
                {mode === 'sent' && request.requestedDropOffName && (
                  <p className="mt-3 text-sm text-slate-300">
                    Your drop-off: {request.requestedDropOffName} · {request.requestedDropOffType === 'middle' ? 'Middle stop' : 'Final destination'}
                    {Number.isFinite(request.provisionalFareShare) ? ` · provisional ₹${Number(request.provisionalFareShare).toFixed(2)}` : ''}
                  </p>
                )}
                <div className="mt-5 flex flex-wrap gap-3">
                  {request.ride?.id && <Link className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold" to={`/rides/${request.ride.id}`}>Ride details</Link>}
                  {mode === 'sent' && request.status === 'Pending' && (
                    <button type="button" disabled={Boolean(cancellingId)} onClick={() => handleRequestAction(request.id, 'cancel')} className="rounded-xl border border-rose-300/30 px-4 py-2 text-sm font-semibold text-rose-200 disabled:opacity-60">Cancel request</button>
                  )}
                  {mode === 'incoming' && request.status === 'Pending' && (
                    <>
                      <button type="button" disabled={Boolean(cancellingId)} onClick={() => handleRequestAction(request.id, 'accept')} className="rounded-xl bg-lime-300 px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-60">Accept</button>
                      <button type="button" disabled={Boolean(cancellingId)} onClick={() => handleRequestAction(request.id, 'reject')} className="rounded-xl border border-rose-300/30 px-4 py-2 text-sm font-semibold text-rose-200 disabled:opacity-60">Reject</button>
                    </>
                  )}
                </div>
              </article>
            )) : mode === 'joined' ? rides.map((entry) => (
              <article key={entry.ride.id} className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <p className="text-xl font-semibold">{entry.ride.source} <span className="text-lime-300">→</span> {entry.ride.destination}</p>
                  <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusStyles[entry.ride.status] || statusStyles.Open}`}>{entry.ride.status}</span>
                </div>
                <p className="mt-2 text-sm text-slate-400">{formatDeparture(entry.ride.departureAt)}</p>
                <p className="mt-4 text-sm text-slate-300">Creator: {entry.ride.creator?.name || 'Student'}</p>
                <p className="mt-2 text-sm text-slate-400">Passengers: {entry.ride.passengers?.map((passenger) => passenger.name).join(', ') || 'None'}</p>
                <p className="mt-2 text-sm text-slate-300">
                  Your drop-off: {entry.dropOffName || entry.ride.destination}
                  {' · '}
                  <span className="font-semibold">{entry.dropOffType === 'middle' ? 'Early drop-off' : 'Final destination passenger'}</span>
                  {Number.isFinite(entry.dropOffDistanceMeters) ? ` · ${(entry.dropOffDistanceMeters / 1000).toFixed(1)} km` : ''}
                </p>
                <p className="mt-2 text-sm text-slate-400">Available seats: {entry.ride.availableSeats}</p>
                <div className="mt-5 flex flex-wrap gap-3">
                  <Link className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold" to={`/rides/${entry.ride.id}`}>Ride details</Link>
                  {['Open', 'Full'].includes(entry.ride.status) && <button type="button" disabled={Boolean(cancellingId)} onClick={() => handleLeave(entry.ride.id)} className="rounded-xl border border-rose-300/30 px-4 py-2 text-sm font-semibold text-rose-200 disabled:opacity-60">Leave ride</button>}
                </div>
              </article>
            )) : rides.map((entry) => (
              <RideCard key={entry.ride.id} entry={entry} mine={mine} onCancel={handleCancel} onJoin={openJoinConfirmation} joiningId={joiningId} />
            ))}
          </div>
        )}
        {cancellingId && <p className="mt-4 text-sm text-slate-400">Cancelling ride...</p>}
      </section>
      {searchPicker && (
        <LocationMapPicker
          field={searchPicker}
          currentName={searchPicker === 'pickup' ? searchPickup.name : searchDestination.name}
          currentCoordinates={searchPicker === 'pickup' ? searchPickup.coordinates : searchDestination.coordinates}
          onClose={() => setSearchPicker('')}
          onConfirm={confirmSearchLocation}
        />
      )}
      {joinEntry && (
        <div className="fixed inset-0 z-[1100] grid place-items-center bg-slate-950/90 p-4">
          <section role="dialog" aria-modal="true" className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-5 sm:p-6">
            <h2 className="text-xl font-semibold">Confirm join request</h2>
            <p className="mt-2 text-sm text-slate-400">{joinEntry.ride.source} → {joinEntry.ride.destination}</p>
            {joinEntry.matchType === 'same_destination' ? (
              <p className="mt-4 rounded-xl border border-lime-300/20 bg-lime-300/10 p-3 text-sm">Destination: {joinEntry.ride.destination} · Final destination</p>
            ) : joinEntry.matchType === 'middle_stop' ? (
              <div className="mt-4 space-y-2">
                <button type="button" onClick={() => chooseDropOff('final')} className={`w-full rounded-xl border p-3 text-left text-sm ${dropOffChoice === 'final' ? 'border-lime-300 bg-lime-300/10' : 'border-slate-700'}`}>
                  Same destination as creator — {joinEntry.ride.destination}
                </button>
                <button type="button" onClick={() => chooseDropOff('middle')} className={`w-full rounded-xl border p-3 text-left text-sm ${dropOffChoice === 'middle' ? 'border-amber-300 bg-amber-300/10' : 'border-slate-700'}`}>
                  My searched destination — {joinEntry.searchedDestination.name}
                </button>
              </div>
            ) : (
              <p className="mt-4 rounded-xl border border-slate-700 p-3 text-sm">Drop-off: {joinEntry.ride.destination} · Final destination</p>
            )}
            {provisionalFare && (
              <div className="mt-4 space-y-1 text-sm text-lime-200">
                <p>Provisional estimated share: ₹{Number(provisionalFare.share).toFixed(2)}</p>
                <p>Distance you travel: {(provisionalFare.distanceMeters / 1000).toFixed(1)} km</p>
                {Number.isFinite(provisionalFare.total) && <p>Estimated total trip fare: ₹{Number(provisionalFare.total).toFixed(2)}</p>}
              </div>
            )}
            {fareNote && <p className="mt-2 text-xs text-slate-400">{fareNote}</p>}
            <p className="mt-2 text-xs text-slate-500">Estimated only — actual fare may vary. Surge, tolls, waiting charges and platform fees are excluded. RideEase does not book or collect payment.</p>
            <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setJoinEntry(null)} className="rounded-xl border border-slate-700 px-4 py-2 text-sm">Cancel</button>
              <button type="button" onClick={submitJoin} disabled={Boolean(joiningId)} className="primary-button disabled:opacity-60">
                {joiningId ? 'Sending...' : 'Confirm request'}
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  )
}
