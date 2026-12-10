import { lazy, Suspense, useEffect } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes, useLocation } from "react-router";
import { FullPageSpinner } from "@/components/ui/Spinner";
import { ToastProvider } from "@/components/ui/Toast";
import { AuthProvider } from "@/features/auth/AuthProvider";
import { BusinessProvider } from "@/features/businesses/BusinessProvider";
import { AppLayout } from "@/layouts/AppLayout";
import { PublicLayout } from "@/layouts/PublicLayout";
import { queryClient } from "@/lib/query-client";
import { ProtectedRoute } from "@/routes/ProtectedRoute";

// Route-level code splitting keeps the landing page out of the authenticated
// bundle and vice versa (TIME_SPACE_COMPLEXITY.md §7.1).
const LandingPage = lazy(() => import("@/features/marketing/LandingPage"));
const LoginPage = lazy(() => import("@/features/auth/LoginPage"));
const RegisterPage = lazy(() => import("@/features/auth/RegisterPage"));
const ForgotPasswordPage = lazy(() => import("@/features/auth/ForgotPasswordPage"));
const ResetPasswordPage = lazy(() => import("@/features/auth/ResetPasswordPage"));
const PrivacyPage = lazy(() => import("@/features/marketing/PrivacyPage"));
const TermsPage = lazy(() => import("@/features/marketing/TermsPage"));
const DashboardPage = lazy(() => import("@/features/dashboard/DashboardPage"));
const BusinessProfilePage = lazy(() => import("@/features/businesses/BusinessProfilePage"));
const BusinessSettingsPage = lazy(() => import("@/features/businesses/BusinessSettingsPage"));
const TeamPage = lazy(() => import("@/features/businesses/TeamPage"));
const WalletsPage = lazy(() => import("@/features/wallets/WalletsPage"));
const InvoicesPage = lazy(() => import("@/features/invoices/InvoicesPage"));
const NewInvoicePage = lazy(() => import("@/features/invoices/NewInvoicePage"));
const InvoiceDetailPage = lazy(() => import("@/features/invoices/InvoiceDetailPage"));
const VerifyInvoicePage = lazy(() => import("@/features/verify/VerifyInvoicePage"));
const AccountSettingsPage = lazy(() => import("@/features/account/AccountSettingsPage"));
const SecuritySettingsPage = lazy(() => import("@/features/security/SecuritySettingsPage"));
const NotFoundPage = lazy(() => import("@/routes/NotFoundPage"));

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
            <ScrollToTop />
            <Suspense fallback={<FullPageSpinner label="Loading page" />}>
              <Routes>
                <Route element={<PublicLayout />}>
                  <Route index element={<LandingPage />} />
                  <Route path="login" element={<LoginPage />} />
                  <Route path="register" element={<RegisterPage />} />
                  <Route path="forgot-password" element={<ForgotPasswordPage />} />
                  <Route path="reset-password" element={<ResetPasswordPage />} />
                  <Route path="privacy" element={<PrivacyPage />} />
                  <Route path="terms" element={<TermsPage />} />
                  <Route path="verify/:publicId" element={<VerifyInvoicePage />} />
                </Route>

                <Route
                  path="app"
                  element={
                    <ProtectedRoute>
                      <BusinessProvider>
                        <AppLayout />
                      </BusinessProvider>
                    </ProtectedRoute>
                  }
                >
                  <Route index element={<DashboardPage />} />
                  <Route path="business" element={<BusinessProfilePage />} />
                  <Route path="business/settings" element={<BusinessSettingsPage />} />
                  <Route path="business/team" element={<TeamPage />} />
                  <Route path="wallets" element={<WalletsPage />} />
                  <Route path="invoices" element={<InvoicesPage />} />
                  <Route path="invoices/new" element={<NewInvoicePage />} />
                  <Route path="invoices/:invoiceId" element={<InvoiceDetailPage />} />
                  <Route path="account" element={<AccountSettingsPage />} />
                  <Route path="security" element={<SecuritySettingsPage />} />
                </Route>

                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
