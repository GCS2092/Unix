import PortalPublicFrame from "./components/PortalPublicFrame"
import StudentLoginPage from "./pages/StudentLoginPage"
import MyCertificatesPage from "./pages/MyCertificatesPage"
import BrandThemeSync from "./components/BrandThemeSync"
import { lazy, Suspense, useEffect, useRef } from "react"
import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom"
import { useTranslation } from "react-i18next"
import { useQueryClient } from "@tanstack/react-query"
import "./lib/extraTranslations"
import "./lib/examTranslations"
import "./lib/formationTranslations"
import "./lib/tourSettingsTranslations"
import "./lib/tourExtraTranslations"
import PublicLayout from "./layouts/PublicLayout"
import HomePage from "./pages/HomePage"
import Toaster from "./components/Toaster"
import ConfirmHost from "./components/ConfirmHost"
import ScrollToTop from "./components/ScrollToTop"
import PageLoader from "./components/PageLoader"
import RequireAuth from "./components/RequireAuth"
import RequireAdmin from "./components/RequireAdmin"
import { adminHome, adminPaths, isInstructor, legacyAdminPath } from "./lib/adminPaths"
import RequireStudentArea from "./components/RequireStudentArea"
import { LegacyCourseRedirect } from "./components/LegacyRedirects"
import { useAuthStore } from "./stores/authStore"
import { useCartStore } from "./stores/cartStore"
import { useCurrencyStore } from "./stores/currencyStore"

const ProductsPage = lazy(() => import("./pages/ProductsPage"))
const ProductDetailPage = lazy(() => import("./pages/ProductDetailPage"))
const CartPage = lazy(() => import("./pages/CartPage"))
const CheckoutPage = lazy(() => import("./pages/CheckoutPage"))
const CheckoutReturnPage = lazy(() => import("./pages/CheckoutReturnPage"))
const LoginPage = lazy(() => import("./pages/LoginPage"))
const RegisterPage = lazy(() => import("./pages/RegisterPage"))
const VerificationCodePage = lazy(() => import("./pages/VerificationCodePage"))
const EmailVerifyPage = lazy(() => import("./pages/EmailVerifyPage"))
const ForgotPasswordPage = lazy(() => import("./pages/ForgotPasswordPage"))
const ResetPasswordPage = lazy(() => import("./pages/ResetPasswordPage"))
const OrdersPage = lazy(() => import("./pages/OrdersPage"))
const OrderDetailPage = lazy(() => import("./pages/OrderDetailPage"))
const TrackPage = lazy(() => import("./pages/TrackPage"))
const TrackLookupPage = lazy(() => import("./pages/TrackLookupPage"))

