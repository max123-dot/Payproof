import { useQuery } from "@tanstack/react-query";
import { publicInvoiceResponseSchema, type PublicInvoiceResponse } from "@payproof/shared";
import { apiRequest } from "@/lib/api";

/** Poll cadence while a submitted payment awaits backend confirmation. */
export const PAYMENT_POLL_INTERVAL_MS = 6_000;

/**
 * Poll only while the backend says the invoice is still PENDING. Any terminal
 * status (including PAID) stops the timer, as does a caller that is not
 * watching a submitted payment.
 */
export function publicInvoiceRefetchInterval(
  poll: boolean,
  status: string | undefined,
): number | false {
  if (!poll) return false;
  return status === "PENDING" ? PAYMENT_POLL_INTERVAL_MS : false;
}

/**
 * Public invoice status. The server is the only authority on PAID: the page
 * polls this endpoint after wallet submission and never infers payment from a
 * transaction hash or a client-side receipt.
 */
export function usePublicInvoice(publicId: string | undefined, options: { poll?: boolean } = {}) {
  return useQuery({
    queryKey: ["public-invoice", publicId],
    enabled: Boolean(publicId),
    queryFn: async () => {
      const { data } = await apiRequest<PublicInvoiceResponse>(`/public/invoices/${publicId}`);
      // Parse against the allow-list: unknown fields are dropped before render.
      return publicInvoiceResponseSchema.parse(data);
    },
    refetchInterval: (query) =>
      publicInvoiceRefetchInterval(options.poll ?? false, query.state.data?.status),
  });
}
