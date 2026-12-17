'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { SearchX } from 'lucide-react';
import {
  buildClientRecap,
  clientDisplayName,
  clientNumberLabel,
} from '@forestar-be/core/clients';
import { useClientDetail } from '@forestar-be/core/clients/react';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ClientCoordinatesCard,
  ClientEditDialog,
  ClientRecapCards,
  ClientSearchDialog,
  EmptyState,
  PageHeader,
  Spinner,
  StatusBadge,
} from '@forestar-be/ui';
import dayjs from '@/lib/dayjs';
import { useClientsApi } from '@/lib/use-clients-api';
import { notifyError, notifySuccess } from '@/lib/notifications';
import {
  formatCurrency,
  getInvoiceStatusLabel,
  getInvoiceStatusTone,
} from '@/lib/invoice';
import type { ServiceInvoiceStatus } from '@/lib/types';
import BackButton from '@/components/back-button';

const REPAIR_STATE_TONE: Record<
  string,
  'success' | 'warning' | 'info' | 'neutral'
> = {
  Terminé: 'success',
};

const formatDay = (value: string | null | undefined) =>
  value ? dayjs(value).format('DD/MM/YYYY') : '—';

/**
 * `/clients/[id]` (248-07, maquette « fiche client commune ») : les
 * coordonnées avec leur crayon, le tableau détaillé des passages à l'atelier,
 * les factures, puis une carte courte par autre domaine (locations, robots,
 * boutique, Dolibarr) avec le lien vers son application. Le chargement, la
 * modale de modification (un 409 `client_conflict` s'affiche sous le champ en
 * cause, avec « Voir » et « Fusionner »), la recherche de « Fusionner avec une
 * autre fiche » et les cartes viennent de `@forestar-be/core` et
 * `@forestar-be/ui`.
 */
