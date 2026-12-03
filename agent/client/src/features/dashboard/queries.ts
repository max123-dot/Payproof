import { useQuery } from "@tanstack/react-query";
import type { DashboardDto } from "@payproof/shared";
import { apiRequest } from "@/lib/api";

export function useDashboard() {
  return useQuery({
    queryKey: ["dashboard"],
    queryFn: async () => {
      const { data } = await apiRequest<DashboardDto>("/dashboard");
      return data;
    },
  });
}
