/** The letter a document goes by everywhere it is cited. */
export function Tag({ letter, title }: { letter: string; title?: string | undefined }) {
  return (
    <span className="tag" title={title}>
      {letter}
    </span>
  );
}