const CoursesPage = lazy(() => import("./pages/CoursesPage"))
const AccountPage = lazy(() => import("./pages/AccountPage"))
const MyCoursesPage = lazy(() => import("./pages/MyCoursesPage"))
const CoursePlayerPage = lazy(() => import("./pages/CoursePlayerPage"))
const LiveJoinPage = lazy(() => import("./pages/LiveJoinPage"))
const NotificationsPage = lazy(() => import("./pages/NotificationsPage"))
const MeetingsPage = lazy(() => import("./pages/MeetingsPage"))
const ExamPage = lazy(() => import("./pages/ExamPage"))
const CourseDetailPage = lazy(() => import("./pages/CourseDetailPage"))
const VerifyCertificatePage = lazy(() => import("./pages/VerifyCertificatePage"))
const AdminQuizPage = lazy(() => import("./pages/admin/AdminQuizPage"))
const AdminDashboardPage = lazy(() => import("./pages/admin/AdminDashboardPage"))
const AdminProductsPage = lazy(() => import("./pages/admin/AdminProductsPage"))
const AdminSuppliersPage = lazy(() => import("./pages/admin/AdminSuppliersPage"))
const AdminPurchasesPage = lazy(() => import("./pages/admin/AdminPurchasesPage"))
const AdminPurchaseOrderPrintPage = lazy(() => import("./pages/admin/AdminPurchaseOrderPrintPage"))
const AdminStockPage = lazy(() => import("./pages/admin/AdminStockPage"))
const AdminTransferPage = lazy(() => import("./pages/admin/AdminTransferPage"))
const AdminPaymentsPage = lazy(() => import("./pages/admin/AdminPaymentsPage"))
const AdminOverviewPage = lazy(() => import("./pages/admin/AdminOverviewPage"))
const AdminInvoicesPage = lazy(() => import("./pages/admin/AdminInvoicesPage"))
const AdminCoursesPage = lazy(() => import("./pages/admin/AdminCoursesPage"))
const AdminUsersPage = lazy(() => import("./pages/admin/AdminUsersPage"))
const AdminOrdersPage = lazy(() => import("./pages/admin/AdminOrdersPage"))
const AdminOrderPrintPage = lazy(() => import("./pages/admin/AdminOrderPrintPage"))
const AdminManualOrderPage = lazy(() => import("./pages/admin/AdminManualOrderPage"))
const AdminCustomersPage = lazy(() => import("./pages/admin/AdminCustomersPage"))
const AdminOrderTrackingPage = lazy(() => import("./pages/admin/AdminOrderTrackingPage"))
const AdminEnrollmentsPage = lazy(() => import("./pages/admin/AdminEnrollmentsPage"))
const AdminFormationPaymentsPage = lazy(() => import("./pages/admin/AdminFormationPaymentsPage"))
const AdminFormationsPage = lazy(() => import("./pages/admin/AdminFormationsPage"))
const AdminLivePage = lazy(() => import("./pages/admin/AdminLivePage"))
const AdminRequestsPage = lazy(() => import("./pages/admin/AdminRequestsPage"))
const AdminSharePage = lazy(() => import("./pages/admin/AdminSharePage"))
const AdminFaqPage = lazy(() => import("./pages/admin/AdminFaqPage"))
const AdminCertificatesPage = lazy(() => import("./pages/admin/AdminCertificatesPage"))
const AdminPresentationPage = lazy(() => import("./pages/admin/AdminPresentationPage"))
const FormationSignupPage = lazy(() => import("./pages/FormationSignupPage"))
const FaqPage = lazy(() => import("./pages/FaqPage"))
const PresentationPage = lazy(() => import("./pages/PresentationPage"))
const AdminSessionsPage = lazy(() => import("./pages/admin/AdminSessionsPage"))
const AdminActivityPage = lazy(() => import("./pages/admin/AdminActivityPage"))
const AdminAlertRecipientsPage = lazy(() => import("./pages/admin/AdminAlertRecipientsPage"))
const AdminSettingsPage = lazy(() => import("./pages/admin/AdminSettingsPage"))
const InstructorHomePage = lazy(() => import("./pages/admin/InstructorHomePage"))

const AdminLayout = lazy(() => import("./layouts/AdminLayout"))
const StudentLayout = lazy(() => import("./layouts/StudentLayout"))
const TourHost = lazy(() => import("./components/TourHost"))
const GuestJoinPage = lazy(() => import("./pages/GuestJoinPage"))

function FullFormationOnly({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user)
  if (isInstructor(user)) return <Navigate to={adminPaths.formation.courses} replace />
  return <>{children}</>
}

function FormationHome() {
  const user = useAuthStore((s) => s.user)
  return isInstructor(user) ? <InstructorHomePage /> : <AdminFormationsPage />
}

function AdminEntry() {
  const user = useAuthStore((s) => s.user)
  return <Navigate to={adminHome(user)} replace />
}

function LegacyAdminRedirect() {
  const { pathname, search } = useLocation()
  return <Navigate to={legacyAdminPath(pathname, search) ?? "/admin"} replace />
}

function NotFound() {
  const { t } = useTranslation()
  return (
    <div className="py-16 text-center">
      <p className="text-muted">{t("common.not_found")}</p>
      <Link to="/" className="mt-2 inline-block font-semibold text-primary">{t("common.back_home")}</Link>
    </div>
  )
}

