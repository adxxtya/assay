import { type AnchorHTMLAttributes, type MouseEvent, useSyncExternalStore } from 'react';

const subscribe = (changed: () => void) => {
  window.addEventListener('popstate', changed);
  return () => window.removeEventListener('popstate', changed);
};

export const usePath = (): string =>
  useSyncExternalStore(subscribe, () => window.location.pathname);

/** Goes to a page of this app. Moving between parts of one page keeps the scroll position. */
export function navigate(to: string, keepScroll = false): void {
  if (to !== window.location.pathname + window.location.hash)
    window.history.pushState(null, '', to);
  window.dispatchEvent(new PopStateEvent('popstate'));
  const { hash } = window.location;
  if (hash) document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView();
  else if (!keepScroll) window.scrollTo(0, 0);
}

type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { to: string; keepScroll?: boolean };

/** A real link, so it can be copied or opened in a new tab. */
export function Link({ to, keepScroll, onClick, ...rest }: LinkProps) {
  const follow = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    const plain = !(event.ctrlKey || event.metaKey || event.shiftKey || event.altKey);
    if (event.defaultPrevented || !plain || event.button !== 0) return;
    event.preventDefault();
    navigate(to, keepScroll);
  };
  return <a href={to} onClick={follow} {...rest} />;
}
