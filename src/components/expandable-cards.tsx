'use client';

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { useOutsideClick } from '@/hooks/use-outside-click';

export interface ExpandableCardItem {
  id: string;
  /** Content on the collapsed card in the grid. */
  card: ReactNode;
  /** Content in the expanded panel. Use the close callback to collapse it from an action. */
  expanded: ReactNode | ((close: () => void) => ReactNode);
  /** Accessible name for the expanded panel. */
  label: string;
  cardClassName?: string;
}

interface ExpandableCardsProps {
  items: ExpandableCardItem[];
  gridClassName?: string;
  dialogMaxWidth?: string;
}

/**
 * Grid of cards that expand into a centered panel with a shared layout
 * animation. Escape, the backdrop, and the close button collapse the panel.
 */
export function ExpandableCards({ items, gridClassName = 'xpc-grid', dialogMaxWidth = 'max-w-[600px]' }: ExpandableCardsProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const uid = useId();
  const active = activeId ? items.find((item) => item.id === activeId) || null : null;

  const close = useCallback(() => setActiveId(null), []);
  useOutsideClick(panelRef, close);

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setActiveId(null);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [active]);

  useEffect(() => {
    if (activeId && !items.some((item) => item.id === activeId)) setActiveId(null);
  }, [activeId, items]);

  const onCardKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>, id: string) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setActiveId(id);
    }
  };

  return (
    <>
      <ul className={gridClassName}>
        {items.map((item) => (
          <motion.li key={item.id} layoutId={`xpc-${item.id}-${uid}`} className="min-w-0">
            <div
              role="button"
              tabIndex={0}
              className={`xpc-card ${item.cardClassName || ''}`}
              onClick={() => setActiveId(item.id)}
              onKeyDown={(event) => onCardKeyDown(event, item.id)}
              aria-haspopup="dialog"
              aria-expanded={activeId === item.id}
              aria-label={item.label}
            >
              {item.card}
            </div>
          </motion.li>
        ))}
      </ul>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
        {active && (
          <>
            <motion.div
              key="xpc-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[110] bg-black/70 backdrop-blur-sm"
              onClick={close}
              aria-hidden="true"
            />
            <div key="xpc-layer" className="pointer-events-none fixed inset-0 z-[120] grid place-items-center p-4">
              <motion.div
                layoutId={`xpc-${active.id}-${uid}`}
                ref={panelRef}
                role="dialog"
                aria-modal="true"
                aria-label={active.label}
                className={`dialog-surface pointer-events-auto relative flex max-h-[90vh] w-full ${dialogMaxWidth} flex-col overflow-hidden rounded-2xl border border-solid`}
              >
                <button
                  type="button"
                  onClick={close}
                  aria-label="Close details"
                  className="absolute right-4 top-4 z-10 inline-flex h-8 w-8 items-center justify-center rounded-sm border border-solid border-white/10 bg-white/[0.05] text-white/70 hover:bg-white/[0.1] hover:text-white"
                >
                  <X size={16} />
                </button>

                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.1 }}
                  className="xpc-dialog-body flex flex-col gap-4 overflow-y-auto p-5 sm:p-6"
                >
                  {typeof active.expanded === 'function' ? active.expanded(close) : active.expanded}
                </motion.div>
              </motion.div>
            </div>
          </>
        )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}
