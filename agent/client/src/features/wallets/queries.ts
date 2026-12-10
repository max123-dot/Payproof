import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  CreateWalletChallengeInput,
  PaginationMeta,
  VerifyWalletChallengeInput,
  WalletChallengeResponse,
  WalletResponse,
} from "@payproof/shared";
import { apiRequest } from "@/lib/api";

export function useWallets(businessId: string | undefined, page = 1, limit = 100) {
  return useQuery({
    queryKey: ["wallets", businessId, { page, limit }],
    enabled: Boolean(businessId),
    queryFn: async () => {
      const result = await apiRequest<WalletResponse[]>(
        `/businesses/${businessId}/wallets?page=${page}&limit=${limit}`,
      );
      return { wallets: result.data, meta: result.meta as PaginationMeta };
    },
  });
}

export function useCreateWalletChallenge(businessId: string | undefined) {
  return useMutation({
    mutationFn: async (input: CreateWalletChallengeInput) => {
      const { data } = await apiRequest<WalletChallengeResponse>(
        `/businesses/${businessId}/wallets/challenges`,
        { method: "POST", body: input },
      );
      return data;
    },
  });
}

export function useVerifyWallet(businessId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: VerifyWalletChallengeInput) => {
      const { data } = await apiRequest<WalletResponse>(
        `/businesses/${businessId}/wallets/verify`,
        { method: "POST", body: input },
      );
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["wallets", businessId] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useRevokeWallet(businessId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (walletId: string) => {
      const { data } = await apiRequest<WalletResponse>(
        `/businesses/${businessId}/wallets/${walletId}`,
        { method: "DELETE" },
      );
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["wallets", businessId] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}