export default function App() {
  const initAuth = useAuthStore((s) => s.init)
  const fetchCart = useCartStore((s) => s.fetch)
  const loadRates = useCurrencyStore((s) => s.loadRates)
  const queryClient = useQueryClient()
  const { i18n } = useTranslation()

  // Les noms de produits viennent du serveur : on les recharge quand la langue change
  useEffect(() => {
    const onChange = () => {
      void queryClient.invalidateQueries()
      void fetchCart().catch(() => undefined)
    }
    i18n.on("languageChanged", onChange)
    return () => {
      i18n.off("languageChanged", onChange)
    }
  }, [i18n, queryClient, fetchCart])

  useEffect(() => {
    void initAuth()
    void fetchCart().catch(() => undefined)
    void loadRates()
  }, [initAuth, fetchCart, loadRates])

  // Changement de compte ou déconnexion : on ne garde rien de l'utilisateur précédent
  const userId = useAuthStore((s) => s.user?.id)
  const prevUserId = useRef(userId)
  useEffect(() => {
    if (prevUserId.current !== undefined && prevUserId.current !== userId) {
      queryClient.clear()
      void fetchCart().catch(() => undefined)
    }
    prevUserId.current = userId
  }, [userId, queryClient, fetchCart])

  return (
    <>
      <Toaster />
      <ConfirmHost />
      <ScrollToTop />
      <Suspense fallback={null}><TourHost /></Suspense>
      <Suspense fallback={<PageLoader />}>
      <BrandThemeSync />
      <Routes>
        <Route path="rejoindre/:invite" element={<GuestJoinPage />} />
        <Route path="formations/inscription" element={<FormationSignupPage />} />
        <Route path="faq" element={<FaqPage space="shop" />} />
        <Route path="formations/faq" element={<FaqPage space="formation" />} />
        <Route path="decouvrir/boutique" element={<PresentationPage space="shop" />} />
        <Route path="decouvrir/formations" element={<PresentationPage space="formation" />} />
        <Route path="decouvrir" element={<PresentationPage space="home" />} />
        <Route path="etudiant/connexion" element={<StudentLoginPage />} />
        <Route path="etudiant/mot-de-passe/oublie" element={<PortalPublicFrame><ForgotPasswordPage /></PortalPublicFrame>} />
        <Route path="etudiant/mot-de-passe/reinitialiser" element={<PortalPublicFrame><ResetPasswordPage /></PortalPublicFrame>} />
        <Route element={<PublicLayout />}>
          <Route index element={<HomePage />} />
          <Route path="boutique" element={<ProductsPage />} />
          <Route path="boutique/:slug" element={<ProductDetailPage />} />
          <Route path="panier" element={<CartPage />} />
          <Route path="commande" element={<CheckoutPage />} />
          <Route path="commande/retour" element={<CheckoutReturnPage />} />
          <Route path="connexion" element={<LoginPage />} />
          <Route path="admin/connexion" element={<LoginPage />} />
          <Route path="admin/boutique/connexion" element={<LoginPage />} />
          <Route path="admin/formation/connexion" element={<LoginPage />} />
          <Route path="inscription" element={<RegisterPage />} />
          <Route path="verification-code" element={<RequireAuth><VerificationCodePage /></RequireAuth>} />
          <Route path="verification-email" element={<EmailVerifyPage />} />
          <Route path="mot-de-passe/oublie" element={<ForgotPasswordPage />} />
          <Route path="mot-de-passe/reinitialiser" element={<ResetPasswordPage />} />
          <Route path="commandes" element={<RequireAuth><OrdersPage /></RequireAuth>} />
          <Route path="commandes/:id" element={<RequireAuth><OrderDetailPage /></RequireAuth>} />
          <Route path="a-propos" element={<Navigate to="/decouvrir" replace />} />
          <Route path="verification/:code" element={<VerifyCertificatePage />} />
          <Route path="suivi" element={<TrackLookupPage />} />
          <Route path="suivi/:token" element={<TrackPage />} />
          <Route path="compte" element={<RequireAuth><AccountPage /></RequireAuth>} />
        <Route path="formations" element={<Navigate to="/etudiant/catalogue" replace />} />
        <Route path="formations/:slug" element={<CourseDetailPage />} />
        <Route path="mes-cours" element={<Navigate to="/etudiant" replace />} />
        <Route path="mes-cours/:id" element={<LegacyCourseRedirect />} />
          <Route path="*" element={<NotFound />} />
        </Route>

        <Route path="etudiant" element={<RequireStudentArea><StudentLayout /></RequireStudentArea>}>
          <Route index element={<MyCoursesPage />} />
          <Route path="catalogue" element={<CoursesPage />} />
          <Route path="cours/:id" element={<CoursePlayerPage />} />
          <Route path="cours/:id/examen" element={<ExamPage />} />
          <Route path="direct/:courseId" element={<LiveJoinPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="reunions" element={<MeetingsPage />} />
          <Route path="certificats" element={<MyCertificatesPage />} />
          <Route path="compte" element={<AccountPage />} />
        </Route>

        <Route path="admin" element={<RequireAdmin><AdminEntry /></RequireAdmin>} />

        <Route path="admin/boutique" element={<RequireAdmin space="shop"><AdminLayout space="shop" /></RequireAdmin>}>
          <Route index element={<Navigate to="tableau-de-bord" replace />} />
          <Route path="tableau-de-bord" element={<AdminDashboardPage />} />
          <Route path="apercu" element={<AdminOverviewPage />} />
          <Route path="produits" element={<AdminProductsPage />} />
          <Route path="fournisseurs" element={<AdminSuppliersPage />} />
          <Route path="achats" element={<AdminPurchasesPage />} />
          <Route path="achats/:id/bon" element={<AdminPurchaseOrderPrintPage />} />
          <Route path="stock" element={<AdminStockPage />} />
          <Route path="donnees" element={<AdminTransferPage space="shop" />} />
          <Route path="paiements" element={<AdminPaymentsPage />} />
          <Route path="commandes" element={<AdminOrdersPage />} />
          <Route path="commandes/nouvelle" element={<AdminManualOrderPage />} />
          <Route path="clients" element={<AdminCustomersPage />} />
          <Route path="commandes/:id/bon" element={<AdminOrderPrintPage />} />
          <Route path="commandes/:id/suivi" element={<AdminOrderTrackingPage />} />
          <Route path="factures" element={<AdminInvoicesPage />} />
        <Route path="faq" element={<AdminFaqPage space="shop" />} />
          <Route path="parametres" element={<AdminSettingsPage />} />
        </Route>

        <Route path="admin/formation" element={<RequireAdmin space="formation"><AdminLayout space="formation" /></RequireAdmin>}>
          <Route index element={<Navigate to="tableau-de-bord" replace />} />
          <Route path="tableau-de-bord" element={<FormationHome />} />
          <Route path="cours" element={<AdminCoursesPage />} />
          <Route path="cours/:slug/examen" element={<AdminQuizPage />} />
          <Route path="direct" element={<AdminLivePage />} />
          <Route path="seances" element={<AdminSessionsPage />} />
          <Route path="inscriptions" element={<FullFormationOnly><AdminEnrollmentsPage /></FullFormationOnly>} />
          <Route path="demandes" element={<FullFormationOnly><AdminRequestsPage /></FullFormationOnly>} />
          <Route path="liens" element={<AdminSharePage />} />
          <Route path="donnees" element={<FullFormationOnly><AdminTransferPage space="formation" /></FullFormationOnly>} />
        <Route path="certificats" element={<FullFormationOnly><AdminCertificatesPage /></FullFormationOnly>} />
        <Route path="paiements" element={<FullFormationOnly><AdminFormationPaymentsPage /></FullFormationOnly>} />
        <Route path="faq" element={<AdminFaqPage space="formation" />} />
        </Route>

        <Route path="admin/systeme" element={<RequireAdmin space="system"><AdminLayout space="system" /></RequireAdmin>}>
          <Route index element={<Navigate to="utilisateurs" replace />} />
          <Route path="utilisateurs" element={<AdminUsersPage />} />
          <Route path="journal" element={<AdminActivityPage />} />
          <Route path="notifications" element={<AdminAlertRecipientsPage />} />
        <Route path="presentation" element={<AdminPresentationPage />} />
        </Route>

        <Route path="admin/*" element={<LegacyAdminRedirect />} />
      </Routes>
      </Suspense>
    </>
  )
}








