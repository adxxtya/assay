import type { AnalysisProvider, Reply } from './provider.ts';
import { claimsSchema, interpretationSchema } from './schemas.ts';

type RawClaim = ReturnType<typeof claimsSchema.parse>['claims'][number];

/** Each is a way a language model really does go wrong. */
const DISTORTIONS: ((claim: RawClaim) => RawClaim)[] = [
  // Right quote, wrong number.
  (claim) => ({ ...claim, value: changeDigit(claim.value) }),
  // Number and quote both made up, consistently.
  (claim) => ({
    ...claim,
    value: changeDigit(claim.value),
    quote: claim.quote.replace(claim.value, changeDigit(claim.value)),
  }),
  // Real words, cited to a line that does not exist.
  (claim) => ({ ...claim, segment: 99_999 }),
  // Right figure, wrong field.
  (claim) => ({
    ...claim,
    field: claim.field === 'net_profit' ? 'revenue' : 'net_profit',
    type: 'money',
  }),
];

const changeDigit = (text: string) =>
  text.replace(/\d(?=\D*$)/, (digit) => String((Number(digit) + 3) % 10));

/**
 * Wraps any provider and slips false claims in among its real ones. This is the
 * stress test: it shows the checks working instead of asking you to trust them.
 */
export function makeUnfaithful(provider: AnalysisProvider): AnalysisProvider {
  let turn = 0;
  const rewrite = (reply: Reply, change: (json: unknown) => unknown): Reply => {
    try {
      return { ...reply, text: JSON.stringify(change(JSON.parse(reply.text))) };
    } catch {
      // Not a usable reply. The pipeline has its own way of reporting that.
      return reply;
    }
  };
  return {
    ...provider,
    plan: (input, signal) => provider.plan(input, signal),
    async extract(input, signal) {
      const first = turn;
      turn += 2;
      return rewrite(await provider.extract(input, signal), (json) => {
        const { claims } = claimsSchema.parse(json);
        const targets = claims.filter((claim) => claim.label && /\d/.test(claim.value));
        const planted = [first, first + 1].flatMap((n, index) => {
          const target = targets[index % Math.max(targets.length, 1)];
          const distort = DISTORTIONS[n % DISTORTIONS.length];
          return target && distort ? [distort(target)] : [];
        });
        return { claims: [...claims, ...planted] };
      });
    },
    async interpret(input, signal) {
      return rewrite(await provider.interpret(input, signal), (json) => {
        const { summary, findings } = interpretationSchema.parse(json);
        const invented = {
          kind: 'observation' as const,
          severity: 'high' as const,
          title: 'The applicant has an undisclosed loan',
          explanation: 'Invented for the stress test, citing a fact that does not exist.',
          factIds: ['f-invented'],
        };
        return { summary, findings: [...findings, invented] };
      });
    },
  };
}
