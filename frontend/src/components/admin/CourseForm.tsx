import { useEffect, useId, useRef, useState, type FormEvent } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { adminApi, type AdminCourse, type CoursePayload } from "../../api/admin"
import { instructorsApi } from "../../api/instructors"
import { apiClient } from "../../api/client"
import { getErrorMessage } from "../../lib/errors"
import { toast } from "../../stores/toastStore"
import RichEditor from "./RichEditor"
import CourseCoverField from "./CourseCoverField"
import { courseCoverApi } from "../../api/courseCover"
import CourseGalleryField from "./CourseGalleryField"
import { field, panel } from "./PageHeader"

const nz = (s: string) => (s.trim() === "" ? null : s)
const toLocalInput = (iso?: string | null) => {
  if (!iso) return ""
  const d = new Date(iso)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
const LAST = 4

function Stepper({ step, labels, onGo, canGo }: { step: number; labels: string[]; onGo: (n: number) => void; canGo: (n: number) => boolean }) {
  const pct = (step / (labels.length - 1)) * 100
  return (
    <nav aria-label="Progression" className="mb-1">
      <div className="relative mx-4">
        <div className="absolute left-0 right-0 top-4 h-1 -translate-y-1/2 rounded-full bg-line" />
        <div className="absolute left-0 top-4 h-1 -translate-y-1/2 rounded-full bg-primary transition-all duration-500" style={{ width: `${pct}%` }} />
        <ol className="relative flex justify-between">
          {labels.map((l, i) => {
            const done = i < step
            const current = i === step
            const ok = canGo(i)
            return (
              <li key={l} className="flex w-0 flex-col items-center" aria-current={current ? "step" : undefined}>
                <button
                  type="button" disabled={!ok} onClick={() => onGo(i)} aria-label={l}
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold transition-colors ${
                    done ? "border-primary bg-primary text-white"
                    : current ? "border-primary bg-surface text-primary ring-4 ring-primary/15"
                    : "border-line bg-surface text-muted"
                  } ${ok ? "cursor-pointer" : "cursor-default"}`}
                >
                  {done ? "✓" : i + 1}
                </button>
                <span className={`mt-1.5 hidden whitespace-nowrap text-xs font-semibold md:block ${current ? "text-primary" : "text-muted"}`}>{l}</span>
              </li>
            )
          })}
        </ol>
      </div>
      <p className="mt-3 text-center text-sm font-semibold text-primary md:hidden">
        {step + 1} / {labels.length} · {labels[step]}
      </p>
    </nav>
  )
}

function LangTabs({ lang, setLang }: { lang: "fr" | "en"; setLang: (l: "fr" | "en") => void }) {
  return (
    <div role="tablist" className="inline-flex rounded-lg border border-line bg-page p-0.5 text-xs font-semibold">
      {(["fr", "en"] as const).map((l) => (
        <button
          key={l} type="button" role="tab" aria-selected={lang === l} onClick={() => setLang(l)}
          className={`min-h-[36px] rounded-md px-4 transition ${lang === l ? "bg-surface text-primary shadow-sm" : "text-muted hover:text-ink"}`}
        >
          {l === "fr" ? "Français" : "English"}
        </button>
      ))}
    </div>
  )
}

export default function CourseForm({ course, canAssign, onDone }: { course: AdminCourse | null; canAssign: boolean; onDone: () => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const editing = course !== null
  const topRef = useRef<HTMLFormElement>(null)

  const [step, setStep] = useState(0)
  const [lang, setLang] = useState<"fr" | "en">("fr")
  const [title, setTitle] = useState(course?.title ?? "")
  const [description, setDescription] = useState(course?.description ?? "")
  const [price, setPrice] = useState(String(course?.price ?? 0))
  const [video, setVideo] = useState(course?.stream_video_id ?? "")
  const [room, setRoom] = useState(course?.livekit_room ?? "")
  const [duration, setDuration] = useState(course?.duration_seconds ? String(Math.round(course.duration_seconds / 60)) : "")
  const [published, setPublished] = useState(course?.is_published ?? false)
  const publishedId = useId()
  const [instructor, setInstructor] = useState(course?.instructor_id ? String(course.instructor_id) : "")
  const [error, setError] = useState<string | null>(null)
  const [level, setLevel] = useState<string>(course?.level ?? "")
  const [titleEn, setTitleEn] = useState(course?.title_en ?? "")
  const [descriptionEn, setDescriptionEn] = useState(course?.description_en ?? "")
  const [objectives, setObjectives] = useState(course?.objectives ?? "")
  const [objectivesEn, setObjectivesEn] = useState(course?.objectives_en ?? "")
  const [program, setProgram] = useState(course?.program ?? "")
  const [programEn, setProgramEn] = useState(course?.program_en ?? "")
  const [audience, setAudience] = useState(course?.audience ?? "")
  const [audienceEn, setAudienceEn] = useState(course?.audience_en ?? "")
  const [prerequisites, setPrerequisites] = useState(course?.prerequisites ?? "")
  const [prerequisitesEn, setPrerequisitesEn] = useState(course?.prerequisites_en ?? "")
  const [productId, setProductId] = useState(course?.product_id ? String(course.product_id) : "")
  const [depositType, setDepositType] = useState<"none" | "fixed" | "percent">(course?.deposit_type ?? "none")
  const [depositValue, setDepositValue] = useState(String(course?.deposit_value ?? 0))
  const [balanceDays, setBalanceDays] = useState(course?.balance_due_days ? String(course.balance_due_days) : "")
  const [accessPolicy, setAccessPolicy] = useState<"always" | "deposit" | "settled">(course?.access_policy ?? "always")
  const [endsAt, setEndsAt] = useState(toLocalInput(course?.ends_at))
  const [endOverride, setEndOverride] = useState<"" | "ended" | "open">(course?.end_override ?? "")
  const [postEndAccess, setPostEndAccess] = useState<"full" | "theory" | "practice" | "none">(course?.post_end_access ?? "full")

  const productOptions = useQuery({
    queryKey: ["admin-product-options"],
    queryFn: async () => (await apiClient.get<{ data: { id: number; name: string; course_id: number | null }[] }>("/admin/product-options")).data.data,
    enabled: canAssign,
  })
  const instructors = useQuery({
    queryKey: ["admin-instructors"],
    queryFn: async () => (await instructorsApi.list()).data.data,
    enabled: canAssign,
  })

  const labels = [
    t("px.crs.step_info", { defaultValue: "Infos" }),
    t("px.crs.step_content", { defaultValue: "Contenu" }),
    t("px.crs.step_media", { defaultValue: "Médias" }),
    t("px.crs.step_price", { defaultValue: "Tarif et vidéo" }),
    t("px.crs.step_publish", { defaultValue: "Publication" }),
  ]
  const hints = [
    t("px.crs.hint_info", { defaultValue: "Le titre et la description présentent la formation." }),
    t("px.crs.hint_content", { defaultValue: "Ce que l'étudiant va apprendre, le programme, le public visé et les prérequis." }),
    t("px.crs.hint_media", { defaultValue: "Une belle photo donne envie de s'inscrire." }),
    t("px.crs.hint_price", { defaultValue: "Prix en FCFA, durée de la vidéo et identifiants techniques." }),
    t("px.crs.hint_publish", { defaultValue: "Dernière étape : attribuez la formation et choisissez si elle est visible." }),
  ]

  function validate(s: number): string | null {
    if (s === 0 && !title.trim()) {
      setLang("fr")
      return "Le titre en français est obligatoire."
    }
    if (s === 3) {
      const n = Number(price)
      if (!Number.isInteger(n) || n < 0) return t("admin.price_error")
      const dv = Number(depositValue || 0)
      if (depositType !== "none") {
        if (!Number.isInteger(dv) || dv <= 0) return "L'acompte doit être un nombre entier supérieur à 0."
        if (depositType === "percent" && dv > 100) return "Le pourcentage d'acompte ne peut pas dépasser 100."
        if (depositType === "fixed" && dv > n) return "L'acompte ne peut pas dépasser le prix."
      }
      const bd = Number(balanceDays)
      if (balanceDays.trim() !== "" && !(Number.isInteger(bd) && bd >= 1 && bd <= 365)) return "Le délai du solde doit être un nombre de jours entre 1 et 365."
      if (duration.trim() !== "" && !(Number(duration) > 0)) return "La durée doit être un nombre de minutes supérieur à 0."
    }
    return null
  }

  function validateAll(): { step: number; msg: string } | null {
    for (let s = 0; s <= LAST; s++) {
      const msg = validate(s)
      if (msg) return { step: s, msg }
    }
    return null
  }

  function go(n: number) {
    setError(null)
    setStep(n)
    requestAnimationFrame(() => topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }))
  }

  function next() {
    const msg = validate(step)
    if (msg) return setError(msg)
    go(step + 1)
  }

  const canGo = (n: number) => editing || n <= step

  const [pendingCover, setPendingCover] = useState<File | null>(null)
  const save = useMutation({
    mutationFn: async (p: CoursePayload) => {
      if (course) return adminApi.updateCourse(course.slug, p)
      const res = await adminApi.createCourse(p)
      const newSlug = (res as unknown as { data?: { data?: { slug?: string } } }).data?.data?.slug
      if (pendingCover && newSlug) {
        try {
          await courseCoverApi.upload(newSlug, pendingCover)
        } catch (e) {
          toast.error("Formation créée, mais la photo n'a pas pu être envoyée : " + getErrorMessage(e))
        }
      }
      return res
    },
    onSuccess: async () => {
      for (const k of ["admin-courses", "admin-live-courses", "admin-product-options", "admin-products", "courses-catalog"]) {
        await queryClient.invalidateQueries({ queryKey: [k] })
      }
      toast.success(t("admin.saved", { defaultValue: "Enregistré" }))
      onDone()
    },
    onError: (e) => setError(getErrorMessage(e)),
  })

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!editing && step < LAST) return next()
    setError(null)
    const bad = validateAll()
    if (bad) {
      go(bad.step)
      setError(bad.msg)
      return
    }
    save.mutate({
      title: title.trim(),
      description: description.trim() === "" ? null : description,
      title_en: nz(titleEn.trim()),
      description_en: nz(descriptionEn),
      objectives: nz(objectives),
      objectives_en: nz(objectivesEn),
      program: nz(program),
      program_en: nz(programEn),
      audience: nz(audience),
      audience_en: nz(audienceEn),
      prerequisites: nz(prerequisites),
      prerequisites_en: nz(prerequisitesEn),
      price: Number(price),
      deposit_type: depositType,
      deposit_value: depositType === "none" ? 0 : Number(depositValue || 0),
      balance_due_days: balanceDays.trim() === "" ? null : Number(balanceDays),
      access_policy: accessPolicy,
      ends_at: endsAt ? new Date(endsAt).toISOString() : null,
      end_override: endOverride === "" ? null : endOverride,
      post_end_access: postEndAccess,
      level: level === "" ? null : (level as "beginner" | "intermediate" | "advanced"),
      stream_video_id: video.trim() === "" ? null : video.trim(),
      livekit_room: room.trim() === "" ? null : room.trim(),
      duration_seconds: duration.trim() === "" ? null : Math.round(Number(duration) * 60),
      is_published: published,
      ...(canAssign ? { instructor_id: instructor ? Number(instructor) : null } : {}),
      ...(canAssign ? { product_id: productId ? Number(productId) : null } : {}),
    })
  }

  useEffect(() => {
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
  }, [])

  const btnBase = "min-h-[44px] rounded-lg px-5 text-sm font-semibold transition active:scale-95 disabled:opacity-50"
  const hasEn = Boolean(titleEn.trim() || descriptionEn.trim())

  return (
    <form ref={topRef} onSubmit={submit} noValidate data-tour="cs-form" className={`${panel} mb-6 scroll-mt-20 space-y-5 border-t-4 border-t-primary`}>
      <div>
        <h2 className="text-lg font-bold">
          {course ? t("admin.edit_title", { name: course.title }) : t("admin.new_course", { defaultValue: "Nouvelle formation" })}
        </h2>
        <p className="mt-0.5 text-sm text-muted">{hints[step]}</p>
      </div>

      <Stepper step={step} labels={labels} onGo={go} canGo={canGo} />

      <div key={step} className="animate-fade-up space-y-4 pt-2">
        {step === 0 && (
          <>
            <LangTabs lang={lang} setLang={setLang} />
            {lang === "fr" ? (
              <>
                <label className="block text-sm font-medium">
                  {t("admin.course_title", { defaultValue: "Titre" })}
                  <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} className={field} />
                </label>
                <RichEditor label={t("admin.description")} rows={6} value={description} onChange={setDescription} />
              </>
            ) : (
              <>
                <p className="rounded-lg bg-primary/5 px-3 py-2 text-xs text-muted">Optionnel : sans version anglaise, le site affiche le français.</p>
                <label className="block text-sm font-medium">
                  Title
                  <input type="text" value={titleEn} onChange={(e) => setTitleEn(e.target.value)} className={field} />
                </label>
                <RichEditor label="Description" rows={6} value={descriptionEn} onChange={setDescriptionEn} />
              </>
            )}
          </>
        )}

        {step === 1 && (
          <>
            <LangTabs lang={lang} setLang={setLang} />
            {lang === "fr" ? (
              <>
                <RichEditor label="Objectifs : ce que l'étudiant va apprendre" rows={5} value={objectives} onChange={setObjectives} hint="Une puce par objectif." />
                <RichEditor label="Programme" rows={10} value={program} onChange={setProgram} hint="Un titre (H) par module, puis des puces. Chaque module devient un bloc dépliable sur le site." />
                <RichEditor label="Public visé" rows={4} value={audience} onChange={setAudience} />
                <RichEditor label="Prérequis" rows={4} value={prerequisites} onChange={setPrerequisites} />
                <label className="block text-sm font-medium">
                  Niveau
                  <select value={level} onChange={(e) => setLevel(e.target.value)} className={field}>
                    <option value="">Non précisé</option>
                    <option value="beginner">Débutant</option>
                    <option value="intermediate">Intermédiaire</option>
                    <option value="advanced">Avancé</option>
                  </select>
                </label>
              </>
            ) : (
              <>
                <p className="rounded-lg bg-primary/5 px-3 py-2 text-xs text-muted">Optionnel : sans version anglaise, le site affiche le français.</p>
                <RichEditor label="Objectives: what students will learn" rows={5} value={objectivesEn} onChange={setObjectivesEn} hint="One bullet per objective." />
                <RichEditor label="Curriculum" rows={10} value={programEn} onChange={setProgramEn} hint="One heading (H) per module, then bullets. Each module becomes a collapsible block." />
                <RichEditor label="Who it is for" rows={4} value={audienceEn} onChange={setAudienceEn} />
                <RichEditor label="Prerequisites" rows={4} value={prerequisitesEn} onChange={setPrerequisitesEn} />
              </>
            )}
          </>
        )}

        {step === 2 &&
          (course ? (
            <div className="space-y-6">
              <CourseCoverField slug={course.slug} imageUrl={(course as AdminCourse & { image_url?: string | null }).image_url} />
              <CourseGalleryField slug={course.slug} initial={(course as AdminCourse & { gallery?: { id: number; url: string }[] }).gallery} />
            </div>
          ) : (
            <div className="space-y-4">
              <CourseCoverField pending={pendingCover} onPending={setPendingCover} />
              <p className="rounded-lg border border-dashed border-line px-3 py-3 text-xs text-muted">
                La photo est envoyée automatiquement à la création de la formation. La galerie d'images pourra être complétée juste après.
              </p>
            </div>
          ))}

        {step === 3 && (
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium">
              {t("admin.price_label")}
              <input type="number" min={0} step={1} inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} className={field} />
            </label>
            <label className="block text-sm font-medium">
              {t("px.crs.duration", { defaultValue: "Durée de la vidéo (minutes)" })}
              <input type="number" min={1} step={1} inputMode="numeric" value={duration} onChange={(e) => setDuration(e.target.value)} className={field} />
            </label>
            <label className="block text-sm font-medium">
              {t("admin.video_id", { defaultValue: "ID vidéo (Bunny Stream)" })}
              <input type="text" value={video} onChange={(e) => setVideo(e.target.value)} className={field} />
            </label>
            <label className="block text-sm font-medium">
              {t("admin.live_room", { defaultValue: "Salle live (LiveKit)" })}
              <input type="text" value={room} onChange={(e) => setRoom(e.target.value)} className={field} />
            </label>
          </div>
        )}

        {step === 3 && (
          <fieldset className="space-y-4 rounded-xl border border-line p-4">
            <legend className="px-2 text-sm font-bold">Acompte (paiement en plusieurs fois)</legend>
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="block text-sm font-medium">
                Type d'acompte
                <select value={depositType} onChange={(e) => setDepositType(e.target.value as "none" | "fixed" | "percent")} className={field}>
                  <option value="none">Pas d'acompte (paiement total)</option>
                  <option value="fixed">Montant fixe (FCFA)</option>
                  <option value="percent">Pourcentage du prix</option>
                </select>
              </label>
              {depositType !== "none" && (
                <label className="block text-sm font-medium">
                  {depositType === "percent" ? "Pourcentage (%)" : "Montant (FCFA)"}
                  <input type="number" min={1} max={depositType === "percent" ? 100 : undefined} step={1} inputMode="numeric" value={depositValue} onChange={(e) => setDepositValue(e.target.value)} className={field} />
                </label>
              )}
              <label className="block text-sm font-medium">
                Délai pour le solde (jours)
                <input type="number" min={1} max={365} step={1} inputMode="numeric" value={balanceDays} onChange={(e) => setBalanceDays(e.target.value)} className={field} placeholder="Facultatif" />
              </label>
            </div>
            {depositType !== "none" && (() => {
              const p = Number(price) || 0
              const v = Number(depositValue) || 0
              const a = depositType === "percent" ? Math.round((p * Math.min(v, 100)) / 100) : Math.min(v, p)
              return <p className="text-xs text-muted">Acompte demandé : <strong>{a.toLocaleString("fr-FR")} FCFA</strong> · solde : <strong>{Math.max(0, p - a).toLocaleString("fr-FR")} FCFA</strong></p>
            })()}
            <label className="block text-sm font-medium">
              Accès à la formation pour les inscrits
              <select value={accessPolicy} onChange={(e) => setAccessPolicy(e.target.value as "always" | "deposit" | "settled")} className={field}>
                <option value="always">Immédiat, même sans paiement</option>
                <option value="deposit">Dès que l'acompte est payé</option>
                <option value="settled">Seulement une fois le solde payé</option>
              </select>
              <span className="mt-1 block text-xs font-normal text-muted">Vous pourrez toujours accorder ou suspendre l'accès d'un étudiant précis depuis le panneau « Paiements » de son inscription.</span>
            </label>
            <p className="text-xs text-muted">Le prix est figé à l'inscription : modifier le prix ou l'acompte ne change pas ce que doivent les étudiants déjà inscrits.</p>
          </fieldset>
        )}

        {step === 4 && (
          <>
            {canAssign && (
              <label className="block text-sm font-medium">
                {t("px.crs.instructor", { defaultValue: "Formateur" })}
                <select value={instructor} onChange={(e) => setInstructor(e.target.value)} className={field}>
                  <option value="">{t("px.crs.no_instructor", { defaultValue: "Aucun (visible par l'administration seulement)" })}</option>
                  {instructors.data?.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.email})</option>)}
                </select>
              </label>
            )}
            {canAssign && (
              <label className="block text-sm font-medium">
                {t("px.crs.linked_product", { defaultValue: "Produit lié (facultatif)" })}
                <select value={productId} onChange={(e) => setProductId(e.target.value)} className={field}>
                  <option value="">{t("px.crs.no_product", { defaultValue: "Aucun" })}</option>
                  {productOptions.data?.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}{p.course_id && p.course_id !== course?.id ? ` — ${t("px.crs.product_taken", { defaultValue: "déjà lié à une autre formation" })}` : ""}
                    </option>
                  ))}
                </select>
                <span className="mt-1 block text-xs font-normal text-muted">
                  {t("px.crs.linked_product_hint", { defaultValue: "Quand une commande contenant ce produit est payée, l'acheteur est inscrit à cette formation. Choisir un produit déjà lié à une autre formation le déplace." })}
                </span>
              </label>
            )}

            <fieldset className="space-y-4 rounded-xl border border-line p-4">
              <legend className="px-2 text-sm font-bold">Fin de formation</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium">
                  Date de fin prévue (optionnel)
                  <input type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className={field} />
                </label>
                <label className="block text-sm font-medium">
                  État de fin
                  <select value={endOverride} onChange={(e) => setEndOverride(e.target.value as "" | "ended" | "open")} className={field}>
                    <option value="">Automatique (selon la date)</option>
                    <option value="ended">Forcer la fin maintenant</option>
                    <option value="open">Garder ouverte après la date</option>
                  </select>
                </label>
                <label className="block text-sm font-medium sm:col-span-2">
                  Accès après la fin
                  <select value={postEndAccess} onChange={(e) => setPostEndAccess(e.target.value as "full" | "theory" | "practice" | "none")} className={field}>
                    <option value="full">Accès complet conservé</option>
                    <option value="theory">Théorie seulement (vidéo / examen)</option>
                    <option value="practice">Pratique seulement (direct / réunions)</option>
                    <option value="none">Aucun accès après la fin</option>
                  </select>
                  <span className="mt-1 block text-xs font-normal text-muted">Utile pour les formations 100 % pratiques ou moitié théorie / moitié pratique : le formateur choisit ce qui reste accessible.</span>
                </label>
              </div>
            </fieldset>

            <div className="flex min-h-[56px] cursor-pointer items-center justify-between gap-4 rounded-xl border border-line bg-page px-4 py-3 text-sm">
              <label htmlFor={publishedId} className="cursor-pointer">
                <span className="block font-semibold">{t("admin.published_label")}</span>
                <span className="block text-xs text-muted">{published ? "Visible dans le catalogue." : "Brouillon : invisible pour les étudiants."}</span>
              </label>
              <input id={publishedId} type="checkbox" className="h-6 w-6 shrink-0" checked={published} onChange={(e) => setPublished(e.target.checked)} />
            </div>

            <dl className="grid gap-2 rounded-xl bg-primary/5 p-4 text-sm sm:grid-cols-2">
              <div><dt className="text-xs text-muted">Titre</dt><dd className="truncate font-semibold">{title.trim() || "—"}</dd></div>
              <div><dt className="text-xs text-muted">Prix</dt><dd className="font-semibold">{price || 0} FCFA</dd></div>
              <div><dt className="text-xs text-muted">Version anglaise</dt><dd className="font-semibold">{hasEn ? "Renseignée" : "Non (français affiché)"}</dd></div>
              <div><dt className="text-xs text-muted">Durée</dt><dd className="font-semibold">{duration ? `${duration} min` : "—"}</dd></div>
            </dl>
          </>
        )}
      </div>

      {error && <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}

      <div className="sticky bottom-0 z-10 -mx-4 -mb-4 flex flex-wrap items-center gap-2 rounded-b-card border-t border-line bg-surface/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:-mx-5 sm:-mb-5 sm:px-5">
        <button type="button" onClick={onDone} disabled={save.isPending} className={`${btnBase} px-3 text-muted hover:text-ink`}>
          {t("admin.cancel")}
        </button>
        <div className="ml-auto flex min-w-0 flex-1 justify-end gap-2 sm:flex-none">
          {step > 0 && (
            <button type="button" onClick={() => go(step - 1)} disabled={save.isPending} className={`${btnBase} flex-1 border border-line bg-surface hover:bg-black/5 sm:flex-none`}>
              ← {t("px.signup.prev", { defaultValue: "Précédent" })}
            </button>
          )}
          {step < LAST && (
            <button type="button" onClick={next} className={`${btnBase} flex-1 sm:flex-none ${editing ? "border border-line bg-surface hover:bg-black/5" : "bg-primary text-white shadow-sm hover:bg-primary-dark"}`}>
              {t("px.signup.next", { defaultValue: "Suivant" })} →
            </button>
          )}
          {(editing || step === LAST) && (
            <button type="submit" disabled={save.isPending} className={`${btnBase} flex-1 bg-primary text-white shadow-sm hover:bg-primary-dark sm:flex-none`}>
              {save.isPending ? t("admin.saving", { defaultValue: "Enregistrement…" }) : editing ? t("admin.save") : t("px.crs.create", { defaultValue: "Créer la formation" })}
            </button>
          )}
        </div>
      </div>
    </form>
  )
}
