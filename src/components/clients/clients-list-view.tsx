'use client';

import { useRouter } from 'next/navigation';
import { useClientList } from '@forestar-be/core/clients/react';
import { ClientsTable, type DataTableState } from '@forestar-be/ui';
import { usePersistedState } from '@/lib/use-persisted-state';
import { useClientsApi } from '@/lib/use-clients-api';
import { notifyError } from '@/lib/notifications';
import { useEffect } from 'react';
import { ATELIER_CLIENT_COLUMNS } from './clients-columns';
import { DuplicatesBanner } from './duplicates-banner';
import { ReviewsBanner } from './reviews-banner';

const DEFAULT_TABLE_STATE: DataTableState = {
  sorting: [{ id: 'lastEntryDate', desc: true }],
  pagination: { pageIndex: 0, pageSize: 20 },
  columnVisibility: {},
  columnSizing: {},
  columnFilters: [],
};

/**
 * `/clients` (R009-S03, AC-01) : liste des clients Forestar. Entrée dans la
 * recherche ouvre la seule fiche qui correspond exactement (numéro, code
 * client, téléphone complet : FORESTAR-249). Le tableau, la
 * recherche (nom sans accents, téléphone, e-mail : faite par le serveur, une
 * seule règle, D-20) et la récupération viennent de `@forestar-be/core` et
 * `@forestar-be/ui` ; l'atelier n'ajoute que ses colonnes de passages et les
 * deux encarts (doublons probables, clients à vérifier).
 */
export default function ClientsListView() {
  const router = useRouter();
  const api = useClientsApi();
  const list = useClientList(api);
  const [tableState, setTableState, hydrated] =
    usePersistedState<DataTableState>(
      'atelier.clients.tableState',
      DEFAULT_TABLE_STATE,
    );

  useEffect(() => {
    if (list.error) notifyError(list.error);
  }, [list.error]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <ReviewsBanner />
      <DuplicatesBanner />
      <ClientsTable
        className="min-h-0 flex-1"
        key={hydrated ? 'hydrated' : 'initial'}
        clients={list.clients}
        loading={list.loading}
        search={list.query}
        onSearchChange={list.setQuery}
        onRowClick={(row) => router.push(`/clients/${row.id}`)}
        exactMatch={list.exactMatch}
        extraColumns={ATELIER_CLIENT_COLUMNS}
        state={tableState}
        onStateChange={setTableState}
        labels={{ search: 'Nom, téléphone, e-mail ou n° client' }}
      />
    </div>
  );
}
