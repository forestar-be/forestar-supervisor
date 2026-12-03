import type { Metadata } from 'next';
import ClientsToReviewView from '@/components/clients/clients-to-review-view';

export const metadata: Metadata = { title: 'Clients à vérifier' };

export default function Page() {
  return <ClientsToReviewView />;
}
