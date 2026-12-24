import { ArrowLeft } from 'lucide-react';
import type { LegalDocument } from '../content/legal';
import { Brand } from './Brand';

interface LegalPageProps {
  doc: LegalDocument;
  onNavigate: (to: string) => void;
}

export function LegalPage({ doc, onNavigate }: LegalPageProps) {
  const other = doc.slug === 'terms' ? { to: '/privacy', label: 'Privacy Policy' } : { to: '/terms', label: 'Terms of Service' };

  return (
    <div className="legal-page">
      <header className="legal-top">
        <Brand onClick={() => onNavigate('/')} />
        <button type="button" className="sa-back-link" onClick={() => onNavigate('/')}>
          <ArrowLeft size={15} /> Back to home
        </button>
      </header>

      <main className="legal-main">
        <article className="legal-card">
          <p className="sa-eyebrow">Legal</p>
          <h1 className="legal-title">{doc.title}</h1>
          <p className="legal-updated">Last updated: {doc.updated}</p>
          <p className="legal-intro">{doc.intro}</p>

          {doc.sections.map((section) => (
            <section key={section.heading} className="legal-section">
              <h2>{section.heading}</h2>
              {section.body.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
              {section.list && (
                <ul>
                  {section.list.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}

          <nav className="legal-nav" aria-label="Legal documents">
            <button type="button" className="legal-link" onClick={() => onNavigate(other.to)}>
              {other.label}
            </button>
          </nav>
        </article>
      </main>
    </div>
  );
}
