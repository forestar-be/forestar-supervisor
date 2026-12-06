'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronRight, TriangleAlert } from 'lucide-react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@forestar-be/ui';
import type { ClientDuplicatePair } from '@forestar-be/core/clients';
import { isHttpError } from '@/lib/api';
import { useClientsApi } from '@/lib/use-clients-api';
import { notifyError, notifySuccess } from '@/lib/notifications';

type PairClient = ClientDuplicatePair['a'];

/** « Jean Dupont (+32 470…) » : le nom seul ne distingue pas deux homonymes. */
const describe = (client: PairClient) =>
  `${`${client.firstName} ${client.lastName}`.trim() || 'Sans nom'} (${
    client.phone || 'sans téléphone'
  })`;

/**
 * R009-S04 (AC-03) — encart « Doublons probables » en tête de `/clients` :
 * les paires de clients au nom proche (`GET /supervisor/clients/duplicates`).
 * Chaque paire ouvre la fusion (AC-04, `/clients/fusionner`) ou s'écarte
 * (« Pas la même personne », `POST /supervisor/clients/duplicates/dismiss`).
 */
export function DuplicatesBanner() {
  const api = useClientsApi();
  const router = useRouter();
  const [pairs, setPairs] = useState<ClientDuplicatePair[] | null>(null);
  const [open, setOpen] = useState(false);
  const [dismissing, setDismissing] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .duplicates()
      .then((data) => {
        if (!cancelled) setPairs(data);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.error('Error fetching client duplicates:', error);
        notifyError(
          isHttpError(error)
            ? error.message
            : "Une erreur s'est produite lors de la récupération des doublons",
        );
      });
    return () => {
      cancelled = true;
    };
  }, [api]);

  if (!pairs || pairs.length === 0) return null;

  const openPair = (pair: ClientDuplicatePair) => {
    setOpen(false);
    router.push(`/clients/fusionner?a=${pair.a.id}&b=${pair.b.id}`);
  };

  /** « Pas la même personne » : la paire est mémorisée et sort de la liste. */
  const dismissPair = async (pair: ClientDuplicatePair) => {
    const key = `${pair.a.id}-${pair.b.id}`;
    setDismissing(key);
    try {
      await api.dismissDuplicate(pair.a.id, pair.b.id);
      setPairs((current) =>
        (current ?? []).filter((p) => `${p.a.id}-${p.b.id}` !== key),
      );
      notifySuccess('Paire écartée : elle ne sera plus proposée.');
    } catch (error: unknown) {
      notifyError(
        isHttpError(error)
          ? error.message
          : "La paire n'a pas pu être écartée. Réessayez.",
      );
    } finally {
      setDismissing(null);
    }
  };

  const count = pairs.length;

  return (
    <>
      <div
        role="status"
        className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-warning/40 bg-warning/15 px-3 py-2 text-sm"
      >
        <TriangleAlert className="size-4 shrink-0 text-warning" />
        <span className="flex-1 font-medium">
          {count} doublon{count > 1 ? 's' : ''} probable{count > 1 ? 's' : ''}{' '}
          <span className="font-normal text-muted-foreground">
            : des clients au nom proche, peut-être la même personne.
          </span>
        </span>
        <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
          Voir les paires
        </Button>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Doublons probables</DialogTitle>
            <DialogDescription>
              Comparez une paire pour fusionner les deux fiches, ou écartez-la
              si ce sont deux personnes : elle ne reviendra plus.
            </DialogDescription>
          </DialogHeader>
          <ul className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto">
            {pairs.map((pair) => (
              <li
                key={`${pair.a.id}-${pair.b.id}`}
                className="flex flex-col gap-1.5 rounded-lg border px-3 py-2 text-sm sm:flex-row sm:items-center sm:gap-3"
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="font-medium">{describe(pair.a)}</span>
                  <span className="font-medium">{describe(pair.b)}</span>
                  {pair.sameName && (
                    <span className="text-xs text-muted-foreground">
                      Même nom
                    </span>
                  )}
                </span>
                <span className="flex shrink-0 gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={dismissing === `${pair.a.id}-${pair.b.id}`}
                    onClick={() => void dismissPair(pair)}
                  >
                    Pas la même personne
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => openPair(pair)}>
                    Comparer
                    <ChevronRight className="size-4" />
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}
