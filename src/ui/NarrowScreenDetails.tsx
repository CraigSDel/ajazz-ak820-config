import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";

/** The width at which the styles switch to the phone layout. */
const NARROW_SCREEN = "(max-width: 620px)";

type NarrowScreenDetailsProps = {
  className: string;
  summary: ComponentChildren;
  children: ComponentChildren;
};

/** A section that starts closed on narrow screens, to keep the page short, and open elsewhere. */
export function NarrowScreenDetails({ className, summary, children }: NarrowScreenDetailsProps) {
  // Read once: resizing must not close a section that someone is using.
  const [startsOpen] = useState(() => !window.matchMedia?.(NARROW_SCREEN).matches);

  return (
    <details className={className} open={startsOpen}>
      <summary>{summary}</summary>
      {children}
    </details>
  );
}
