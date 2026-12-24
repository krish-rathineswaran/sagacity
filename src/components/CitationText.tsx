import { ArrowUpRight } from 'lucide-react';
import type { SynthesisSource } from '../types';

export function CitationText({
  text,
  sources,
  onCite,
  className = '',
}: {
  text: string;
  sources: SynthesisSource[];
  onCite: (paperId: string) => void;
  className?: string;
}) {
  const parts = String(text || '').split(/(\[S\d+\])/g);
  return (
    <span className={className}>
      {parts.map((part, index) => {
        const match = part.match(/^\[(S\d+)\]$/);
        if (!match) return <span key={index}>{part}</span>;
        const ref = match[1];
        const source = sources.find((s) => s.ref === ref);
        if (!source) return null;
        return (
          <button
            key={`${ref}-${index}`}
            type="button"
            className="cite-chip"
            onClick={() => onCite(source.paperId)}
            title={`Open source ${ref}: ${source.title}`}
            aria-label={`Open source ${ref}: ${source.title}`}
          >
            {ref}
            <ArrowUpRight size={10} aria-hidden="true" />
          </button>
        );
      })}
    </span>
  );
}

export function CiteRefs({
  refs,
  sources,
  onCite,
}: {
  refs: string[];
  sources: SynthesisSource[];
  onCite: (paperId: string) => void;
}) {
  const unique = [...new Set(refs || [])];
  if (!unique.length) return null;
  return (
    <span className="cite-refs" aria-label="Sources for this point">
      {unique.map((ref) => {
        const source = sources.find((s) => s.ref === ref);
        if (!source) return null;
        return (
          <button
            key={ref}
            type="button"
            className="cite-chip cite-chip-soft"
            onClick={() => onCite(source.paperId)}
            title={`Open source ${ref}: ${source.title}`}
            aria-label={`Open source ${ref}: ${source.title}`}
          >
            {ref}
            <ArrowUpRight size={10} aria-hidden="true" />
          </button>
        );
      })}
    </span>
  );
}
