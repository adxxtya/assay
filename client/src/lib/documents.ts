import type { DocumentDetail } from '@assay/shared';
import { useEffect, useState } from 'react';
import { api } from './api.ts';

/** Text already fetched. It never changes, so once per document is enough. */
const fetched = new Map<string, Promise<DocumentDetail>>();

function load(id: string): Promise<DocumentDetail> {
  const known = fetched.get(id);
  if (known) return known;
  const loading = api.document(id);
  fetched.set(id, loading);
  loading.catch(() => fetched.delete(id));
  return loading;
}

export const forget = (id: string): boolean => fetched.delete(id);

export function useDocument(id: string): { document: DocumentDetail | null; error: string | null } {
  const [document, setDocument] = useState<DocumentDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    setError(null);
    load(id).then(
      (detail) => current && setDocument(detail),
      (reason: Error) => current && setError(reason.message),
    );
    return () => {
      current = false;
    };
  }, [id]);
  return { document: document?.id === id ? document : null, error };
}
