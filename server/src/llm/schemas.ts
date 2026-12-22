import { z } from 'zod';

/**
 * The shapes a provider must reply with. Replies are untrusted text until they
 * have been parsed against these, whichever provider sent them.
 */
export const planSchema = z.object({
  views: z
    .array(z.enum(['discrepancies', 'comparison', 'missing', 'key_values', 'obligations']))
    .describe('Report sections that answer the instruction, most important first.'),
  categories: z
    .array(z.enum(['identity', 'licence', 'financial', 'date', 'obligation', 'contact', 'other']))
    .describe('Restrict the report to these. Empty means no restriction.'),
  fields: z.array(z.string()).describe('Catalogue field ids the instruction names. May be empty.'),
  reading: z.string().describe('One sentence saying how the instruction was understood.'),
  declined: z
    .object({ reason: z.string(), suggestions: z.array(z.string()) })
    .nullable()
    .describe('Set only when documents alone cannot answer, e.g. a forecast or a decision.'),
});

export const claimsSchema = z.object({
  claims: z.array(
    z.object({
      field: z.string().describe('A catalogue field id, "obligation", or "custom".'),
      label: z
        .string()
        .nullable()
        .describe('The words in the quote that name the field. Null if it is not named.'),
      type: z.enum(['name', 'address', 'identifier', 'money', 'number', 'percent', 'date', 'text']),
      value: z.string().describe('Copied exactly from the quote, with currency, sign and scale.'),
      period: z.string().nullable().describe('Financial period as written, e.g. "FY2025".'),
      entity: z
        .string()
        .nullable()
        .describe('Company the value belongs to, only if the document covers several.'),
      segment: z.number().int().describe('Number of the line on which the quote starts.'),
      quote: z.string().describe('Copied word for word from the document.'),
    }),
  ),
});

export const interpretationSchema = z.object({
  summary: z
    .array(z.object({ text: z.string(), factIds: z.array(z.string()) }))
    .describe('One to four sentences answering the instruction.'),
  findings: z.array(
    z.object({
      kind: z.enum(['discrepancy', 'observation', 'obligation']),
      severity: z.enum(['high', 'medium', 'low', 'info']),
      title: z.string(),
      explanation: z.string(),
      factIds: z.array(z.string()).describe('Every fact the finding relies on.'),
    }),
  ),
});

export type PlanReply = z.infer<typeof planSchema>;
export type ClaimsReply = z.infer<typeof claimsSchema>;
export type InterpretationReply = z.infer<typeof interpretationSchema>;
