import type { ReactElement, ReactNode } from "react"
import { render } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import "../i18n"
import i18n from "../i18n"

export { i18n }

export function makeQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } })
}

interface Options {
  route?: string
  withRouter?: boolean
  withQuery?: boolean
}

export function renderWithProviders(ui: ReactElement, { route = "/", withRouter = true, withQuery = true }: Options = {}) {
  const queryClient = makeQueryClient()

  function Wrapper({ children }: { children: ReactNode }) {
    let node = children
    if (withQuery) node = <QueryClientProvider client={queryClient}>{node}</QueryClientProvider>
    if (withRouter) node = <MemoryRouter initialEntries={[route]}>{node}</MemoryRouter>
    return <>{node}</>
  }

  return { ...render(ui, { wrapper: Wrapper }), queryClient }
}
