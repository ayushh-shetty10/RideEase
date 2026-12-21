import { getToken } from './authService.js'

async function request(path, options = {}) {
  const response = await fetch(`/api/rides${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${getToken()}`,
      ...(options.headers || {}),
    },
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(result.message || 'Ride request could not be completed.')
    error.status = response.status
    throw error
  }
  return result
}

export async function fetchNotificationCounts() {
  const response = await fetch('/api/notifications/counts', {
    headers: {
      Authorization: `Bearer ${getToken()}`,
    },
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(result.message || 'Notification counts could not be loaded.')
    error.status = response.status
    throw error
  }
  return result
}

export async function fetchAvailableRides() {
  return request('/')
}

export async function searchAvailableRides(search) {
  return request('/search', { method: 'POST', body: JSON.stringify(search) })
}

export async function fetchMyRides() {
  return request('/mine')
}

export async function fetchRide(id) {
  return request(`/${encodeURIComponent(id)}`)
}

export async function fetchRideMatches(id) {
  return request(`/${encodeURIComponent(id)}/matches`)
}

export async function fetchMyRideMatches() {
  return request('/matches/mine')
}

export async function refreshRideRoute(id) {
  return request(`/${encodeURIComponent(id)}/route`, { method: 'POST' })
}

export async function createRide(ride) {
  return request('/', { method: 'POST', body: JSON.stringify(ride) })
}

export async function updateRide(id, ride) {
  return request(`/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(ride),
  })
}

export async function cancelRide(id) {
  return request(`/${encodeURIComponent(id)}/cancel`, { method: 'PATCH' })
}

export async function createJoinRequest(id, destination) {
  return requestJoin(`/rides/${encodeURIComponent(id)}`, {
    method: 'POST',
    body: JSON.stringify(destination || {}),
  })
}

export async function estimateJoinFare(id, dropOffDistanceMeters) {
  return requestJoin(`/rides/${encodeURIComponent(id)}/estimate`, {
    method: 'POST',
    body: JSON.stringify({ dropOffDistanceMeters }),
  })
}

export async function fetchIncomingJoinRequests() {
  return requestJoin('/incoming')
}

export async function fetchSentJoinRequests() {
  return requestJoin('/sent')
}

export async function fetchJoinedRides() {
  return requestJoin('/joined')
}

export async function acceptJoinRequest(id) {
  return requestJoin(`/${encodeURIComponent(id)}/accept`, { method: 'PATCH' })
}

export async function rejectJoinRequest(id) {
  return requestJoin(`/${encodeURIComponent(id)}/reject`, { method: 'PATCH' })
}

export async function cancelJoinRequest(id) {
  return requestJoin(`/${encodeURIComponent(id)}/cancel`, { method: 'PATCH' })
}

export async function leaveJoinedRide(id) {
  return requestJoin(`/rides/${encodeURIComponent(id)}/leave`, { method: 'DELETE' })
}

export async function fetchConfirmedPassengers(id) {
  return requestJoin(`/rides/${encodeURIComponent(id)}/passengers`)
}

export async function setActualRideFare(id, totalFare) {
  return requestJoin(`/rides/${encodeURIComponent(id)}/fare`, {
    method: 'PATCH',
    body: JSON.stringify({ totalFare }),
  })
}

export async function fetchDemandClusters(startDate, endDate) {
  const query = new URLSearchParams({ startDate, endDate })
  return requestDemand(`/clusters?${query.toString()}`)
}

export async function fetchDemandCluster(id, startDate, endDate) {
  const query = new URLSearchParams({ startDate, endDate })
  return requestDemand(`/clusters/${encodeURIComponent(id)}?${query.toString()}`)
}

async function requestJoin(path, options = {}) {
  const response = await fetch(`/api/join-requests${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${getToken()}`,
      ...(options.headers || {}),
    },
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(result.message || 'Join request could not be completed.')
    error.status = response.status
    throw error
  }
  return result
}

async function requestDemand(path) {
  const response = await fetch(`/api/demand${path}`, {
    headers: {
      Authorization: `Bearer ${getToken()}`,
    },
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(result.message || 'Smart ride suggestions could not be loaded.')
    error.status = response.status
    throw error
  }
  return result
}
