import { apiClient } from "./client"
import { saveBlob } from "../lib/download"
import type { ApiCollection, ApiResource } from "../types"

export interface Course {
  share_url?: string
  objectives?: string | null
  program?: string | null
  audience?: string | null
  prerequisites?: string | null
  livekit_room?: string | null
  has_live?: boolean
  has_quiz?: boolean
  ends_at?: string | null
  end_override?: "ended" | "open" | null
  post_end_access?: "full" | "theory" | "practice" | "none"
  is_ended?: boolean
  image_url?: string | null
  images?: string[]
  gallery?: { id: number; url: string }[]
  price?: number
  duration_seconds?: number | null
  teacher?: string | null
  product_slug?: string | null
  id: number
  title: string
  slug: string
  description?: string | null
}

export interface Certificate {
  revoked?: boolean
  code?: string | null
  id: number
  issued_at?: string | null
}

export interface Enrollment {
  id: number
  progress: number
  completed_at: string | null
  hidden_at?: string | null
  is_hidden?: boolean
  exam_required?: boolean
  exam_passed?: boolean
  course?: Course
  certificate?: Certificate | null
  payment?: { tracked: boolean; total: number; paid: number; balance: number; status: "pending" | "deposit_paid" | "settled" } | null
  access_granted?: boolean
  access_block?: "suspended" | "payment" | null
}

export interface Playback {
  embed_url: string
  expires_at: number
}

export const coursesApi = {
  catalog: () => apiClient.get<ApiCollection<Course>>("/catalog/courses", { params: { per_page: 100 } }),
  bySlug: (slug: string) => apiClient.get<ApiResource<Course>>(`/catalog/courses/${encodeURIComponent(slug)}`),
  mine: (archived = false) => apiClient.get<{ data: Enrollment[] }>("/enrollments", { params: archived ? { archived: 1 } : {} }),
  hide: (id: number) => apiClient.post(`/enrollments/${id}/hide`),
  unhide: (id: number) => apiClient.post(`/enrollments/${id}/unhide`),
  show: (id: number) => apiClient.get<ApiResource<Enrollment>>(`/enrollments/${id}`),
  playback: (slug: string) =>
    apiClient.get<{ data: { course_id: number; playback: Playback } }>(`/courses/${slug}/playback`),
  progress: (id: number, progress: number) =>
    apiClient.patch<ApiResource<Enrollment>>(`/enrollments/${id}/progress`, { progress }),
  issueCertificate: (id: number) => apiClient.post(`/enrollments/${id}/certificate`),
  certificate: (id: number) =>
    apiClient.get<Blob>(`/certificates/${id}/download`, { responseType: "blob" }),
}

export interface LiveToken {
  token: string
  url: string
  room: string
  identity: string
  expires_at: number
}

export const liveApi = {
  token: (courseId: number) =>
    apiClient.post<{ data: LiveToken }>("/livekit/token", { course_id: courseId }),
}

export async function downloadCertificate(id: number): Promise<void> {
  const res = await coursesApi.certificate(id)
  saveBlob(res.data, `certificat-${id}.pdf`)
}