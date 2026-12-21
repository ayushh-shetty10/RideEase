const API_URL = '/api'
const TOKEN_KEY = 'rideease_token'

async function request(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  })
  const result = await response.json().catch(() => ({}))

  if (!response.ok) {
    const error = new Error(result.message || 'Something went wrong. Please try again.')
    error.status = response.status
    throw error
  }
  return result
}

export async function registerStudent(details) {
  return request('/auth/register', {
    method: 'POST',
    body: JSON.stringify(details),
  })
}

export async function resendCredentials(credentials) {
  return request('/auth/register/resend', {
    method: 'POST',
    body: JSON.stringify(credentials),
  })
}

export async function loginStudent(credentials) {
  const result = await request('/auth/login', {
    method: 'POST',
    body: JSON.stringify(credentials),
  })
  sessionStorage.setItem(TOKEN_KEY, result.token)
  return result.student
}

export async function fetchCurrentStudent() {
  const result = await request('/auth/me', {
    headers: authHeaders(),
  })
  return result.student
}

export async function changeTemporaryPassword(newPassword) {
  const result = await request('/auth/change-temporary-password', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ newPassword }),
  })
  sessionStorage.setItem(TOKEN_KEY, result.token)
  return result.student
}

export async function fetchProfile() {
  const result = await request('/profile', { headers: authHeaders() })
  return result.profile
}

export async function updateProfile(name) {
  return request('/profile', {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify({ name }),
  })
}

export async function updatePreferences(preferences) {
  return request('/profile/preferences', {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify(preferences),
  })
}

export async function fetchStudentProfile() {
  const result = await request('/profile', { headers: authHeaders() })
  return result.profile
}

function authHeaders() {
  return { Authorization: `Bearer ${getToken()}` }
}

export function getToken() {
  return sessionStorage.getItem(TOKEN_KEY)
}

export function clearToken() {
  sessionStorage.removeItem(TOKEN_KEY)
}
