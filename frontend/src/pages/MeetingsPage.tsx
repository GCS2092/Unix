import { Link } from "react-router-dom"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { sessionsApi, type LiveSessionItem } from "../api/sessions"
import { notificationsApi } from "../api/notifications"
import { useLiveStatus } from "../lib/useLiveStatus"
import { useNotifications } from "../lib/useNotifications"

type SessionRow = LiveSessionItem & { status: "upcoming" | "ongoing" | "finished" }

function fallbackStatus(s: LiveSessionItem): SessionRow["status"] {
  const start = new Date(s.starts_at).getTime()
  const end = s.ends_at ? new Date(s.ends_at).getTime() : start + 2 * 3600 * 1000
  const now = Date.now()
  if (end < now) return "finished"
  if (start > now) return "upcoming"
  return "ongoing"
}

function SessionCard({ s, locale }: { s: SessionRow; locale: string }) {
  const range = s.ends_at
    ? `${new Date(s.starts_at).toLocaleString(locale)} → ${new Date(s.ends_at).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })}`
    : new Date(s.starts_at).toLocaleString(locale)
  const tone = s.status === "upcoming" ? "bg-primary/10 text-primary" : s.status === "ongoing" ? "bg-accent/15 text-accent-dark" : "bg-line/60 text-muted"
  const label = s.status === "upcoming" ? "À venir" : s.status === "ongoing" ? "En cours" : "Terminée"
  return (
    <li className={`rounded-card border bg-surface p-4 shadow-card ${s.status === "finished" ? "border-line opacity-80" : "border-line"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">{s.title || s.course_title}</p>
          {s.title && <p className="mt-0.5 text-sm text-muted">{s.course_title}</p>}
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${tone}`}>{label}</span>
      </div>
      <p className="mt-2 text-sm text-muted">{range}</p>
      {s.note && <p className="mt-2 rounded-lg bg-page px-3 py-2 text-sm">{s.note}</p>}
    </li>
  )
}

export default function MeetingsPage() {
  const { i18n } = useTranslation()
  const locale = i18n.language.startsWith("en") ? "en-US" : "fr-FR"
  const qc = useQueryClient()
  const live = useLiveStatus()
  const upcoming = useQuery({
    queryKey: ["my-sessions"],
    queryFn: async () => (await sessionsApi.mine()).data.data,
    refetchInterval: 60000,
    retry: false,
  })
  const { items: all, query } = useNotifications()
  const items = all.filter((n) => n.data.type === "live_invitation")

  const readOne = useMutation({
    mutationFn: (id: string) => notificationsApi.read(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["notifications"] }),
  })

  const rows: SessionRow[] = (upcoming.data ?? []).map((s) => ({ ...s, status: s.status ?? fallbackStatus(s) }))
  const upcomingRows = rows.filter((s) => s.status === "upcoming")
  const ongoingRows = rows.filter((s) => s.status === "ongoing")
  const finishedRows = rows.filter((s) => s.status === "finished")

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-bold sm:text-2xl">Mes réunions</h1>

      <section data-tour="mt-live" aria-label="En direct maintenant" className="space-y-3">
        <h2 className="font-semibold">En direct maintenant</h2>
        {live.items.length === 0 ? (
          <p className="rounded-card border border-line bg-surface p-4 text-sm text-muted shadow-card">
            Aucune session en direct pour le moment.
          </p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {live.items.map((i) => (
              <li key={i.course_id} className="flex items-center justify-between gap-3 rounded-card border border-danger/40 bg-surface p-4 shadow-card">
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-danger px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-surface" />
                    Direct
                  </span>
                  <p className="mt-1 truncate font-semibold">{i.title}</p>
                </div>
                <Link
                  to={`/etudiant/direct/${i.course_id}`}
                  className="shrink-0 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white"
                >
                  Rejoindre
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {(upcomingRows.length > 0 || ongoingRows.length > 0) && (
        <section data-tour="mt-upcoming" aria-label="Réunions planifiées" className="space-y-3">
          <h2 className="font-semibold">Planifiées</h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {[...ongoingRows, ...upcomingRows].map((s) => <SessionCard key={s.id} s={s} locale={locale} />)}
          </ul>
        </section>
      )}

      {finishedRows.length > 0 && (
        <section aria-label="Réunions passées" className="space-y-3">
          <h2 className="font-semibold text-muted">Passées</h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {finishedRows.map((s) => <SessionCard key={s.id} s={s} locale={locale} />)}
          </ul>
        </section>
      )}

      {!upcoming.isLoading && rows.length === 0 && (
        <p className="rounded-card border border-line bg-surface p-4 text-sm text-muted shadow-card">
          Aucune séance planifiée.
        </p>
      )}

      <section data-tour="mt-invites" aria-label="Invitations reçues" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-semibold">Invitations reçues</h2>
          <Link to="/etudiant/notifications" className="text-sm font-semibold text-primary">Toutes les notifications</Link>
        </div>

        {query.isLoading && <p role="status" className="text-sm text-muted">Chargement…</p>}
        {query.data && items.length === 0 && (
          <p className="rounded-card border border-line bg-surface p-4 text-sm text-muted shadow-card">
            Aucune invitation pour le moment.
          </p>
        )}

        <ul className="space-y-3">
          {items.slice(0, 10).map((n) => {
            const unread = !n.read_at
            return (
              <li key={n.id} className={`flex items-start justify-between gap-3 rounded-card border bg-surface p-4 shadow-card ${unread ? "border-primary" : "border-line"}`}>
                <div className="min-w-0">
                  <p className="flex items-center gap-2 font-semibold">
                    {unread && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="Non lue" />}
                    {n.data.course_title}
                  </p>
                  <p className="mt-1 text-sm text-muted">
                    {n.data.invited_by ? `Invitation de ${n.data.invited_by}` : "Invitation"} &middot; {new Date(n.created_at).toLocaleString("fr-FR")}
                  </p>
                  {n.data.note && <p className="mt-2 rounded-lg bg-page px-3 py-2 text-sm">{n.data.note}</p>}
                </div>
                <Link
                  to={n.data.path}
                  onClick={() => unread && readOne.mutate(n.id)}
                  className="shrink-0 rounded-lg border border-primary px-4 py-2 text-sm font-semibold text-primary hover:bg-primary/10"
                >
                  Rejoindre
                </Link>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
