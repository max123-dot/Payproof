import { createContext, useContext } from "react";
import type { BusinessDto } from "@payproof/shared";

export interface BusinessContextValue {
  businesses: BusinessDto[];
  selectedBusiness: BusinessDto | null;
  selectedBusinessId: string | null;
  setSelectedBusinessId: (businessId: string) => void;
  isPending: boolean;
  isError: boolean;
  error: unknown;
}

export const emptyBusinessContext: BusinessContextValue = {
  businesses: [],
  selectedBusiness: null,
  selectedBusinessId: null,
  setSelectedBusinessId: () => {},
  isPending: false,
  isError: false,
  error: null,
};

export const BusinessContext = createContext<BusinessContextValue>(emptyBusinessContext);

export function useBusinessSelection(): BusinessContextValue {
  return useContext(BusinessContext);
}

/** Query-shaped view of the selected business for existing pages. */
export function useSelectedBusiness() {
  const { selectedBusiness, isPending, isError, error } = useBusinessSelection();
  return { data: selectedBusiness, isPending, isError, error };
}
