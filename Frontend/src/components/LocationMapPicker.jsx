import { useEffect, useMemo, useState } from 'react'
import L from 'leaflet'
import {
  MapContainer,
  Marker,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from 'react-leaflet'
import markerIcon from 'leaflet/dist/images/marker-icon.png'
import markerIconRetina from 'leaflet/dist/images/marker-icon-2x.png'
import markerShadow from 'leaflet/dist/images/marker-shadow.png'
import { suggestMapPlaces } from '../services/locationService.js'

const BENGALURU_CENTER = [12.9716, 77.5946]

L.Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIconRetina,
  shadowUrl: markerShadow,
})

function MapClickHandler({ onSelect }) {
  useMapEvents({
    click(event) {
      onSelect([event.latlng.lat, event.latlng.lng])
    },
  })
  return null
}

function MoveMap({ center }) {
  const map = useMap()

  useEffect(() => {
    map.flyTo(center, 16)
  }, [center, map])

  return null
}

function FitPreview({ positions }) {
  const map = useMap()

  useEffect(() => {
    map.fitBounds(positions, { padding: [28, 28], maxZoom: 14 })
  }, [map, positions])

  return null
}

function toLatLng(coordinates) {
  if (
    !Array.isArray(coordinates) ||
    coordinates.length !== 2 ||
    !Number.isFinite(coordinates[0]) ||
    !Number.isFinite(coordinates[1]) ||
    coordinates[0] < -180 ||
    coordinates[0] > 180 ||
    coordinates[1] < -90 ||
    coordinates[1] > 90
  ) return null
  return [coordinates[1], coordinates[0]]
}

