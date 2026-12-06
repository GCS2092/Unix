import { useTranslation } from "react-i18next"
import { useState, type FormEvent } from "react"
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom"
import { useAuthStore } from "../stores/authStore"
import { useCartStore } from "../stores/cartStore"
import { toast } from "../stores/toastStore"
import { getErrorMessage } from "../lib/errors"
import { getFieldErrors } from "../lib/fieldErrors"
import { isEmail, isName, suggestEmail, msg } from "../lib/validate"
import Button from "../components/Button"
import FormField from "../components/FormField"
import AuthShell from "../components/AuthShell"
import { UserPlusIcon } from "../components/authIcons"

function passwordScore(pw: string): number {
  if (!pw) return 0
  let score = 0
  if (pw.length >= 8) score++
  if (pw.length >= 12) score++
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score++
  return score
}

function StrengthMeter({ password }: { password: string }) {
  const { t } = useTranslation()
  if (!password) return null
  const score = Math.max(1, passwordScore(password))
  const labels = [
    "",
    t("auth.strength_weak", { defaultValue: "Faible" }),
    t("auth.strength_fair", { defaultValue: "Moyen" }),
    t("auth.strength_good", { defaultValue: "Bon" }),
    t("auth.strength_strong", { defaultValue: "Excellent" }),
  ]
  const color = score <= 2 ? "bg-danger" : "bg-primary"
  return (
    <div className="mt-2" aria-live="polite">
      <div className="flex gap-1.5">
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={`h-1.5 flex-1 rounded-full transition-colors ${i <= score ? color : "bg-line"}`} />
        ))}
      </div>
      <p className="mt-1 text-xs text-muted">{labels[score]}</p>
    </div>
  )
}

export default function RegisterPage() {
  const { t } = useTranslation()
  const user = useAuthStore((s) => s.user)
  const register = useAuthStore((s) => s.register)
  const fetchCart = useCartStore((s) => s.fetch)
  const navigate = useNavigate()
  const location = useLocation()
  const rawFrom = (location.state as { from?: string } | null)?.from
  const back = rawFrom && rawFrom.startsWith("/") && !rawFrom.startsWith("//") && !rawFrom.startsWith("/admin") ? rawFrom : "/"
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [confirmation, setConfirmation] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  if (user) return <Navigate to="/" replace />

  const liveMismatch = confirmation.length > 0 && confirmation !== password
  const emailSug = suggestEmail(email)
  const emailTip = emailSug ? `${msg.didYouMean()} ${emailSug} ?` : undefined

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    setFieldErrors({})
    const local: Record<string, string> = {}
    if (!isName(name)) local.name = msg.name()
    if (!isEmail(email)) local.email = msg.email()
    if (password.length < 8) local.password = msg.password()
    if (Object.keys(local).length > 0) {
      setFieldErrors(local)
      return
    }
    if (password !== confirmation) {
      setFieldErrors({ password_confirmation: t("auth.password_mismatch") })
      return
    }
    setLoading(true)
    try {
      await register(name.trim(), email.trim(), password, confirmation)
      toast.success(t("auth.register_ok"))
      await fetchCart().catch(() => undefined)
      void navigate("/verification-code", { replace: true, state: { from: back } })
    } catch (err) {
      const fields = getFieldErrors(err)
      setFieldErrors(fields)
      if (Object.keys(fields).length === 0) setError(getErrorMessage(err))
      setLoading(false)
    }
  }

  return (
    <AuthShell
      icon={<UserPlusIcon />}
      title={t("auth.register_title")}
      subtitle={t("auth.register_subtitle", { defaultValue: "Suivez vos commandes et commandez plus vite." })}
      below={
        <p className="text-center text-sm text-muted">
          {t("auth.already")}{" "}
          <Link to="/connexion" state={location.state} className="font-semibold text-primary hover:underline">
            {t("auth.login_link")}
          </Link>
        </p>
      }
    >
      <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
        <FormField label={t("auth.name")} required autoComplete="name" autoFocus value={name} onChange={setName} error={fieldErrors.name} />
        <FormField label={t("auth.email")} type="email" required autoComplete="email" inputMode="email" value={email} onChange={setEmail} error={fieldErrors.email} hint={emailTip} />

        <div>
          <FormField label={t("auth.password")} type="password" required minLength={8} autoComplete="new-password" hint={t("auth.password_hint")} value={password} onChange={setPassword} error={fieldErrors.password} />
          <StrengthMeter password={password} />
        </div>

        <FormField
          label={t("auth.confirm_password")}
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          value={confirmation}
          onChange={setConfirmation}
          error={fieldErrors.password_confirmation ?? (liveMismatch ? t("auth.password_mismatch") : undefined)}
        />

        {error && (
          <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}

        <Button type="submit" size="lg" full loading={loading} disabled={liveMismatch}>
          {loading ? t("auth.creating") : t("auth.register_btn")}
        </Button>
      </form>
    </AuthShell>
  )
}