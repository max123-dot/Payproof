import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { BusinessContext, type BusinessContextValue } from "./business-context";
import { useBusinesses } from "./queries";

const STORAGE_KEY = "payproof.selectedBusinessId";

function readStoredId(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * Holds the explicitly selected business for the authenticated shell. The
 * selection is persisted so a reload keeps the same business in view; it is
 * never used as an authorization signal — every request is re-checked
 * membership-first by the API.
 */
export function BusinessProvider({ children }: { children: ReactNode }) {
  const businessesQuery = useBusinesses(1, 100);
  const businesses = useMemo(() => businessesQuery.data?.businesses ?? [], [businessesQuery.data]);
  const [storedId, setStoredId] = useState<string | null>(readStoredId);

  // Derive the effective selection instead of synchronising it in an effect: a
  // stale stored id falls back to the first membership without a render
  // cascade. The stored value remains authoritative while it is valid.
  const selectedId = useMemo(() => {
    if (storedId && businesses.some((business) => business.id === storedId)) return storedId;
    return businesses[0]?.id ?? null;
  }, [businesses, storedId]);

  // Persist the derived selection for the next reload. This only touches an
  // external system (storage), so it is a legitimate effect.
  useEffect(() => {
    if (!selectedId) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, selectedId);
    } catch {
      // Storage can be disabled; selection still works for this session.
    }
  }, [selectedId]);

  const setSelectedBusinessId = useCallback((businessId: string) => {
    setStoredId(businessId);
  }, []);

  const value = useMemo<BusinessContextValue>(() => {
    const selectedBusiness = businesses.find((business) => business.id === selectedId) ?? null;
    return {
      businesses,
      selectedBusiness,
      selectedBusinessId: selectedBusiness?.id ?? null,
      setSelectedBusinessId,
      isPending: businessesQuery.isPending,
      isError: businessesQuery.isError,
      error: businessesQuery.error,
    };
  }, [
    businesses,
    businessesQuery.error,
    businessesQuery.isError,
    businessesQuery.isPending,
    selectedId,
    setSelectedBusinessId,
  ]);

  return <BusinessContext.Provider value={value}>{children}</BusinessContext.Provider>;
}
