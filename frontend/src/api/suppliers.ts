import { apiClient } from "./client"
import type { ApiResource } from "../types"

export interface SupplierProduct {
  id: number
  name: string
  slug: string
  supplier_sku: string | null
  cost_price: number | null
  lead_time_days: number | null
  is_primary: boolean
}

export interface SupplierRow {
  id: number
  name: string
  reference_prefix: string | null
  contact_name: string | null
  email: string | null
  phone: string | null
  address: string | null
  city: string | null
  country: string | null
  notes: string | null
  is_active: boolean
  products_count: number
  products: SupplierProduct[]
}

export interface SupplierPayload {
  name: string
  reference_prefix?: string | null
  contact_name?: string | null
  email?: string | null
  phone?: string | null
  address?: string | null
  city?: string | null
  country?: string | null
  notes?: string | null
  is_active?: boolean
}

export interface ProductSupplierRow {
  id: number
  name: string
  contact_name: string | null
  email: string | null
  phone: string | null
  is_active: boolean
  supplier_sku: string | null
  cost_price: number | null
  lead_time_days: number | null
  is_primary: boolean
}

export const suppliersApi = {
  list: async () => (await apiClient.get<ApiResource<SupplierRow[]>>("/admin/suppliers")).data.data,
  create: async (payload: SupplierPayload) =>
    (await apiClient.post<ApiResource<SupplierRow>>("/admin/suppliers", payload)).data.data,
  update: async (id: number, payload: Partial<SupplierPayload>) =>
    (await apiClient.patch<ApiResource<SupplierRow>>(`/admin/suppliers/${id}`, payload)).data.data,
  remove: async (id: number) => apiClient.delete(`/admin/suppliers/${id}`),
}

export interface SupplierProductPivot {
  supplier_sku?: string | null
  cost_price?: number | null
  lead_time_days?: number | null
  is_primary?: boolean
}

export const productSuppliersApi = {
  list: async (slug: string) =>
    (await apiClient.get<ApiResource<ProductSupplierRow[]>>(`/admin/products/${encodeURIComponent(slug)}/suppliers`)).data.data,

  save: async (slug: string, rows: { id: number; supplier_sku: string | null; cost_price: number | null; lead_time_days: number | null; is_primary: boolean }[]) =>
    (await apiClient.put<ApiResource<ProductSupplierRow[]>>(`/admin/products/${encodeURIComponent(slug)}/suppliers`, { suppliers: rows })).data.data,
}

export const supplierProductsApi = {
  /** Attache ou met a jour la liaison (renvoie la liste produits du fournisseur). */
  attach: async (supplierId: number, productSlug: string, pivot: SupplierProductPivot = {}) =>
    (await apiClient.put<ApiResource<SupplierProduct[]>>(`/admin/suppliers/${supplierId}/products/${encodeURIComponent(productSlug)}`, pivot)).data.data,

  detach: async (supplierId: number, productSlug: string) =>
    (await apiClient.delete<ApiResource<SupplierProduct[]>>(`/admin/suppliers/${supplierId}/products/${encodeURIComponent(productSlug)}`)).data.data,
}
