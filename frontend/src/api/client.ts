import { getAccessToken, signOut } from '../auth'
import { API_BASE } from '../config'
import { ApiError, type Api, type Font } from './types'

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  const token = await getAccessToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (init.body && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json')
  }

  let res: Response
  try {
    res = await fetch(`${API_BASE}${path}`, { ...init, headers })
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', '서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.')
  }

  if (!res.ok) {
    const data = await res.json().catch(() => null)
    const err = data?.error
    if (res.status === 401) {
      // 토큰 만료 → 다시 로그인
      await signOut()
      window.location.assign('/login')
    }
    throw new ApiError(res.status, err?.code ?? 'INTERNAL_ERROR', err?.message ?? `요청 실패 (${res.status})`)
  }
  if (res.status === 204) return undefined as T
  if (res.headers.get('Content-Type')?.includes('application/pdf')) {
    return (await res.blob()) as T
  }
  return res.json() as Promise<T>
}

const json = (body: unknown) => JSON.stringify(body)

export const httpApi: Api = {
  getMe: () => request('/users/me'),

  uploadSample(file, source) {
    // pdf(첫 장만 읽음) · png · jpg
    const form = new FormData()
    form.append('file', file, file instanceof File ? file.name : 'handwriting.png')
    form.append('source', source)
    return request('/samples', { method: 'POST', body: form })
  },

  createFontJob: (sampleId) => request('/font-jobs', { method: 'POST', body: json({ sampleId }) }),
  getFontJob: (jobId) => request(`/font-jobs/${jobId}`),

  // sampleId 없으면 {} → 그냥 진행하기
  rewriteCells: (jobId, sampleId) =>
    request(`/font-jobs/${jobId}/rewrite`, { method: 'POST', body: json(sampleId === undefined ? {} : { sampleId }) }),

  async getFont(jobId) {
    try {
      return await request<Font>(jobId ? `/fonts?jobId=${jobId}` : '/fonts')
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null // 아직 만든 폰트 없음
      throw e
    }
  },

  listDocuments: () => request('/documents'),
  getDocument: (id) => request(`/documents/${id}`),
  createDocument: (body) => request('/documents', { method: 'POST', body: json(body) }),
  updateDocument: (id, body) => request(`/documents/${id}`, { method: 'PUT', body: json(body) }),
  deleteDocument: (id) => request(`/documents/${id}`, { method: 'DELETE' }),
  moveDocument: (id, folderId) => request(`/documents/${id}/folder`, { method: 'PUT', body: json({ folderId }) }),

  setFavorite: (id, favorite) => request(`/documents/${id}/favorite`, { method: 'PUT', body: json({ favorite }) }),

  listFolders: () => request('/folders'),
  createFolder: (name) => request('/folders', { method: 'POST', body: json({ name }) }),
  renameFolder: (id, name) => request(`/folders/${id}`, { method: 'PUT', body: json({ name }) }),
  deleteFolder: (id) => request(`/folders/${id}`, { method: 'DELETE' }),

  createPdf: (body) => request('/pdf', { method: 'POST', body: json(body) }),
}