function LocationDialog({ field, currentName, currentCoordinates, onClose, onConfirm }) {
  const label = field === 'destination' ? 'Destination' : 'Pickup'
  const initialPosition = toLatLng(currentCoordinates) || BENGALURU_CENTER
  const [position, setPosition] = useState(initialPosition)
  const [mapCenter, setMapCenter] = useState(initialPosition)
  const [hasSelection, setHasSelection] = useState(Boolean(toLatLng(currentCoordinates)))
  const [query, setQuery] = useState('')
  const [suggestions, setSuggestions] = useState([])
  const [searching, setSearching] = useState(false)
  const [locating, setLocating] = useState(false)
  const [error, setError] = useState('')
  const [tileError, setTileError] = useState(false)

  const search = async (event) => {
    event.preventDefault()
    if (searching) return
    setSearching(true)
    setError('')
    try {
      const places = await suggestMapPlaces(query.trim())
      setSuggestions(places)
      if (!places.length) setError('No places matched that name. Try another landmark.')
    } catch (searchError) {
      setSuggestions([])
      setError(searchError.message)
    } finally {
      setSearching(false)
    }
  }

  const focusSuggestion = (place) => {
    const nextPosition = toLatLng(place.coordinates)
    if (!nextPosition) return
    setMapCenter(nextPosition)
    setError('')
  }

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      setError('Location access is not available in this browser.')
      return
    }
    setLocating(true)
    setError('')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const nextPosition = [coords.latitude, coords.longitude]
        setPosition(nextPosition)
        setMapCenter(nextPosition)
        setHasSelection(true)
        setLocating(false)
      },
      (locationError) => {
        const messages = {
          1: 'Location permission was denied. You can still select a point on the map.',
          2: 'Your current location is unavailable. You can still select a point on the map.',
          3: 'Finding your location timed out. You can still select a point on the map.',
        }
        setError(messages[locationError.code] || 'Your current location could not be found.')
        setLocating(false)
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    )
  }

  const confirm = () => {
    const [latitude, longitude] = position
    const fallbackName = `Selected point (${latitude.toFixed(5)}, ${longitude.toFixed(5)})`
    const typedName = (currentName || '').trim()
    onConfirm({
      name: (typedName.length >= 2 ? typedName : fallbackName).slice(0, 120),
      coordinates: [longitude, latitude],
    })
  }

  return (
    <div className="fixed inset-0 z-[1000] grid place-items-center bg-slate-950/90 p-3 sm:p-6">
      <section
        aria-labelledby="location-picker-title"
        aria-modal="true"
        className="flex max-h-[95vh] w-full max-w-5xl flex-col overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-2xl sm:p-6"
        role="dialog"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="location-picker-title" className="text-xl font-semibold">Select {label.toLowerCase()} on map</h2>
            <p className="mt-1 text-sm text-slate-400">Search moves the map to an area. Click the map or drag the marker, then confirm the exact point. A search does not select or move a confirmed marker.</p>
          </div>
          <button type="button" className="rounded-lg border border-slate-700 px-3 py-2 text-sm" onClick={onClose}>Close</button>
        </div>

        <form className="mt-4 flex flex-col gap-2 sm:flex-row" onSubmit={search}>
          <input
            aria-label="Search a landmark or place"
            className="form-input flex-1"
            maxLength={200}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search a landmark, such as Majestic or Lalbagh"
            value={query}
          />
          <button className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 disabled:opacity-60" disabled={searching || query.trim().length < 2} type="submit">
            {searching ? 'Searching...' : 'Search map'}
          </button>
        </form>

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 disabled:opacity-60" disabled={locating} onClick={useCurrentLocation} type="button">
            {locating ? 'Finding location...' : 'Use My Current Location'}
          </button>
        </div>
        {suggestions.length > 0 && (
          <ul className="mt-3 grid gap-2">
            {suggestions.map((place) => (
              <li key={`${place.displayName}-${place.coordinates.join(',')}`}>
                <button
                  type="button"
                  className="w-full rounded-xl border border-slate-700 px-3 py-2 text-left text-sm text-slate-200 hover:border-slate-500"
                  onClick={() => focusSuggestion(place)}
                >
                  {place.displayName}
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-slate-500">Place search © OpenStreetMap contributors. Search only pans the map.</p>

        {error && <p className="mt-3 text-sm text-rose-300" role="alert">{error}</p>}
        {tileError && <p className="mt-3 text-sm text-amber-200" role="status">Map tiles could not load. Your selected coordinates are preserved; you may still confirm this point.</p>}

        <div className="mt-4 h-[55vh] min-h-72 overflow-hidden rounded-xl border border-slate-700">
          <MapContainer center={mapCenter} zoom={13} scrollWheelZoom className="h-full w-full">
            <MoveMap center={mapCenter} />
            <MapClickHandler onSelect={(nextPosition) => {
              setPosition(nextPosition)
              setHasSelection(true)
            }} />
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              eventHandlers={{
                tileerror: () => setTileError(true),
                tileload: () => setTileError(false),
              }}
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            {hasSelection && (
              <Marker
                draggable
                eventHandlers={{
                  dragend(event) {
                    const markerPosition = event.target.getLatLng()
                    setPosition([markerPosition.lat, markerPosition.lng])
                    setHasSelection(true)
                  },
                }}
                position={position}
              />
            )}
          </MapContainer>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          {hasSelection ? `Selected: ${position[0].toFixed(6)}, ${position[1].toFixed(6)} · ` : 'Click the map or drag a marker to choose the exact point. '}
          Map data © OpenStreetMap contributors
        </p>

        <div className="mt-4 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button className="rounded-xl border border-slate-700 px-5 py-3 text-sm font-semibold text-slate-200" onClick={onClose} type="button">Cancel</button>
          <button className="primary-button" disabled={!hasSelection} onClick={confirm} type="button">Confirm {label.toLowerCase()}</button>
        </div>
      </section>
    </div>
  )
}

export function LocationMapPreview({ sourceCoordinates, destinationCoordinates }) {
  const positions = useMemo(
    () => [toLatLng(sourceCoordinates), toLatLng(destinationCoordinates)],
    [sourceCoordinates, destinationCoordinates],
  )
  if (positions.some((position) => !position)) return null

  return (
    <div className="h-64 overflow-hidden rounded-xl border border-slate-700">
      <MapContainer bounds={positions} scrollWheelZoom={false} className="h-full w-full">
        <FitPreview positions={positions} />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <Marker position={positions[0]}>
          <Tooltip permanent>Pickup</Tooltip>
        </Marker>
        <Marker position={positions[1]}>
          <Tooltip permanent>Destination</Tooltip>
        </Marker>
      </MapContainer>
    </div>
  )
}

export default function LocationMapPicker({ field, currentName, currentCoordinates, onClose, onConfirm }) {
  return (
    <LocationDialog
      currentCoordinates={currentCoordinates}
      currentName={currentName}
      field={field}
      onClose={onClose}
      onConfirm={onConfirm}
    />
  )
}
