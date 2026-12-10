import { useQuery } from "@tanstack/react-query";
import type { PublicNetworkConfig } from "@payproof/shared";
import { apiRequest } from "@/lib/api";

/**
 * Network metadata is served by the API so the SPA never hardcodes chain or
 * token values. Cached for the session; the server sets a short cache header.
 */
export function usePublicNetwork() {
  return useQuery({
    queryKey: ["public-network"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await apiRequest<PublicNetworkConfig>("/public/network");
      return data;
    },
  });
}
