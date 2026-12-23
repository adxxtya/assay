import { LIMITS } from '@assay/shared';
import {
  ArrowsLeftRightIcon,
  ArrowUpIcon,
  CalendarCheckIcon,
  type Icon,
  IdentificationCardIcon,
  NotEqualsIcon,
} from '@phosphor-icons/react';
import type { FormEvent, KeyboardEvent } from 'react';
import type { Workbench } from '../lib/workbench.ts';
import { Stages } from './Stages.tsx';

const TEMPLATES: { name: string; icon: Icon; text: string }[] = [
  {
    name: 'Find what disagrees',
    icon: NotEqualsIcon,
    text: 'Identify inconsistencies between the application form and supporting documents.',
  },
  {
    name: 'Compare everything',
    icon: ArrowsLeftRightIcon,
    text: 'Compare the information across all documents.',
  },
  {
    name: 'Pull out dates and duties',
    icon: CalendarCheckIcon,
    text: 'Extract key dates, obligations, financial values, and missing information.',
  },
  {
    name: 'Check who they are',
    icon: IdentificationCardIcon,
    text: 'Highlight discrepancies in names, addresses, licence details, or revenue figures.',
  },
];

/** The question, asked at the foot of the desk as in a chat. */
export function Composer({ bench }: { bench: Workbench }) {
  const { instruction, selected, running, uploading, stressTest, events } = bench;
  const tooMany = selected.size > LIMITS.maxDocumentsPerAnalysis;
  const ready =
    instruction.trim().length >= 3 && selected.size > 0 && !tooMany && !running && !uploading;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ready) void bench.analyse(instruction, [...selected]);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    // Enter also picks a suggestion while typing Japanese or Chinese.
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) submit(event);
  };

  if (running) {
    return (
      <section className="composer" aria-label="Analysis in progress">
        <div className="composer-box">
          <div className="composer-row">
            <p className="composer-asked">{instruction}</p>
            <button type="button" className="button" onClick={bench.stop}>
              Stop
            </button>
          </div>
          <Stages events={events} />
        </div>
      </section>
    );
  }
  return (
    <form className="composer" onSubmit={submit}>
      <ul className="templates" aria-label="Common checks">
        {TEMPLATES.map(({ name, icon: Glyph, text }) => (
          <li key={name}>
            <button
              type="button"
              aria-pressed={instruction === text}
              onClick={() => bench.setInstruction(text)}
            >
              <Glyph size={16} aria-hidden="true" />
              {name}
            </button>
          </li>
        ))}
      </ul>
      <div className="composer-box">
        <label htmlFor="instruction">What do you want to know?</label>
        <textarea
          id="instruction"
          rows={1}
          maxLength={LIMITS.maxInstructionLength}
          value={instruction}
          placeholder="Compare the revenue figures and the registered addresses"
          onChange={(event) => bench.setInstruction(event.target.value)}
          onKeyDown={onKeyDown}
        />
        <div className="composer-row">
          <label className="check">
            <input
              type="checkbox"
              checked={stressTest}
              onChange={(event) => bench.setStressTest(event.target.checked)}
            />
            <span>
              Stress test
              <span className="quiet">plants false claims, to see each one caught</span>
            </span>
          </label>
          <button type="submit" className="button primary" disabled={!ready}>
            {uploading
              ? 'Reading files…'
              : selected.size === 0
                ? 'Select a document first'
                : tooMany
                  ? `${selected.size} selected, the limit is ${LIMITS.maxDocumentsPerAnalysis}`
                  : `Analyse ${selected.size} document${selected.size === 1 ? '' : 's'}`}
            <ArrowUpIcon size={18} weight="bold" aria-hidden="true" />
          </button>
        </div>
      </div>
    </form>
  );
}
