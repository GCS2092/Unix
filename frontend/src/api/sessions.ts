import { apiClient } from "./client"

export interface LiveSessionItem {
  id: number
  course_id: number
  course_title: string
  title: string | null
  starts_at: string
  ends_at: string | null
  status?: "upcoming" | "ongoing" | "finished"
  note: string | null
}

export const sessionsApi = {
  mine: () => apiClient.get<{ data: LiveSessionItem[] }>("/live/sessions"),
  adminList: (courseId?: number) =>
    apiClient.get<{ data: LiveSessionItem[] }>("/admin/live-sessions", { params: courseId ? { course_id: courseId } : {} }),
  create: (body: { course_id: number; title?: string; starts_at: string; ends_at?: string | null; note?: string; notify: boolean }) =>
    apiClient.post<{ data: { id: number; notified: number } }>("/admin/live-sessions", body),
  remove: (id: number) => apiClient.delete(`/admin/live-sessions/${id}`),
  update: (id: number, body: { title?: string | null; starts_at: string; ends_at?: string | null; note?: string | null; notify: boolean }) =>
    apiClient.patch<{ data: { id: number; notified: number; rescheduled: boolean } }>(`/admin/live-sessions/${id}`, body),
}