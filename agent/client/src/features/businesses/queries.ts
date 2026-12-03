import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  BusinessDto,
  BusinessMemberDto,
  CreateBusinessInput,
  PaginationMeta,
  UpdateBusinessInput,
} from "@payproof/shared";
import { apiRequest } from "@/lib/api";

export function useBusinesses(page = 1, limit = 20) {
  return useQuery({
    queryKey: ["businesses", { page, limit }],
    queryFn: async () => {
      const result = await apiRequest<BusinessDto[]>(`/businesses?page=${page}&limit=${limit}`);
      return { businesses: result.data, meta: result.meta as PaginationMeta };
    },
  });
}

/** Phase One's UI manages the earliest business the user belongs to. */
export function usePrimaryBusiness() {
  return useQuery({
    queryKey: ["businesses", { page: 1, limit: 1 }],
    queryFn: async () => {
      const result = await apiRequest<BusinessDto[]>("/businesses?page=1&limit=1");
      return result.data[0] ?? null;
    },
  });
}

export function useBusiness(businessId: string | undefined) {
  return useQuery({
    queryKey: ["business", businessId],
    enabled: Boolean(businessId),
    queryFn: async () => {
      const result = await apiRequest<BusinessDto>(`/businesses/${businessId}`);
      return result.data;
    },
  });
}

export function useBusinessMembers(businessId: string | undefined, page = 1, limit = 50) {
  return useQuery({
    queryKey: ["business-members", businessId, { page, limit }],
    enabled: Boolean(businessId),
    queryFn: async () => {
      const result = await apiRequest<BusinessMemberDto[]>(
        `/businesses/${businessId}/members?page=${page}&limit=${limit}`,
      );
      return { members: result.data, meta: result.meta as PaginationMeta };
    },
  });
}

export function useCreateBusiness() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateBusinessInput) =>
      apiRequest<BusinessDto>("/businesses", { method: "POST", body: input }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["businesses"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useUpdateBusiness(businessId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateBusinessInput) =>
      apiRequest<BusinessDto>(`/businesses/${businessId}`, { method: "PATCH", body: input }),
    onSuccess: (result) => {
      queryClient.setQueryData(["business", businessId], result.data);
      void queryClient.invalidateQueries({ queryKey: ["businesses"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}
