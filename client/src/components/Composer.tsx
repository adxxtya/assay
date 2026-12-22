import { LIMITS } from '@assay/shared';
import type { FormEvent, KeyboardEvent } from 'react';

const EXAMPLES = [
  'Compare the information across all documents',
  'Identify inconsistencies between the application form and supporting documents',
  'Extract key dates, obligations, financial values and missing information',
  'Highlight discrepancies in names, addresses, licence details or revenue figures',
];

export function Composer({
  instruction,
  stressTest,
  selectedCount,
  running,
  loading,
  showExamples,
  onInstruction,
  onStressTest,
  onRun,
  onStop,
}: {
  instruction: string;
  stressTest: boolean;
  selectedCount: number;
  running: boolean;
  /** Files are still being read, so the selection is about to change. */
  loading: boolean;
  showExamples: boolean;
  onInstruction: (text: string) => void;
  onStressTest: (on: boolean) => void;
  onRun: () => void;
  onStop: () => void;
}) {
  const tooMany = selectedCount > LIMITS.maxDocumentsPerAnalysis;
  const ready =
    instruction.trim().length >= 3 && selectedCount > 0 && !tooMany && !running && !loading;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ready) onRun();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) submit(event);
  };
  return (
    <form className="composer" onSubmit={submit}>
      <label htmlFor="instruction">What do you want to know?</label>
      <textarea
        id="instruction"
        rows={2}
        maxLength={LIMITS.maxInstructionLength}
        value={instruction}
        placeholder="Compare the revenue figures and the registered addresses"
        onChange={(event) => onInstruction(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <div className="composer-row">
        <label className="check">
          <input
            type="checkbox"
            checked={stressTest}
            onChange={(event) => onStressTest(event.target.checked)}
          />
          <span>
            Stress test <span className="quiet">Plants false claims to show them being caught</span>
          </span>
        </label>
        {running ? (
          <button type="button" className="button" onClick={onStop}>
            Stop
          </button>
        ) : (
          <button type="submit" className="button primary" disabled={!ready}>
            {loading
              ? 'Reading files…'
              : selectedCount === 0
                ? 'Select a document first'
                : tooMany
                  ? `${selectedCount} selected, the limit is ${LIMITS.maxDocumentsPerAnalysis}`
                  : `Analyse ${selectedCount} document${selectedCount === 1 ? '' : 's'}`}
          </button>
        )}
      </div>
      {showExamples && (
        <ul className="examples" aria-label="Example instructions">
          {EXAMPLES.map((example) => (
            <li key={example}>
              <button type="button" onClick={() => onInstruction(example)}>
                {example}
              </button>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
