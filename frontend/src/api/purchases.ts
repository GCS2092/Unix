import { apiClient } from "./client"
import type { ApiResource } from "../types"

export type PurchaseOrderStatus = "draft" | "sent" | "partially_received" | "received" | "cancelled"

export interface PurchaseOrderItem {
  id: number
  product_id: number | null
  product_name: string | null
  product_slug: string | null
  supplier_sku: string | null
  quantity_ordered: number
  quantity_received: number
  remaining: number
  unit_cost: number | null
  line_total: number
}

export interface PurchaseReceiptItem {
  id: number
  product_name: string | null
  quantity: number
  unit_cost: number | null
}

export interface PurchaseReceipt {
  id: number
  note: string | null
  received_by: string | null
  created_at: string | null
  items: PurchaseReceiptItem[]
}

export interface PurchaseOrderPayment {
  id: number
  amount: number
  method: string | null
  paid_at: string | null
  note: string | null
  created_by: string | null
}

export interface PurchaseOrderSeller {
  name: string
  legal_name: string
  shop_name: string
  address: string
  phone: string
  email: string
  opening_hours: string
  ninea: string
  rccm: string
  footer: string
}

export interface PurchaseOrderRow {
  id: number
  reference: string
  status: PurchaseOrderStatus
  status_label: string
  order_date: string | null
  expected_date: string | null
  total_amount: number
  supplier: {
    id: number
    name: string
    contact_name?: string | null
    email?: string | null
    phone?: string | null
    address?: string | null
    city?: string | null
    country?: string | null
  } | null
  created_by: string | null
  items_count: number | null
  units_ordered: number | null
  units_received: number | null
  notes: string | null
  created_at: string | null
  items?: PurchaseOrderItem[]
  receipts?: PurchaseReceipt[]
  payments?: PurchaseOrderPayment[]
  received_amount?: number
  seller?: PurchaseOrderSeller | null
  editable?: boolean
}

export interface PurchaseOrderPayload {
  supplier_id: number
  order_date: string
  expected_date?: string | null
  notes?: string | null
  items: {
    product_id: number
    quantity_ordered: number
    unit_cost?: number | null
    supplier_sku?: string | null
  }[]
}

export interface Paginated<T> {
  data: T[]
  meta: { current_page: number; last_page: number; total: number }
}

export interface SupplierPaymentRow {
  id: number
  amount: number
  method: string | null
  paid_at: string | null
  note: string | null
  supplier: { id: number; name: string } | null
  purchase_order: { id: number; reference: string } | null
  created_by: string | null
  created_at: string | null
}

export interface SupplierBalance {
  supplier_id: number
  supplier: string
  ordered: number
  paid: number
  balance: number
  orders_count: number
}

export const purchaseOrdersApi = {
  list: async (params: { status?: string; supplier_id?: number; q?: string; page?: number } = {}) =>
    (await apiClient.get<Paginated<PurchaseOrderRow>>("/admin/purchase-orders", { params })).data,

  get: async (id: number) =>
    (await apiClient.get<ApiResource<PurchaseOrderRow>>(`/admin/purchase-orders/${id}`)).data.data,

  create: async (payload: PurchaseOrderPayload) =>
    (await apiClient.post<ApiResource<PurchaseOrderRow>>("/admin/purchase-orders", payload)).data.data,

  update: async (id: number, payload: Partial<PurchaseOrderPayload>) =>
    (await apiClient.put<ApiResource<PurchaseOrderRow>>(`/admin/purchase-orders/${id}`, payload)).data.data,

  remove: async (id: number) => apiClient.delete(`/admin/purchase-orders/${id}`),

  send: async (id: number) =>
    (await apiClient.post<{ data: PurchaseOrderRow; meta?: { emailed?: "queued" | "no_email" | "failed" } }>(`/admin/purchase-orders/${id}/send`)).data,

  pdf: async (id: number) =>
    apiClient.get(`/admin/purchase-orders/${id}/pdf`, { responseType: "blob" }),

  email: async (id: number) =>
    (await apiClient.post<{ data: PurchaseOrderRow; meta?: { emailed?: "queued" | "no_email" | "failed" } }>(`/admin/purchase-orders/${id}/email`)).data,

  cancel: async (id: number) =>
    (await apiClient.post<ApiResource<PurchaseOrderRow>>(`/admin/purchase-orders/${id}/cancel`)).data.data,

  receive: async (id: number, items: { item_id: number; quantity: number }[], note?: string) =>
    (await apiClient.post<{ data: { receipt_id: number; status: PurchaseOrderStatus } }>(
      `/admin/purchase-orders/${id}/receipts`, { items, note: note || null },
    )).data.data,
}

export const supplierPaymentsApi = {
  balances: async () =>
    (await apiClient.get<ApiResource<SupplierBalance[]>>("/admin/supplier-payments/balances")).data.data,

  list: async (supplierId?: number) =>
    (await apiClient.get<Paginated<SupplierPaymentRow>>("/admin/supplier-payments", {
      params: supplierId ? { supplier_id: supplierId } : {},
    })).data,

  create: async (payload: {
    supplier_id: number
    purchase_order_id?: number | null
    amount: number
    method?: string | null
    paid_at?: string | null
    note?: string | null
  }) => (await apiClient.post<ApiResource<SupplierPaymentRow>>("/admin/supplier-payments", payload)).data.data,

  remove: async (id: number) => apiClient.delete(`/admin/supplier-payments/${id}`),
}
