import { describe, expect, it, vi, beforeEach } from "vitest"
import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { renderWithProviders, i18n } from "../test/render"
import type { User } from "../types"
import PortalLogin from "./PortalLogin"

// Store auth simule : on peut fixer user/loading et observer login/logout
const authState = {
  user: null as User | null,
  loading: false,
  login: vi.fn(),
  logout: vi.fn().mockResolvedValue(undefined),
}

vi.mock("../stores/authStore", () => {
  const useAuthStore = Object.assign(
    (sel: (s: typeof authState) => unknown) => sel(authState),
    { getState: () => authState },
  )
  return { useAuthStore }
})

const PROPS = {
  brand: "Espace Étudiant",
  title: "Connexion étudiante",
  subtitle: "Accédez à vos cours",
  home: "/etudiant",
  allow: (u: User) => !!u.is_student,
  denied: "Ce compte n'est pas un compte étudiant.",
  logoutLabel: "Se déconnecter",
}

describe("PortalLogin", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("fr")
    authState.user = null
    authState.loading = false
    authState.login.mockReset()
    authState.logout.mockClear()
  })

  it("affiche le formulaire de connexion", () => {
    renderWithProviders(<PortalLogin {...PROPS} />, { route: "/etudiant/connexion" })
    expect(screen.getByRole("heading", { name: "Connexion étudiante" })).toBeInTheDocument()
    expect(screen.getByLabelText("Email")).toBeInTheDocument()
    expect(screen.getByLabelText("Mot de passe")).toBeInTheDocument()
  })

  it("soumet les identifiants a login()", async () => {
    authState.login.mockImplementation(async () => {
      authState.user = { id: 1, name: "Etu", email: "e@t.co", is_student: true } as User
    })
    renderWithProviders(<PortalLogin {...PROPS} />, { route: "/etudiant/connexion" })
    await userEvent.type(screen.getByLabelText("Email"), "e@t.co")
    await userEvent.type(screen.getByLabelText("Mot de passe"), "secret")
    await userEvent.click(screen.getByRole("button", { name: /connexion|connecter|se connecter/i }))
    await waitFor(() => expect(authState.login).toHaveBeenCalledWith("e@t.co", "secret"))
  })

  it("redirige un utilisateur deja autorise", async () => {
    authState.user = { id: 1, name: "Etu", email: "e@t.co", is_student: true } as User
    renderWithProviders(<PortalLogin {...PROPS} />, { route: "/etudiant/connexion" })
    await waitFor(() => expect(screen.queryByRole("heading")).not.toBeInTheDocument())
  })

  it("affiche le refus pour un compte sans acces", () => {
    authState.user = { id: 2, name: "Client", email: "c@t.co", is_student: false } as User
    renderWithProviders(<PortalLogin {...PROPS} />, { route: "/etudiant/connexion" })
    expect(screen.getByRole("alert")).toHaveTextContent(PROPS.denied)
    expect(screen.getByRole("button", { name: PROPS.logoutLabel })).toBeInTheDocument()
  })
})
