export function apiUrl(path: string) {
  return path
}

export async function apiFetch(path: string, init: RequestInit = {}) {
  const response = await fetch(apiUrl(path), {
    ...init,
    credentials: 'include',
  })
  if (
    response.status === 403 &&
    typeof window !== 'undefined' &&
    window.location.pathname !== '/'
  ) {
    window.location.assign('/')
  }
  return response
}
