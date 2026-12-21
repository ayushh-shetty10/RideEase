import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import RideNavigation from '../components/RideNavigation.jsx'
import {
  cancelRide,
  cancelJoinRequest,
  createJoinRequest,
  fetchConfirmedPassengers,
  fetchRide,
  fetchRideMatches,
  fetchSentJoinRequests,
  refreshRideRoute,
  setActualRideFare,
} from '../services/rideService.js'

const vehicleLabels = {
  economy_cab: 'Cab — economy',
  next_cab: 'Cab — next category',
  auto: 'Auto',
}

function formatRupees(value) {
  return Number.isFinite(Number(value)) ? `₹${Number(value).toFixed(2)}` : 'Unavailable'
}

const statusStyles = {
  Open: 'border-lime-300/30 bg-lime-300/10 text-lime-200',
  Full: 'border-amber-300/30 bg-amber-300/10 text-amber-200',
  Cancelled: 'border-rose-300/30 bg-rose-300/10 text-rose-200',
  Completed: 'border-slate-600 bg-slate-800 text-slate-300',
  Closed: 'border-slate-600 bg-slate-800 text-slate-300',
}

export default function RideDetailsPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const [ride, setRide] = useState(null)
  const [isCreator, setIsCreator] = useState(false)
  const [loading, setLoading] = useState(true)
  const [cancelling, setCancelling] = useState(false)
  const [refreshingRoute, setRefreshingRoute] = useState(false)
  const [matches, setMatches] = useState([])
  const [matchesLoading, setMatchesLoading] = useState(false)
  const [matchesError, setMatchesError] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState(location.state?.routeMessage || '')
  const [joinStatus, setJoinStatus] = useState('')
  const [joinRequestId, setJoinRequestId] = useState('')
  const [joinStatusLoading, setJoinStatusLoading] = useState(true)
  const [joinStatusRideId, setJoinStatusRideId] = useState('')
  const [joining, setJoining] = useState(false)
  const [isPassenger, setIsPassenger] = useState(false)
  const [passengerList, setPassengerList] = useState(null)
  const [actualFareInput, setActualFareInput] = useState('')
  const [savingFare, setSavingFare] = useState(false)

  useEffect(() => {
    let active = true
    fetchRide(id)
      .then((result) => {
        if (!active) return
        setMatches([])
        setMatchesError('')
        setMatchesLoading(false)
        setRide(result.ride)
        setIsCreator(result.isCreator)
        setIsPassenger(result.isPassenger)
        setPassengerList(null)
        if (result.isCreator || result.isPassenger) {
          fetchConfirmedPassengers(result.ride.id).then((passengers) => {
            if (!active) return
            setPassengerList(passengers)
            if (passengers.actualFareTotal != null) setActualFareInput(String(passengers.actualFareTotal))
          }).catch(() => {})
        }
        setJoinStatus('')
        setJoinRequestId('')
        if (result.isCreator) {
          setJoinStatusLoading(false)
          setJoinStatusRideId(result.ride.id)
        } else {
          setJoinStatusLoading(true)
          fetchSentJoinRequests().then((requestResult) => {
            if (!active) return
            const request = requestResult.requests.find((item) => item.ride?.id === result.ride.id)
            setJoinStatus(request?.status || '')
            setJoinRequestId(request?.id || '')
          }).catch((requestError) => {
            if (active) setError(requestError.message)
          }).finally(() => {
            if (active) {
              setJoinStatusLoading(false)
              setJoinStatusRideId(result.ride.id)
            }
          })
        }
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
  }, [id])

  useEffect(() => {
    const expiresAt = ride?.status === 'Cancelled' && ride.cancelledVisibleUntil
      ? new Date(ride.cancelledVisibleUntil).getTime()
      : NaN
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return undefined
    const timer = setTimeout(() => {
      fetchRide(id)
        .then(() => {})
        .catch((requestError) => {
          if (requestError.status === 404) {
            setRide(null)
            setError('This cancelled ride is no longer shown.')
          } else {
            setError(requestError.message)
          }
        })
    }, expiresAt - Date.now() + 500)
    return () => clearTimeout(timer)
  }, [id, ride])

  useEffect(() => {
    if (!ride?.route || ride.status !== 'Open' || new Date(ride.departureAt) <= new Date()) {
      return undefined
    }

    let active = true
    Promise.resolve()
      .then(() => {
        if (!active) return null
        setMatchesLoading(true)
        setMatchesError('')
        return fetchRideMatches(id)
      })
      .then((result) => {
        if (active && result) setMatches(result.matches)
      })
      .catch((requestError) => {
        if (active) setMatchesError(requestError.message)
      })
      .finally(() => {
        if (active) setMatchesLoading(false)
      })
    return () => {
      active = false
    }
  }, [id, ride?.departureAt, ride?.route, ride?.status])

  const handleCancel = async () => {
    if (cancelling || !window.confirm('Cancel this ride? This cannot be undone.')) return
    setCancelling(true)
    setError('')
    try {
      const result = await cancelRide(id)
      setRide(result.ride)
      setMatches([])
      setMessage(result.message)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setCancelling(false)
    }
  }

  const handleRefreshRoute = async () => {
    if (refreshingRoute) return
    setRefreshingRoute(true)
    setMatchesError('')
    try {
      const result = await refreshRideRoute(id)
      setRide(result.ride)
      setMessage(result.message)
    } catch (requestError) {
      setMatchesError(requestError.message)
    } finally {
      setRefreshingRoute(false)
    }
  }

  const handleSaveFare = async (event) => {
    event.preventDefault()
    const totalFare = Number(actualFareInput)
    if (!Number.isFinite(totalFare) || totalFare < 0) {
      setError('Enter the agreed total fare in rupees.')
      return
    }
    setSavingFare(true)
    setError('')
    try {
      const result = await setActualRideFare(id, totalFare)
      const passengers = await fetchConfirmedPassengers(id)
      setPassengerList(passengers)
      setMessage(result.message)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSavingFare(false)
    }
  }

  const handleJoin = async () => {
    if (joining) return
    setJoining(true)
    setError('')
    try {
      const result = await createJoinRequest(id, {
        pickupName: ride.source,
        pickupCoordinates: ride.sourceCoordinates,
        dropOffName: ride.destination,
        dropOffCoordinates: ride.destinationCoordinates,
        dropOffType: 'final',
      })
      setJoinStatus(result.request.status)
      setJoinRequestId(result.request.id)
      setMessage(result.message)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setJoining(false)
    }
  }

  const handleCancelJoin = async () => {
    if (joining || !joinRequestId) return
    setJoining(true)
    setError('')
    try {
      const result = await cancelJoinRequest(joinRequestId)
      setJoinStatus(result.request.status)
      setMessage(result.message)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setJoining(false)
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

      <section className="mx-auto mt-12 max-w-3xl">
        <Link to="/rides" className="text-sm text-slate-400 hover:text-white">← Back to rides</Link>
        {loading ? (
          <p className="mt-8 animate-pulse text-sm text-slate-400">Loading ride details...</p>
        ) : error && !ride ? (
          <p role="alert" className="mt-8 text-sm text-rose-300">{error}</p>
        ) : ride && (
          <>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-lime-300">Ride details</p>
              <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusStyles[ride.status] || statusStyles.Open}`}>
                {ride.status}
              </span>
            </div>
            <h1 className="mt-4 break-words text-3xl font-semibold tracking-tight sm:text-4xl">
              {ride.source} <span className="text-lime-300">→</span> {ride.destination}
            </h1>
            <p className="mt-3 text-slate-400">
              {new Date(ride.departureAt).toLocaleString(undefined, {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
                year: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
              })}
            </p>

            {message && <p role="status" className="mt-6 rounded-xl border border-lime-300/20 bg-lime-300/10 px-4 py-3 text-sm text-lime-200">{message}</p>}
            {error && <p role="alert" className="mt-6 rounded-xl border border-rose-300/20 bg-rose-300/10 px-4 py-3 text-sm text-rose-200">{error}</p>}

            {ride.route && (
              <div className="mt-4 space-y-1 text-sm text-slate-400">
                <p>
                  Road route: {(ride.route.distanceMeters / 1000).toFixed(1)} km, about {Math.round(ride.route.durationSeconds / 60)} min
                  {' · '}
                  {ride.route.provider === 'osrm' ? 'OSRM routing' : 'development mock routing'}
                </p>
                {ride.route.resolvedSource && <p>Source matched to: {ride.route.resolvedSource}</p>}
                {ride.route.resolvedDestination && <p>Destination matched to: {ride.route.resolvedDestination}</p>}
              </div>
            )}

            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                <p className="text-sm text-slate-400">Available passenger seats</p>
                <p className="mt-2 text-lg font-semibold">{ride.availableSeats ?? ride.passengerCapacity}</p>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                <p className="text-sm text-slate-400">Ride created by</p>
                <p className="mt-2 text-lg font-semibold">{ride.creator?.name || 'Student'}</p>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:col-span-2">
                <p className="text-sm text-slate-400">Fare category</p>
                <p className="mt-2 text-lg font-semibold">{vehicleLabels[ride.vehicleCategory] || vehicleLabels.economy_cab}</p>
                <p className="mt-1 text-xs text-slate-500">An estimate assumption only. RideEase does not book the vehicle.</p>
              </div>
            </div>

            {ride.notes && (
              <div className="mt-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
                <h2 className="text-sm font-semibold text-slate-300">Additional notes</h2>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-400">{ride.notes}</p>
              </div>
            )}

            <div className="mt-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <h2 className="text-sm font-semibold text-slate-300">Passengers</h2>
              <p className="mt-2 text-sm text-slate-400">Creator — {ride.destination} (Final destination)</p>
              {(passengerList?.passengers || ride.passengers).length ? (
                <ul className="mt-3 space-y-3 text-sm text-slate-300">
                  {(passengerList?.passengers || ride.passengers).map((passenger, index) => (
                    <li key={`${passenger.id || passenger.name}-${index}`}>
                      <p className="font-semibold text-white">{passenger.name}{passenger.usn ? ` · ${passenger.usn}` : ''}</p>
                      {passenger.dropOffName ? (
                        <p className="mt-1">
                          {passenger.dropOffName}
                          {' · '}
                          <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${passenger.dropOffType === 'middle' ? 'border-amber-300/30 text-amber-200' : 'border-lime-300/30 text-lime-200'}`}>
                            {passenger.dropOffType === 'middle' ? 'Early drop-off passenger' : 'Final destination passenger'}
                          </span>
                        </p>
                      ) : null}
                      {Number.isFinite(passenger.dropOffDistanceMeters) && <p className="mt-1 text-slate-400">Distance: {(passenger.dropOffDistanceMeters / 1000).toFixed(1)} km</p>}
                      {Number.isFinite(passenger.fareShareEstimate) && <p className="text-slate-400">Estimated share: {formatRupees(passenger.fareShareEstimate)}</p>}
                      {Number.isFinite(passenger.fareShareActual) && <p className="text-lime-200">Agreed share: {formatRupees(passenger.fareShareActual)}</p>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm leading-6 text-slate-400">
                  No passengers have joined this ride yet.
                </p>
              )}
              {!isCreator && !isPassenger && (
                <p className="mt-2 text-xs text-slate-500">Drop-off and fare details are visible to the creator and accepted passengers.</p>
              )}
            </div>

            {(isCreator || isPassenger) && passengerList && (
              <div className="mt-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
                <h2 className="text-sm font-semibold text-slate-300">Fare details</h2>
                {passengerList.fareEstimate ? (
                  <div className="mt-3 space-y-2 text-sm text-slate-300">
                    <p>Estimated total: <span className="font-semibold text-white">{formatRupees(passengerList.fareEstimate.totalFareRupees)}</span></p>
                    <ul className="space-y-1">
                      {passengerList.fareEstimate.breakdown.map((item) => (
                        <li key={`estimate-${item.id}`}>{item.name}: {formatRupees(item.shareRupees)} · {(item.distanceMeters / 1000).toFixed(1)} km</li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-slate-400">A fare estimate is unavailable until every drop-off can be mapped on the stored route.</p>
                )}
                {passengerList.fareActual && (
                  <div className="mt-4 space-y-2 text-sm text-lime-200">
                    <p>Agreed total: <span className="font-semibold">{formatRupees(passengerList.fareActual.totalFareRupees)}</span></p>
                    <ul className="space-y-1">
                      {passengerList.fareActual.breakdown.map((item) => (
                        <li key={`actual-${item.id}`}>{item.name}: {formatRupees(item.shareRupees)}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <p className="mt-3 text-xs leading-5 text-slate-500">{passengerList.disclaimer}</p>
                {isCreator && (
                  <form className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={handleSaveFare}>
                    <label className="block flex-1 space-y-2 text-sm">
                      Agreed total fare (₹)
                      <input
                        className="form-input"
                        inputMode="decimal"
                        min="0"
                        onChange={(event) => setActualFareInput(event.target.value)}
                        step="0.01"
                        type="number"
                        value={actualFareInput}
                      />
                    </label>
                    <button className="primary-button sm:w-auto" disabled={savingFare} type="submit">
                      {savingFare ? 'Saving...' : 'Save agreed fare'}
                    </button>
                  </form>
                )}
              </div>
            )}

            {!isCreator && (
              <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-5">
                {joinStatusLoading || joinStatusRideId !== id ? (
                  <span className="text-sm text-slate-400">Checking your request...</span>
                ) : joinStatus === 'Pending' ? (
                  <>
                    <span className="text-sm font-semibold text-lime-200">Request sent</span>
                    <button type="button" onClick={handleCancelJoin} disabled={joining} className="rounded-xl border border-rose-300/30 px-4 py-2 text-sm font-semibold text-rose-200 disabled:opacity-60">
                      {joining ? 'Cancelling...' : 'Cancel request'}
                    </button>
                  </>
                ) : joinStatus === 'Accepted' ? (
                  <span className="text-sm font-semibold text-lime-200">You have joined this ride</span>
                ) : (
                  <>
                    {joinStatus && <span className="text-sm text-slate-400">Previous request: {joinStatus}</span>}
                    <button type="button" onClick={handleJoin} disabled={joining || ride.status !== 'Open' || (ride.availableSeats ?? ride.passengerCapacity) <= 0} className="primary-button disabled:opacity-60">
                      {joining ? 'Sending...' : ride.status === 'Full' ? 'Ride is full' : ride.status !== 'Open' ? 'Join unavailable' : 'Request to Join'}
                    </button>
                  </>
                )}
              </div>
            )}

            <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">Similar rides</h2>
                  <p className="mt-1 text-sm text-slate-400">
                    Potential route matches only; these are not confirmed shared rides.
                  </p>
                </div>
                {isCreator && ride.status === 'Open' && !ride.route && (
                  <button
                    type="button"
                    className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 hover:border-slate-500 disabled:opacity-60"
                    onClick={handleRefreshRoute}
                    disabled={refreshingRoute}
                  >
                    {refreshingRoute ? 'Calculating route...' : 'Retry route calculation'}
                  </button>
                )}
              </div>

              {matchesLoading ? (
                <p className="mt-5 animate-pulse text-sm text-slate-400">Finding similar rides...</p>
              ) : matchesError ? (
                <p role="alert" className="mt-5 text-sm text-rose-300">{matchesError}</p>
              ) : matches.length ? (
                <div className="mt-5 grid gap-3">
                  {matches.map((match) => (
                    <article key={match.ride.id} className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                      <Link
                        to={`/rides/${match.ride.id}`}
                        className="font-semibold hover:text-lime-200"
                      >
                        {match.ride.source} <span className="text-lime-300">→</span> {match.ride.destination}
                      </Link>
                      <p className="mt-2 text-sm text-slate-400">
                        {new Date(match.ride.departureAt).toLocaleString(undefined, {
                          weekday: 'short',
                          month: 'short',
                          day: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </p>
                      <div className="mt-3 grid gap-2 text-sm text-slate-300 sm:grid-cols-2">
                        <p>Route overlap: <span className="font-semibold text-lime-200">{Math.round(match.overlapPercent)}%</span></p>
                        <p>Available seats: <span className="font-semibold">{match.ride.passengerCapacity}</span></p>
                        <p>Road distance: <span className="font-semibold">{(match.ride.route.distanceMeters / 1000).toFixed(1)} km</span></p>
                        <p>Estimated duration: <span className="font-semibold">{Math.round(match.ride.route.durationSeconds / 60)} min</span></p>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="mt-5 text-sm text-slate-400">
                  {ride.route
                    ? 'No potential matches meet the route, date, time and preference criteria yet.'
                    : 'A road route is not available for this ride yet.'}
                </p>
              )}
              <p className="mt-5 text-xs leading-5 text-slate-500">
                When live routing is used, routes come from the OSRM public demo. Geocoding data, when used: © OpenStreetMap contributors.
                {!ride.route || ride.route.provider === 'mock'
                  ? ' Development mock routes are not real road directions and use no external service.'
                  : ''}
              </p>
            </section>

            {isCreator && ['Open', 'Full'].includes(ride.status) && (
              <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                <Link
                  to="/rides/incoming"
                  className="rounded-xl border border-slate-700 px-5 py-3 text-center text-sm font-semibold text-slate-200 hover:border-slate-500"
                >
                  Incoming requests
                </Link>
                <button
                  type="button"
                  className="primary-button sm:w-auto"
                  onClick={() => navigate(`/rides/${id}/edit`)}
                >
                  Edit ride
                </button>
                <button
                  type="button"
                  className="rounded-xl border border-rose-300/30 px-5 py-3 text-sm font-semibold text-rose-200 hover:bg-rose-300/10 disabled:opacity-60"
                  onClick={handleCancel}
                  disabled={cancelling}
                >
                  {cancelling ? 'Cancelling...' : 'Cancel ride'}
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </main>
  )
}
