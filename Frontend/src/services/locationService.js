import { getToken } from './authService.js'

export async function searchMapLocation(query) {
  const parameters = new URLSearchParams({ query })
  const response = await fetch(`/api/locations/search?${parameters.toString()}`, {
    headers: {
      Authorization: `Bearer ${getToken()}`,
    },
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(result.message || 'Location search could not be completed.')
    error.status = response.status
    throw error
  }
  return result.location
}

export async function suggestMapPlaces(query) {
  const parameters = new URLSearchParams({ query })
  const response = await fetch(`/api/locations/suggestions?${parameters.toString()}`, {
    headers: {
      Authorization: `Bearer ${getToken()}`,
    },
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(result.message || 'Location search could not be completed.')
    error.status = response.status
    throw error
  }
  return result.suggestions || []
}
