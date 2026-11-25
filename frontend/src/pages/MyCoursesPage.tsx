import { useState } from "react"
import { Link } from "react-router-dom"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { coursesApi, downloadCertificate, type Enrollment } from "../api/courses"
import { useAuthStore } from "../stores/authStore"
import { toast } from "../stores/toastStore"
import { getErrorMessage } from "../lib/errors"
import { buttonClass } from "../components/buttonStyles"
import { EmptyState, ErrorState } from "../components/States"
import { ListSkeleton } from "../components/Skeleton"
import { useLiveStatus } from "../lib/useLiveStatus"
import { useLiveText } from "../lib/liveText"
import { Badge } from "../components/admin/PageHeader"
import EmailCertificateButton from "../components/EmailCertificateButton"
import CertificatePreview from "../components/CertificatePreview"
import { formatPrice } from "../lib/format"

type Row = Enrollment & { updated_at?: string }
type Mode = "active" | "archived"

export function Bar({ value }: { value: number }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${value}%` }} />
    </div>
  )
}

function CertificateButton({ enrollment }: { enrollment: Enrollment }) {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const issue = useMutation({
    mutationFn: () => coursesApi.issueCertificate(enrollment.id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["my-enrollments"] }),
    onError: (e) => toast.error(getErrorMessage(e)),
  })
  const cls = buttonClass({ size: "sm", variant: "secondary" })

  if (enrollment.certificate) {
    return (
      <button type="button" className={cls}
        onClick={() => void downloadCertificate(enrollment.certificate!.id).catch(() => toast.error(t("learn.certificate_error")))}>
        {t("learn.certificate_download")}
      </button>
    )
  }
  return (
    <button type="button" className={cls} disabled={issue.isPending} onClick={() => issue.mutate()}>
      {t("learn.certificate_get")}
    </button>
  )
}

function Tile({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-card border border-line bg-surface p-4 shadow-card">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="mt-1 text-xl font-bold sm:text-2xl">{value}</p>
    </div>
  )
}

const postEndLabels: Record<string, string> = {
  full: "accès complet",
  theory: "théorie seulement",
  practice: "pratique seulement",
  none: "aucun accès",
}

function Item({ e, mode, onHide, onUnhide }: { e: Row; mode: Mode; onHide?: (e: Row) => void; onUnhide?: (e: Row) => void }) {
  const live = useLiveStatus().isLive(e.course?.id) === true
  const L = useLiveText()
  const { t, i18n } = useTranslation()
  const videoDone = e.progress >= 100 || !!e.completed_at
  const examPending = videoDone && e.exam_required === true && e.exam_passed !== true && !e.certificate
  const done = videoDone && !examPending
  const ended = e.course?.is_ended === true
  const archived = mode === "archived"
  const [previewing, setPreviewing] = useState(false)
  const en = i18n.language.startsWith("en")
  const tr = (a: string, b: string) => (en ? b : a)
  const revoked = (e.certificate as unknown as { revoked?: boolean } | null | undefined)?.revoked === true
  const postEnd = e.course?.post_end_access ?? "full"
  const fmtDate = (iso: string) => new Date(iso).toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short" })

  return (
    <li className={`rounded-card border bg-surface p-4 shadow-card transition hover:shadow-card-lg ${archived ? "border-dashed border-line opacity-90" : "border-line"}`}>
      <div className="flex items-start justify-between gap-3">
        <h2 className="min-w-0 font-semibold">{e.course?.title}</h2>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          {live && (
            <span className="inline-flex items-center gap-1 rounded-full bg-danger px-2 py-0.5 text-[10px] font-bold uppercase text-white">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-surface" />{L.badge}
            </span>
          )}
          {ended && !archived && <span className="rounded-full bg-danger/10 px-2 py-0.5 text-[10px] font-bold uppercase text-danger">{tr("Terminée", "Ended")}</span>}
          {archived && <span className="rounded-full bg-line/60 px-2 py-0.5 text-[10px] font-bold uppercase text-muted">{tr("Archivée", "Archived")}</span>}
          {done && <Badge tone="success">{t("learn.completed")}</Badge>}
          {e.certificate && !revoked && <Badge tone="success">{tr("Certificat obtenu", "Certificate earned")}</Badge>}
          {examPending && <span className="rounded-full bg-accent/15 px-2 py-0.5 text-xs font-semibold text-accent-dark">{tr("Examen à passer", "Exam to take")}</span>}
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        {e.course?.ends_at && <span>{tr("Fin le", "Ends")} {fmtDate(e.course.ends_at)}</span>}
        {ended && postEnd !== "full" && <span>{tr("Après la fin :", "After end:")} {postEndLabels[postEnd] ?? postEnd}</span>}
        {e.updated_at && <span>{tr("Mis à jour", "Updated")} {fmtDate(e.updated_at)}</span>}
      </div>

      <div className="mt-3">
        <div className="mb-1 flex justify-between text-xs text-muted">
          <span>{t("learn.progress")}</span><span>{e.progress}%</span>
        </div>
        <Bar value={e.progress} />
        {e.access_granted === false && !archived && (
          <p role="alert" className="mt-3 rounded-lg bg-accent/15 px-3 py-2 text-xs font-semibold text-accent-dark">
            {e.access_block === "suspended" || !e.payment
              ? t("px.pay.suspended", { defaultValue: "Votre accès à cette formation est suspendu. Contactez l'administration." })
              : t("px.pay.due", { defaultValue: "Accès en attente de paiement : il reste {{amount}} à régler.", amount: formatPrice(e.payment.balance) })}
          </p>
        )}
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {!archived && (
          <Link to={`/etudiant/cours/${e.id}${examPending ? "/examen" : ""}`} className={buttonClass({ size: "sm" })}>
            {examPending ? t("exam.take") : done ? t("learn.review") : e.progress > 0 ? t("learn.continue") : t("learn.start")}
          </Link>
        )}
        {!archived && done && <CertificateButton enrollment={e} />}
        {!archived && done && e.certificate && <EmailCertificateButton enrollmentId={e.id} />}
        {!archived && e.certificate && !revoked && (
          <button type="button" className={buttonClass({ size: "sm", variant: "secondary" })} onClick={() => setPreviewing(true)}>
            {tr("Aperçu du certificat", "Preview certificate")}
          </button>
        )}
        {previewing && e.certificate && (
          <CertificatePreview cert={e.certificate} title={e.course?.title ?? tr("Certificat", "Certificate")} onClose={() => setPreviewing(false)} L={tr} />
        )}
        {archived ? (
          <button type="button" className={buttonClass({ size: "sm", variant: "secondary" })} onClick={() => onUnhide?.(e)}>
            {tr("Restaurer", "Restore")}
          </button>
        ) : (
          <button type="button" className={buttonClass({ size: "sm", variant: "ghost" })} onClick={() => onHide?.(e)}>
            {tr("Retirer", "Remove")}
          </button>
        )}
      </div>
    </li>
  )
}

export default function MyCoursesPage() {
  const { t, i18n } = useTranslation()
  const user = useAuthStore((s) => s.user)
  const qc = useQueryClient()
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["my-enrollments"],
    queryFn: async () => (await coursesApi.mine()).data.data,
    staleTime: 0,
  })
  const archived = useQuery({
    queryKey: ["my-enrollments-archived"],
    queryFn: async () => (await coursesApi.mine(true)).data.data,
    staleTime: 0,
  })

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["my-enrollments"] })
    void qc.invalidateQueries({ queryKey: ["my-enrollments-archived"] })
  }
  const hide = useMutation({
    mutationFn: (e: Enrollment) => coursesApi.hide(e.id),
    onSuccess: () => { toast.info(t("px.stu.hidden", { defaultValue: "Formation retirée de votre liste. Vous pouvez la restaurer dans Archives." })); invalidate() },
    onError: (e) => toast.error(getErrorMessage(e)),
  })
  const unhide = useMutation({
    mutationFn: (e: Enrollment) => coursesApi.unhide(e.id),
    onSuccess: () => { toast.success(t("px.stu.restored", { defaultValue: "Formation restaurée." })); invalidate() },
    onError: (e) => toast.error(getErrorMessage(e)),
  })

  const rows = (data ?? []) as Row[]
  const archivedRows = (archived.data ?? []) as Row[]
  const isDone = (e: Row) => (e.progress >= 100 || !!e.completed_at) && !(e.exam_required === true && e.exam_passed !== true && !e.certificate)
  const done = rows.filter(isDone)
  const active = rows.filter((e) => !isDone(e))
  const avg = rows.length > 0 ? Math.round(rows.reduce((n, e) => n + e.progress, 0) / rows.length) : 0
  const resume = [...active].sort((a, b) => (Number(a.progress >= 100) - Number(b.progress >= 100)) || (b.updated_at ?? "").localeCompare(a.updated_at ?? ""))[0]
  const firstName = (user?.name ?? "").split(" ")[0]
  const tr = (a: string, b: string) => (i18n.language.startsWith("en") ? b : a)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          {firstName ? t("px.stu.hello", { name: firstName, defaultValue: "Bonjour {{name}}" }) : t("learn.my_title")}
        </h1>
        <p className="mt-1 text-sm text-muted">{t("px.stu.subtitle", { defaultValue: "Retrouvez vos formations et reprenez là où vous vous êtes arrêté." })}</p>
      </div>

      {isLoading && <ListSkeleton />}
      {error && <ErrorState error={error} onRetry={() => void refetch()} />}
      {data && rows.length === 0 && archivedRows.length === 0 && !archived.isLoading && (
        <EmptyState message={t("learn.my_empty")} actionTo="/etudiant/catalogue" actionLabel={t("learn.see_catalog")} />
      )}

      {resume && (
        <div data-tour="st-resume" className="rounded-card bg-primary p-5 text-white shadow-card-lg">
          <p className="text-xs font-semibold uppercase tracking-wide text-white/80">{t("px.stu.resume")}</p>
          <p className="mt-1 text-lg font-bold">{resume.course?.title}</p>
          <div className="mt-3 flex items-center gap-3">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/25">
              <div className="h-full rounded-full bg-surface" style={{ width: `${resume.progress}%` }} />
            </div>
            <span className="text-sm font-semibold">{resume.progress}%</span>
          </div>
          <Link to={`/etudiant/cours/${resume.id}${resume.progress >= 100 ? "/examen" : ""}`} className="mt-4 inline-flex min-h-[44px] items-center rounded-lg bg-surface px-4 text-sm font-semibold text-primary transition hover:bg-primary-light active:scale-95">
            {resume.progress >= 100 ? t("exam.take") : resume.progress > 0 ? t("learn.continue") : t("learn.start")}
          </Link>
        </div>
      )}

      {rows.length > 0 && (
        <>
          <div data-tour="st-stats" className="stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label={t("px.stu.k_courses")} value={rows.length} />
            <Tile label={t("px.stu.k_active")} value={active.length} />
            <Tile label={t("px.stu.k_done")} value={done.length} />
            <Tile label={t("px.stu.k_archived", { defaultValue: "Archivées" })} value={archivedRows.length} />
          </div>

          <div className="rounded-card border border-line bg-surface p-4 shadow-card">
            <div className="mb-1 flex justify-between text-sm">
              <span className="font-semibold">{t("px.stu.overall")}</span>
              <span>{avg}%</span>
            </div>
            <Bar value={avg} />
          </div>
        </>
      )}

      {active.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-semibold">{t("px.stu.section_active")}</h2>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{active.map((e) => <Item key={e.id} e={e} mode="active" onHide={(x) => { if (window.confirm(tr("Retirer cette formation de votre liste ? Elle reste restaurable dans Archives.", "Remove this course from your list? You can restore it from Archives."))) hide.mutate(x) }} />)}</ul>
        </section>
      )}
      {done.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-semibold">{t("px.stu.section_done")}</h2>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{done.map((e) => <Item key={e.id} e={e} mode="active" onHide={(x) => { if (window.confirm(tr("Retirer cette formation de votre liste ? Elle reste restaurable dans Archives.", "Remove this course from your list? You can restore it from Archives."))) hide.mutate(x) }} />)}</ul>
        </section>
      )}
      {archivedRows.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-semibold">{t("px.stu.section_archived", { defaultValue: "Archives" })}</h2>
          <p className="mb-3 text-sm text-muted">{t("px.stu.archived_hint", { defaultValue: "Formations retirées de votre liste. Restaurez-les pour les revoir." })}</p>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{archivedRows.map((e) => <Item key={e.id} e={e} mode="archived" onUnhide={(x) => unhide.mutate(x)} />)}</ul>
        </section>
      )}
    </div>
  )
}
