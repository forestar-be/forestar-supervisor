'use client';

import { useState } from 'react';
import {
  clientDisplayName,
  type ClientSummary,
} from '@forestar-be/core/clients';
import { ClientSearchDialog, ConfirmDialog } from '@forestar-be/ui';
import { useClientsApi } from '@/lib/use-clients-api';

interface ChangeClientDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Écarté des résultats : rattacher au même client n'a pas de sens. */
  currentClientId: number;
  onConfirm: (clientId: number) => Promise<void>;
  loading: boolean;
}

/**
 * R009-S02 (AC-06) — « Changer de client » d'une fiche active : la recherche
 * commune de `@forestar-be/ui` (`ClientSearchDialog`), puis confirmation par
 * `ConfirmDialog` avant de rattacher la fiche.
 */
export function ChangeClientDialog({
  open,
  onOpenChange,
  currentClientId,
  onConfirm,
  loading,
}: ChangeClientDialogProps) {
  const api = useClientsApi();
  const [pending, setPending] = useState<ClientSummary | null>(null);

  return (
    <>
      <ClientSearchDialog
        open={open && !pending}
        onClose={() => !loading && onOpenChange(false)}
        api={api}
        excludeId={currentClientId}
        title="Changer de client"
        onPick={setPending}
      />
      <ConfirmDialog
        open={!!pending}
        title="Changer de client"
        message={
          pending
            ? `Rattacher cette fiche à ${clientDisplayName(pending)} ?`
            : ''
        }
        type="warning"
        confirmText="Changer"
        cancelText="Annuler"
        isLoading={loading}
        onConfirm={() => {
          if (!pending) return;
          const clientId = pending.id;
          void (async () => {
            await onConfirm(clientId);
            setPending(null);
            onOpenChange(false);
          })();
        }}
        onClose={() => setPending(null)}
      />
    </>
  );
}
