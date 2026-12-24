import React from 'react';
import { MacbookScroll } from '@/components/ui/macbook-scroll';

export default function MacbookScrollDemo() {
  return (
    <div className="dark relative w-full overflow-hidden">
      <MacbookScroll
        title={
          <span>
            The whole review,
            <br />
            in one workspace.
          </span>
        }
        badge={<span className="text-[11px] font-medium tracking-[0.14em] text-neutral-300">SAGACITY</span>}
        src="/macbook-screen.png"
        showGradient={false}
      />
    </div>
  );
}
