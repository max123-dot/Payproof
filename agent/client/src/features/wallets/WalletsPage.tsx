import { useState } from "react";
import { Link } from "react-router";
import { BUSINESS_EDIT_ROLES, type WalletResponse } from "@payproof/shared";
import { Alert } from "@/components/ui/Alert";
import { NeutralBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { WalletIcon } from "@/components/ui/icons";
import { useBusinessSelection } from "@/features/businesses/business-context";
import { usePublicNetwork } from "@/features/network/queries";
import { errorMessage } from "@/lib/form-errors";
import { formatDateTime } from "@/lib/format";
import {
  ensureQdayNetwork,
  getInjectedProvider,
  requestWalletAccounts,
  signWalletMessage,
  walletErrorMessage,
} from "@/lib/wallet";
import { useCreateWalletChallenge, useRevokeWallet, useVerifyWallet, useWallets } from "./queries";

export default function WalletsPage() {
  const { selectedBusiness } = useBusinessSelection();
  const businessId = selectedBusiness?.id;
  const walletsQuery = useWallets(businessId);
  const networkQuery = usePublicNetwork();
  const challenge = useCreateWalletChallenge(businessId);
  const verify = useVerifyWallet(businessId);
  const revoke = useRevokeWallet(businessId);
  const { notify } = useToast();
  const [linking, setLinking] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  const canManage = selectedBusiness ? BUSINESS_EDIT_ROLES.includes(selectedBusiness.role) : false;

  async function handleLinkWallet() {
    setLinkError(null);
    const network = networkQuery.data;
    if (!network) {
      setLinkError("Network configuration is unavailable. Reload the page and try again.");
      return;
    }

    setLinking(true);
    try {
      const provider = getInjectedProvider();
      const address = await requestWalletAccounts(provider);
      // Refuse to ask for a signature on any other chain. If this throws, no
      // challenge or verification request is sent.
      await ensureQdayNetwork(provider, network);

      const created = await challenge.mutateAsync({ address, chainId: network.chainId });
      // A rejected personal_sign throws here; the challenge is simply unused
      // and the server expires it. No verify request is sent.
      const signature = await signWalletMessage(provider, address, created.message);
      await verify.mutateAsync({
        challengeId: created.challengeId,
        message: created.message,
        signature,
      });

      notify("Wallet linked.");
    } catch (error) {
      setLinkError(walletErrorMessage(error));
    } finally {
      setLinking(false);
    }
  }

  async function handleRevoke(wallet: WalletResponse) {
    try {
      await revoke.mutateAsync(wallet.id);
      notify("Wallet link revoked.");
    } catch (error) {
      notify(errorMessage(error), "danger");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Payments"
        title="Wallets"
        description="A wallet is linked only after you sign a SIWE message. Address alone is never proof of ownership."
        actions={
          canManage ? (
            <Button onClick={() => void handleLinkWallet()} loading={linking}>
              Link wallet
            </Button>
          ) : null
        }
      />

      {networkQuery.isError ? (
        <Alert tone="warning" title="Network configuration unavailable">
          {errorMessage(networkQuery.error)}
        </Alert>
      ) : null}

      {linkError ? (
        <Alert tone="danger" title="Could not link wallet">
          {linkError}
        </Alert>
      ) : null}

      {!selectedBusiness ? (
        <EmptyState
          icon={<WalletIcon className="size-5" />}
          title="Create a business first"
          description="Wallets belong to a business. Create one from the business page, then link a wallet here."
          action={
            <Link to="/app/business" className="text-sm font-medium text-accent hover:underline">
              Go to business profile
            </Link>
          }
        />
      ) : walletsQuery.isPending ? (
        <Card className="p-6">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="mt-3 h-14 w-full" />
        </Card>
      ) : walletsQuery.isError ? (
        <Alert tone="danger" title="Could not load wallets">
          {errorMessage(walletsQuery.error)}
        </Alert>
      ) : walletsQuery.data.wallets.length === 0 ? (
        <EmptyState
          icon={<WalletIcon className="size-5" />}
          title="No wallet linked yet"
          description="Link the merchant wallet that should receive QDay testnet payments for this business."
        />
      ) : (
        <Card>
          <CardHeader
            title="Linked wallets"
            description={`${walletsQuery.data.meta.total} wallet link(s) for ${selectedBusiness.name}.`}
          />
          <CardBody className="p-0">
            <ul className="divide-y divide-line">
              {walletsQuery.data.wallets.map((wallet) => (
                <li
                  key={wallet.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-6"
                >
                  <div className="min-w-0">
                    <p className="break-all font-mono text-sm text-ink">{wallet.addressChecksum}</p>
                    <p className="mt-1 text-xs text-muted">
                      Chain {wallet.chainId} · Verified {formatDateTime(wallet.verifiedAt)}
                      {wallet.revokedAt ? ` · Revoked ${formatDateTime(wallet.revokedAt)}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <NeutralBadge>{wallet.status === "ACTIVE" ? "Active" : "Revoked"}</NeutralBadge>
                    {canManage && wallet.status === "ACTIVE" ? (
                      <Button
                        variant="danger"
                        size="sm"
                        loading={revoke.isPending && revoke.variables === wallet.id}
                        onClick={() => void handleRevoke(wallet)}
                      >
                        Revoke
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      )}

      <Alert tone="info" title="Proof, not just an address">
        Linking asks your wallet to sign a one-time SIWE message. PayProof never asks for a private
        key, seed phrase, or transaction signature, and stores only a digest of the challenge nonce.
      </Alert>
    </div>
  );
}
