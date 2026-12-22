import type { AnalysisPlan } from '@assay/shared';
import { fieldById } from './catalogue.ts';

/** Always kept, because they decide which documents are about the same company. */
export const IDENTITY_KEYS = ['company_name', 'registration_number'];

export function inScope(
  plan: Pick<AnalysisPlan, 'categories' | 'fields'>,
  field: string,
  fallback: { category: string; type: string } | null = null,
): boolean {
  if (plan.categories.length === 0 && plan.fields.length === 0) return true;
  const known = fieldById(field) ?? fallback;
  return (
    plan.fields.includes(field) ||
    plan.categories.some(
      // "Key dates" means every date, including a licence's expiry.
      (category) => category === known?.category || (category === 'date' && known?.type === 'date'),
    )
  );
}
