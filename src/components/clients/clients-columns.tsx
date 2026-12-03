'use client';

import type { ColumnDef } from '@forestar-be/ui';
import type { ClientSummary } from '@forestar-be/core/clients';
import dayjs from '@/lib/dayjs';

/**
 * Colonnes propres à l'atelier, ajoutées après les colonnes communes de
 * `ClientsTable` (nom, société, téléphone, e-mail, ville) : le nombre de
 * passages et le dernier. Le tri par défaut se fait sur ce dernier,
 * décroissant, comme le renvoie déjà `GET /supervisor/clients`.
 */
export const ATELIER_CLIENT_COLUMNS: ColumnDef<ClientSummary>[] = [
  {
    id: 'repairCount',
    size: 110,
    accessorKey: 'repairCount',
    header: 'Passages',
  },
  {
    id: 'lastEntryDate',
    size: 150,
    accessorFn: (row) => row.lastEntryDate ?? '',
    header: 'Dernier passage',
    cell: ({ getValue }) => {
      const value = getValue<string>();
      return value ? dayjs(value).format('DD/MM/YYYY') : '—';
    },
  },
];
