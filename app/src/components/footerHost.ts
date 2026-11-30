import { useEffect, type ReactNode } from "react";

/**
 * A screen with a pinned action bar (kit StickyActions) passes `onFooter` down; the component hands its bar up through it
 * and the screen draws it as <Screen footer>. Without a host the component draws the bar itself. `deps` says when the bar's content changes.
 */
export type FooterHost = (node: ReactNode | null) => void;

export function useFooter(host: FooterHost | undefined, node: ReactNode | null, deps: readonly unknown[]): boolean {
  useEffect(() => {
    if (!host) return;
    host(node);
    return () => host(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host, ...deps]);
  return !!host;
}
