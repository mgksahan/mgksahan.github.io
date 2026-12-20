import type { CSSProperties, ReactNode } from 'react';
import { glass } from './ui';

// The hub's Glass card (components/appkit.tsx), but the glow sits in its own clipped layer so the card itself does not
// clip popovers (e.g. the Exercise ⓘ note). className applies to the card itself (padding, flex layout); pass
// "overflow-hidden" where rows should clip to the corners. It is its own stacking context (isolate): a card that shows a
// popover over the cards below needs z-10. Always a <div>: the site's global CSS pads every <section>.
export function Card({ glow, className = '', style, children }: { glow?: string; className?: string; style?: CSSProperties; children: ReactNode }) {
  return (
    <div className={`relative isolate min-w-0 ${glass} ${className}`} style={style}>
      {glow && (
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-2xl">
          <div className="absolute -top-24 -right-20 h-56 w-56 rounded-full opacity-[0.16] blur-3xl" style={{ background: glow }} />
        </div>
      )}
      {children}
    </div>
  );
}
