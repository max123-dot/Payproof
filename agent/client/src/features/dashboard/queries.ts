import { useQuery } from "@tanstack/react-query";
import type { DashboardDto } from "@payproof/shared";
import { apiRequest } from "@/lib/api";

export function useDashboard(businessId?: string | null) {
  return useQuery({
    queryKey: ["dashboard", businessId ?? null],
    queryFn: async () => {
      const query = businessId ? `?businessId=${encodeURIComponent(businessId)}` : "";
      const { data } = await apiRequest<DashboardDto>(`/dashboard${query}`);
      return data;
    },
  });
}
