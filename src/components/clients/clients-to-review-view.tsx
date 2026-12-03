'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  toClientReviewRows,
  type ClientReview,
  type ClientReviewListStatus,
  type ClientReviewRow,
} from '@forestar-be/core/clients';
import {
  ClientReviewDialog,
  ClientsToReviewTable,
  EmptyState,
} from '@forestar-be/ui';
import { isHttpError } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notifications';
import { useClientsApi } from '@/lib/use-clients-api';
import BackButton from '@/components/back-button';

/**
 * `/clients/a-verifier` (248-07) : les coordonnées reçues du site, de la
 * boutique ou de Dolibarr qui demandent une décision. Le tableau,
 * les filtres et la modale « Traiter » viennent de `@forestar-be/ui` ; les cas
 * (libellés, mode de traitement) de `@forestar-be/core/clients`. L'atelier ne
 * fait que charger la liste d'un état et appliquer la décision choisie.
 */
export default function ClientsToReviewView() {
  const api = useClientsApi();
  const [status, setStatus] = useState<ClientReviewListStatus>('OPEN');
  // Dernière liste reçue, avec l'état et la version qu'elle répond : tant
  // qu'ils diffèrent de ceux demandés, le tableau est en chargement.
  const [loaded, setLoaded] = useState<{
    status: ClientReviewListStatus;
    version: number;
    reviews: ClientReview[];
  } | null>(null);
  const [version, setVersion] = useState(0);
  const [forbidden, setForbidden] = useState(false);
  const [processing, setProcessing] = useState<ClientReview | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api
      .listReviews(status, { signal: controller.signal })
      .then((reviews) => {
        if (controller.signal.aborted) return;
        setLoaded({ status, version, reviews });
        setForbidden(false);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        console.error('Error fetching client reviews:', error);
        if (isHttpError(error) && error.status === 403) {
          setForbidden(true);
        } else {
          notifyError(
            isHttpError(error)
              ? error.message
              : "Une erreur s'est produite lors de la récupération des clients à vérifier",
          );
        }
        setLoaded({ status, version, reviews: [] });
      });
    return () => controller.abort();
  }, [api, status, version]);

  async function reopen(row: ClientReviewRow) {
    try {
      await api.reopenReview(row.id);
      notifySuccess('Entrée rouverte');
      setVersion((current) => current + 1);
    } catch (error) {
      console.error('Error reopening client review:', error);
      notifyError(
        isHttpError(error)
          ? error.message
          : "L'entrée n'a pas pu être rouverte",
      );
    }
  }

  const loading = loaded?.status !== status || loaded.version !== version;
  const reviews = loaded?.reviews;

  const rows = useMemo(() => toClientReviewRows(reviews ?? []), [reviews]);

  if (forbidden) {
    return (
      <EmptyState
        title="Accès refusé"
        description="Les clients à vérifier sont réservés au back-office."
      />
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <BackButton fallback="/clients" />
      <ClientsToReviewTable
        className="min-h-0 flex-1"
        rows={rows}
        status={status}
        onStatusChange={setStatus}
        onProcess={(row: ClientReviewRow) => setProcessing(row.review)}
        onReopen={(row: ClientReviewRow) => void reopen(row)}
        loading={loading}
      />
      <ClientReviewDialog
        review={processing}
        onClose={() => setProcessing(null)}
        searchApi={api}
        onResolve={async (resolution, review) => {
          await api.resolveReview(review.id, resolution);
          notifySuccess('Entrée traitée');
          setVersion((current) => current + 1);
        }}
      />
    </div>
  );
}
