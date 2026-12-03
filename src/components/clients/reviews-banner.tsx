'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { UserRoundCheck } from 'lucide-react';
import { Button } from '@forestar-be/ui';
import { useClientsApi } from '@/lib/use-clients-api';

/**
 * Encart « N clients à vérifier » en tête de `/clients` : les entrées en
 * attente (`GET /supervisor/clients/reviews?status=OPEN`). Silencieux si la
 * liste est vide ou refusée (403 `client_reviews_forbidden` hors back-office).
 */
export function ReviewsBanner() {
  const api = useClientsApi();
  const [count, setCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api
      .listReviews('OPEN', { signal: controller.signal })
      .then((reviews) => {
        if (!controller.signal.aborted) setCount(reviews.length);
      })
      .catch(() => {
        if (!controller.signal.aborted) setCount(0);
      });
    return () => controller.abort();
  }, [api]);

  if (count === 0) return null;

  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-info/40 bg-info/15 px-3 py-2 text-sm"
    >
      <UserRoundCheck className="size-4 shrink-0 text-info" />
      <span className="flex-1 font-medium">
        {count} client{count > 1 ? 's' : ''} à vérifier{' '}
        <span className="font-normal text-muted-foreground">
          : des coordonnées reçues de la caisse, du site, de la boutique ou de
          Dolibarr qui demandent une décision.
        </span>
      </span>
      <Button
        size="sm"
        variant="outline"
        render={<Link href="/clients/a-verifier" />}
        nativeButton={false}
      >
        Voir les clients à vérifier
      </Button>
    </div>
  );
}
