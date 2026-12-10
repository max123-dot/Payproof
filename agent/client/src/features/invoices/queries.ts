import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  CreateInvoiceInput,
  InvoiceDetailResponse,
  InvoiceResponse,
  PaginationMeta,
} from "@payproof/shared";
import { apiRequest } from "@/lib/api";

export function useInvoices(businessId: string | undefined, page = 1, limit = 20, status?: string) {
  return useQuery({
    queryKey: ["invoices", businessId, { page, limit, status: status ?? null }],
    enabled: Boolean(businessId),
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), limit: String(limit) });
      if (status) params.set("status", status);
      const result = await apiRequest<InvoiceResponse[]>(
        `/businesses/${businessId}/invoices?${params.toString()}`,
      );
      return { invoices: result.data, meta: result.meta as PaginationMeta };
    },
  });
}

export function useInvoice(businessId: string | undefined, invoiceId: string | undefined) {
  return useQuery({
    queryKey: ["invoice", businessId, invoiceId],
    enabled: Boolean(businessId && invoiceId),
    queryFn: async () => {
      const { data } = await apiRequest<InvoiceDetailResponse>(
        `/businesses/${businessId}/invoices/${invoiceId}`,
      );
      return data;
    },
  });
}

export function useCreateInvoice(businessId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateInvoiceInput) => {
      const { data } = await apiRequest<InvoiceResponse>(`/businesses/${businessId}/invoices`, {
        method: "POST",
        body: input,
      });
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["invoices", businessId] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useCancelInvoice(businessId: string | undefined, invoiceId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data } = await apiRequest<InvoiceResponse>(
        `/businesses/${businessId}/invoices/${invoiceId}/cancel`,
        { method: "POST" },
      );
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["invoice", businessId, invoiceId] });
      void queryClient.invalidateQueries({ queryKey: ["invoices", businessId] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}
