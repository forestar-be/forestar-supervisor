'use client';

import { useMemo } from 'react';
import { clientsApiFor } from '@/lib/api';
import { useAuth } from '@/lib/auth';

/** API clients de l'atelier, liée au jeton courant (stable tant que le jeton ne change pas). */
export function useClientsApi() {
  const { token } = useAuth();
  return useMemo(() => clientsApiFor(token), [token]);
}