export default function ClientDetailView() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const api = useClientsApi();
  const detail = useClientDetail(api, Number(id));
  const { client } = detail;

  const [editing, setEditing] = useState(false);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (detail.error && !detail.notFound) notifyError(detail.error);
  }, [detail.error, detail.notFound]);

  const cards = useMemo(
    () =>
      client ? buildClientRecap(client, { currentApp: 'supervisor' }) : [],
    [client],
  );

  if (detail.notFound) {
    return (
      <EmptyState
        icon={SearchX}
        title="Client introuvable"
        description="Ce client n'existe pas ou a été fusionné avec un autre."
      />
    );
  }

  if (detail.loading && !client) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <Spinner size="lg" label="Chargement du client…" />
      </div>
    );
  }

  if (!client) return null;

  const mergeWith = (otherId: number) =>
    router.push(`/clients/fusionner?a=${client.id}&b=${otherId}`);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <BackButton fallback="/clients" />

      <PageHeader
        title={clientDisplayName(client) || 'Client'}
        description={
          // FORESTAR-249 : numéro de fiche, code client Dolibarr, numéros
          // absorbés par une fusion (toujours valables), et l'ancien numéro
          // demandé quand il a ouvert cette fiche.
          [
            clientNumberLabel(client.id),
            client.code,
            client.formerNumbers?.length
              ? `ancien${client.formerNumbers.length > 1 ? 's' : ''} n° ${client.formerNumbers.join(', ')}`
              : null,
            client.redirectedFrom
              ? `le n° ${client.redirectedFrom} a été fusionné dans cette fiche`
              : null,
          ]
            .filter(Boolean)
            .join(' · ')
        }
        actions={
          <Button variant="outline" onClick={() => setSearching(true)}>
            Fusionner avec une autre fiche
          </Button>
        }
      />

      <ClientCoordinatesCard client={client} onEdit={() => setEditing(true)} />
      <ClientEditDialog
        client={editing ? client : null}
        onClose={() => setEditing(false)}
        clientHref={(otherId) => `/clients/${otherId}`}
        onMerge={(otherId) => mergeWith(otherId)}
        onSave={async (changes) => {
          const updated = await api.update(client.id, changes);
          detail.setClient({ ...client, ...updated });
          notifySuccess('Client mis à jour avec succès');
        }}
      />
      <ClientSearchDialog
        open={searching}
        onClose={() => setSearching(false)}
        api={api}
        excludeId={client.id}
        title="Fusionner avec une autre fiche"
        onPick={(other) => {
          setSearching(false);
          mergeWith(other.id);
        }}
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-semibold">
            Atelier{' '}
            <span className="text-sm font-normal text-muted-foreground">
              · {client.machineRepairs.length} passage
              {client.machineRepairs.length > 1 ? 's' : ''}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {client.machineRepairs.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucun passage.</p>
          ) : (
            <div className="overflow-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-xs text-muted-foreground">
                    <th className="px-2 py-2 text-left">N°</th>
                    <th className="px-2 py-2 text-left">Entrée</th>
                    <th className="px-2 py-2 text-left">Sortie</th>
                    <th className="px-2 py-2 text-left">Machine</th>
                    <th className="px-2 py-2 text-left">État</th>
                  </tr>
                </thead>
                <tbody>
                  {client.machineRepairs.map((repair) => (
                    <tr
                      key={repair.id}
                      className="cursor-pointer border-b border-border last:border-0 hover:bg-accent"
                      onClick={() => router.push(`/reparation/${repair.id}`)}
                    >
                      <td className="px-2 py-2 font-medium">#{repair.id}</td>
                      <td className="px-2 py-2">
                        {formatDay(repair.entry_date)}
                      </td>
                      <td className="px-2 py-2">
                        {formatDay(repair.exit_date)}
                      </td>
                      <td className="px-2 py-2">
                        {[repair.machine_type_name, repair.brand_name]
                          .filter(Boolean)
                          .join(' · ') || '—'}
                      </td>
                      <td className="px-2 py-2">
                        <StatusBadge
                          tone={
                            REPAIR_STATE_TONE[repair.state ?? ''] ?? 'neutral'
                          }
                        >
                          {repair.state || 'Non commencé'}
                        </StatusBadge>
                        {repair.archived_at && (
                          <StatusBadge tone="neutral" className="ml-1">
                            Archivée
                          </StatusBadge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex items-center justify-between gap-2">
          <CardTitle className="text-lg font-semibold">Factures</CardTitle>
          <Button
            size="sm"
            variant="outline"
            render={<Link href={`/factures/nouveau?client=${client.id}`} />}
            nativeButton={false}
          >
            Nouvelle facture
          </Button>
        </CardHeader>
        <CardContent>
          {client.serviceInvoices.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune facture.</p>
          ) : (
            <div className="overflow-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-xs text-muted-foreground">
                    <th className="px-2 py-2 text-left">N°</th>
                    <th className="px-2 py-2 text-left">Date</th>
                    <th className="px-2 py-2 text-left">État</th>
                    <th className="px-2 py-2 text-left">Total TTC</th>
                    <th className="px-2 py-2 text-left">Fiche</th>
                  </tr>
                </thead>
                <tbody>
                  {client.serviceInvoices.map((invoice) => (
                    <tr
                      key={invoice.id}
                      className="cursor-pointer border-b border-border last:border-0 hover:bg-accent"
                      onClick={() => router.push(`/factures/${invoice.id}`)}
                    >
                      <td className="px-2 py-2 font-medium">
                        {invoice.invoiceNumber}
                      </td>
                      <td className="px-2 py-2">
                        {dayjs(invoice.createdAt).format('DD/MM/YYYY')}
                      </td>
                      <td className="px-2 py-2">
                        <StatusBadge
                          tone={getInvoiceStatusTone(
                            invoice.status as ServiceInvoiceStatus,
                          )}
                        >
                          {getInvoiceStatusLabel(
                            invoice.status as ServiceInvoiceStatus,
                          )}
                        </StatusBadge>
                      </td>
                      <td className="px-2 py-2">
                        {formatCurrency(invoice.totalTTC ?? 0)}
                      </td>
                      <td className="px-2 py-2">
                        {invoice.machineRepairId ? (
                          <Link
                            href={`/reparation/${invoice.machineRepairId}`}
                            className="underline"
                            onClick={(event) => event.stopPropagation()}
                          >
                            #{invoice.machineRepairId}
                          </Link>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <ClientRecapCards cards={cards} />
    </div>
  );
}
