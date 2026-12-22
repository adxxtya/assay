import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { SampleSet, UploadResponse } from '@assay/shared';
import { Router } from 'express';
import type { DocumentStore } from '../db/documents.ts';
import { AppError } from '../errors.ts';
import { intake } from '../intake/intake.ts';

export const SAMPLE_SETS: Omit<SampleSet, 'files'>[] = [
  {
    id: 'onboarding',
    title: 'One applicant, four documents',
    description:
      'An application form, a scanned licence, accounts and a bank letter that do not all agree.',
    instruction: 'Identify inconsistencies between the application form and supporting documents.',
  },
  {
    id: 'companies',
    title: 'Three companies',
    description: 'Annual results in three formats, for a side by side view.',
    instruction: 'Compare the financial position of the companies represented in the documents.',
  },
  {
    id: 'facility',
    title: 'A loan and its amendment',
    description: 'A long agreement and a letter that changes some of its terms.',
    instruction: 'Extract key dates, obligations, financial values, and missing information.',
  },
  {
    id: 'awkward',
    title: 'Files that should fail',
    description: 'Empty, damaged, mislabelled and hostile files, to see each one handled.',
    instruction:
      'Highlight discrepancies in names, addresses, licence details, or revenue figures.',
  },
];

/** Sample sets go through the same intake as an upload, with no shortcut. */
export function sampleRoutes(
  documents: DocumentStore,
  samplesDir: string,
  timeoutMs: number,
): Router {
  const router = Router();

  router.get('/', async (_request, response) => {
    const sets: SampleSet[] = await Promise.all(
      SAMPLE_SETS.map(async (set) => ({
        ...set,
        files: (await readdir(path.join(samplesDir, set.id))).sort(),
      })),
    );
    response.json(sets);
  });

  router.post('/:id', async (request, response) => {
    // Looked up in a fixed list, so the path never contains what was sent.
    const set = SAMPLE_SETS.find((candidate) => candidate.id === request.params.id);
    if (!set) throw new AppError(404, 'sample_not_found', 'There is no sample set with that name.');
    const directory = path.join(samplesDir, set.id);
    const names = (await readdir(directory)).sort();
    const files = await Promise.all(
      names.map(async (name) => ({ name, bytes: await readFile(path.join(directory, name)) })),
    );
    const result: UploadResponse = await intake(files, documents, timeoutMs);
    response.status(201).json(result);
  });

  return router;
}
