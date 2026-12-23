import type { ReactNode } from 'react';

/** The heading takes focus when a page opens, so a screen reader starts there. */
export function PageHead({
  name,
  title = name,
  children,
}: {
  /** For the browser tab, and the heading unless that says something else. */
  name: string;
  title?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="page-head">
      <title>{`${name} | Assay`}</title>
      <h1 tabIndex={-1}>{title}</h1>
      {children}
    </header>
  );
}
