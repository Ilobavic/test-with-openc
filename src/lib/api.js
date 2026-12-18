// Small, dependency-free API client for the NEXUS backend.

const TOKEN_KEY = 'nexus.token'

let token = typeof localStorage !== 'undefined' ? localStorage.getItem(TOKEN_KEY) : null

export function getToken() {
  return token
}

export function setToken(next) {
  token = next
  try {
    if (next) localStorage.setItem(TOKEN_KEY, next)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    /* storage unavailable */
  }
}

export class ApiClientError extends Error {
  constructor(message, status, details) {
    super(message)
    this.name = 'ApiClientError'
    this.status = status
    this.details = details
  }
}

async function request(path, { method = 'GET', body, formData, signal, auth = true } = {}) {
  const headers = {}
  if (auth && token) headers.Authorization = `Bearer ${token}`
  let payload
  if (formData) payload = formData
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }

  let res
  try {
    res = await fetch(`/api${path}`, { method, headers, body: payload, signal })
  } catch (err) {
    if (err?.name === 'AbortError') throw err
    throw new ApiClientError('Cannot reach the server. Check that the API is running.', 0)
  }

  const ct = res.headers.get('content-type') || ''
  let data = null
  if (ct.includes('application/json')) {
    data = await res.json().catch(() => null)
  } else if (res.status !== 204) {
    data = await res.text().catch(() => null)
  }

  if (!res.ok) {
    const message = (data && typeof data === 'object' && data.error) || `Request failed (${res.status})`
    if (res.status === 401 && auth && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('nexus:unauthorized'))
    }
    throw new ApiClientError(message, res.status, data?.details)
  }
  return data
}

export const api = {
  get: (path, opts) => request(path, { ...opts, method: 'GET' }),
  post: (path, body, opts) => request(path, { ...opts, method: 'POST', body }),
  patch: (path, body, opts) => request(path, { ...opts, method: 'PATCH', body }),
  put: (path, body, opts) => request(path, { ...opts, method: 'PUT', body }),
  delete: (path, body, opts) => request(path, { ...opts, method: 'DELETE', body }),
}

/** Authenticated file fetch → Blob URL (avoids putting tokens in URLs). */
export async function fetchFileBlob(workspaceId, fileId, { inline = false } = {}) {
  const res = await fetch(`/api/workspaces/${workspaceId}/files/${fileId}/download${inline ? '?inline=1' : ''}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  if (!res.ok) {
    let msg = 'Could not load the file'
    try {
      msg = (await res.json())?.error || msg
    } catch {
      /* ignore */
    }
    throw new ApiClientError(msg, res.status)
  }
  return res.blob()
}

/** Trigger a browser download for a workspace file. */
export async function downloadWorkspaceFile(workspaceId, file) {
  const blob = await fetchFileBlob(workspaceId, file.id)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name || 'download'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

/** Download a CSV export endpoint with auth headers. */
export async function downloadCsv(workspaceId, type, range = '30d') {
  const params = new URLSearchParams({ type })
  if (typeof range === 'string') params.set('range', range)
  else if (range?.from && range?.to) {
    params.set('from', range.from)
    params.set('to', range.to)
  }
  const res = await fetch(`/api/workspaces/${workspaceId}/analytics/export?${params.toString()}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  if (!res.ok) throw new ApiClientError('Export failed. Please try again.', res.status)
  const blob = await res.blob()
  const cd = res.headers.get('content-disposition') || ''
  const match = /filename="?([^"]+)"?/.exec(cd)
  const filename = match?.[1] || `nexus-${type}.csv`
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
  return filename
}
