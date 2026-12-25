import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  CircleDot,
  Compass,
  FileCheck,
  FileText,
  GitCompareArrows,
  Link2,
  MoreHorizontal,
  Plus,
  Search,
  Sparkles,
  Star,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import type { User } from '../types';
import { Brand } from './Brand';
import MacbookScrollDemo from './macbook-scroll-demo';

interface LandingProps {
  user: User | null;
  onOpenAuth: (mode: 'signin' | 'signup') => void;
  onOpenWorkspace: () => void;
}

type StageKey = 'discover' | 'analyze' | 'synthesize' | 'review';

/** Staggered entrance values for the reference-style rise animation. */
function rise(delay = 0, y = 20): CSSProperties {
  return { '--lp-delay': `${delay}s`, '--lp-y': `${y}px` } as CSSProperties;
}

/* ------------------------------------------------------------------ */
/* Workspace preview content (from the demo RAG project)               */
/* ------------------------------------------------------------------ */

interface PreviewStage {
  key: StageKey;
  label: string;
  icon: LucideIcon;
  count: string;
  selected: number;
}

const PREVIEW_STAGES: PreviewStage[] = [
  { key: 'discover', label: 'Discover', icon: Compass, count: '3', selected: 2 },
  { key: 'analyze', label: 'Analyze', icon: FileText, count: '8', selected: 0 },
  { key: 'synthesize', label: 'Synthesize', icon: GitCompareArrows, count: '3', selected: 0 },
  { key: 'review', label: 'Review', icon: FileCheck, count: '6', selected: 0 },
];

interface PreviewSource {
  ref: string;
  authors: string;
  stamp: string;
  title: string;
  snippet: string;
  included: boolean;
}

const PREVIEW_SOURCES: PreviewSource[] = [
  {
    ref: 'S1',
    authors: 'Zhang & Zhang',
    stamp: '2025, S1',
    title: 'Hallucination Mitigation for Retrieval-Augmented Large Language Models: A Review',
    snippet: 'Reviews causes of hallucination across retrieval and generation, then maps mitigation, detection, and correction.',
    included: true,
  },
  {
    ref: 'S2',
    authors: 'Gao et al.',
    stamp: '2023, S2',
    title: 'Retrieval-Augmented Generation for Large Language Models: A Survey',
    snippet: 'Organizes RAG into naive, advanced, and modular paradigms, with retrieval, generation, and augmentation techniques.',
    included: true,
  },
  {
    ref: 'S5',
    authors: 'Niu et al.',
    stamp: '2024, S5',
    title: 'RAGTruth: A Hallucination Corpus for Developing Trustworthy Retrieval-Augmented Language Models',
    snippet: 'Nearly 18,000 annotated responses benchmark word-level hallucination and detection methods.',
    included: true,
  },
  {
    ref: 'S4',
    authors: 'Ayala & Bechard',
    stamp: '2024, S4',
    title: 'Reducing hallucination in structured outputs via Retrieval-Augmented Generation',
    snippet: 'Reports a significant reduction in hallucination for enterprise workflow outputs using RAG.',
    included: true,
  },
  {
    ref: 'S3',
    authors: 'Hamada',
    stamp: '2026, S3',
    title: 'Reducing Hallucination in Large Language Models with Retrieval-Augmented Generation: A Review',
    snippet: 'Reviews 17 studies and finds RAG reduces hallucination, but errors persist when evidence is weak.',
    included: true,
  },
  {
    ref: 'C1',
    authors: 'Neha et al.',
    stamp: '2025, candidate',
    title: 'Retrieval-Augmented Generation (RAG) in Healthcare: A Comprehensive Review',
    snippet: 'A systematic review of 30 studies on RAG in clinical domains, with retrieval noise and latency as open problems.',
    included: false,
  },
];

const LIST_SEARCH: Record<StageKey, string> = {
  discover: 'Search 4 academic indexes…',
  analyze: 'Search the library…',
  synthesize: 'Search cited claims and sources…',
  review: 'Search the draft and references…',
};

const STAGE_TITLES: Record<StageKey, string> = {
  discover: 'Discover',
  analyze: 'Analyze',
  synthesize: 'Synthesize',
  review: 'Review',
};

/** Reader content for each research stage. */
function StageReader({ stage }: { stage: StageKey }) {
  if (stage === 'discover') {
    return (
      <>
        <div className="lp-rhead">
          <h3>RAGTruth: A Hallucination Corpus for Developing Trustworthy Retrieval-Augmented Language Models</h3>
          <div className="lp-who">
            <div className="lp-av">RT</div>
            <div>
              <div className="t1">Niu et al., 2024</div>
              <div className="t2">ACL 2024, included [S5]</div>
            </div>
            <span className="lp-rpill">Discover</span>
          </div>
        </div>
        <div className="lp-rbody">
          <div className="lp-sum">
            <div className="h">
              <Sparkles size={13} /> Brief by Sagacity
            </div>
            RAGTruth provides nearly 18,000 manually annotated responses to measure word-level hallucination in RAG
            outputs.
          </div>
          <p>
            The corpus covers several domains and tasks within standard RAG frameworks. It benchmarks how often different
            LLMs hallucinate and tests existing detection methods. <i className="lp-cite">[S5]</i>
          </p>
          <p>
            A small fine-tuned model can reach competitive detection performance next to prompt-based methods that use
            larger models, and it can help reduce hallucination in responses. <i className="lp-cite">[S5]</i>
          </p>
          <div className="lp-att">
            <Link2 size={13} /> DOI 10.18653/v1/2024.acl-long.585
          </div>
        </div>
      </>
    );
  }

  if (stage === 'analyze') {
    return (
      <>
        <div className="lp-rhead">
          <h3>Hallucination Mitigation for Retrieval-Augmented Large Language Models: A Review</h3>
          <div className="lp-who">
            <div className="lp-av">HM</div>
            <div>
              <div className="t1">Zhang &amp; Zhang, 2025</div>
              <div className="t2">Mathematics, included [S1]</div>
            </div>
            <span className="lp-rpill">Analyze</span>
          </div>
        </div>
        <div className="lp-rbody">
          <div className="lp-sum">
            <div className="h">
              <Sparkles size={13} /> Brief by Sagacity
            </div>
            Reviews why RAG still hallucinates across retrieval and generation, then maps mitigation, detection, and
            correction methods.
          </div>
          <div className="lp-facts">
            <div className="lp-fact">
              <span>Type</span>
              <strong>Review</strong>
            </div>
            <div className="lp-fact">
              <span>Venue</span>
              <strong>Mathematics</strong>
            </div>
            <div className="lp-fact">
              <span>Scope</span>
              <strong>Retrieval + generation</strong>
            </div>
            <div className="lp-fact">
              <span>Focus</span>
              <strong>Mitigation and correction</strong>
            </div>
          </div>
          <p>
            It separates causes of hallucination by sub-task in the retrieval and generation phases and offers a targeted
            framework for mitigation techniques. It also reviews detection and correction methods and lists future
            research directions. <i className="lp-cite">[S1]</i>
          </p>
          <div className="lp-att">
            <Link2 size={13} /> DOI 10.3390/math13050856
          </div>
        </div>
      </>
    );
  }

  if (stage === 'synthesize') {
    return (
      <>
        <div className="lp-rhead">
          <h3>Evidence synthesis: RAG and hallucination reduction</h3>
          <div className="lp-who">
            <div className="lp-av">SA</div>
            <div>
              <div className="t1">Sagacity agent, 8 sources</div>
              <div className="t2">AI-grounded synthesis</div>
            </div>
            <span className="lp-rpill">Synthesize</span>
          </div>
        </div>
        <div className="lp-rbody">
          <div className="lp-sum">
            <div className="h">
              <Sparkles size={13} /> At a glance
            </div>
            RAG can reduce LLM hallucination by grounding answers in external evidence, but it does not eliminate it;
            failures depend on retrieval quality, generation, and verification.{' '}
            <i className="lp-cite">[S1][S3]</i>
          </div>
          <div className="lp-synth-stats">
            <div>
              <b>03</b>
              <span>Themes</span>
            </div>
            <div>
              <b>03</b>
              <span>Methods</span>
            </div>
            <div>
              <b>01</b>
              <span>Conflict</span>
            </div>
            <div>
              <b>03</b>
              <span>Gaps</span>
            </div>
          </div>
          <div className="lp-conflict-mini">
            <div className="h">
              <TriangleAlert size={13} /> Conflict: Structured-output hallucination
            </div>
            <p>
              RAG significantly reduced hallucination in an enterprise workflow <i className="lp-cite">[S4]</i>, while
              RAGTruth shows LLMs can still make unsupported claims under RAG <i className="lp-cite">[S5]</i>.
            </p>
          </div>
          <div className="lp-att">
            <Link2 size={13} /> Evidence map: 8 sources, 1 conflict
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="lp-rhead">
        <h3>Literature review draft</h3>
        <div className="lp-who">
          <div className="lp-av">DR</div>
          <div>
            <div className="t1">Draft, autosaved</div>
            <div className="t2">6 sections, 8 references</div>
          </div>
          <span className="lp-rpill">Review</span>
        </div>
      </div>
      <div className="lp-rbody">
        <div className="lp-sum">
          <div className="h">
            <Sparkles size={13} /> Draft by Sagacity
          </div>
          Built from the current synthesis: synthesis, key themes, methods, conflicts, gaps, and the evidence base.
        </div>
        <h4>RAG and hallucination reduction: an evidence review</h4>
        <span className="lp-review-h">Synthesis</span>
        <p>
          RAG can reduce LLM hallucination by grounding answers in external evidence, but it does not eliminate it;
          failures depend on retrieval quality, generation, and verification. <i className="lp-cite">[S1][S3]</i>
        </p>
        <span className="lp-review-h">Key themes</span>
        <p>
          Hallucinations can arise from retrieval and generation sub-tasks; RAG still fails when evidence is missing,
          irrelevant, incorrect, or poorly ordered. <i className="lp-cite">[S1][S3]</i>
        </p>
        <div className="lp-att">
          <Link2 size={13} /> Markdown draft, autosaved
        </div>
      </div>
    </>
  );
}

function AdaptivePreview({ onStart }: { onStart: () => void }) {
  const [index, setIndex] = useState(0);
  const [manual, setManual] = useState(false);
  const [paused, setPaused] = useState(false);
  const active = PREVIEW_STAGES[index];

  useEffect(() => {
    if (manual || paused) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setTimeout(() => setIndex((value) => (value + 1) % PREVIEW_STAGES.length), 4800);
    return () => window.clearTimeout(timer);
  }, [index, manual, paused]);

  const chooseStage = (next: number) => {
    setIndex(next);
    setManual(true);
  };

  return (
    <div className={`lp-preview${manual ? ' is-manual' : ''}`} role="group" aria-label="Live preview of the Sagacity workspace">
      <div
        className="lp-mock"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocusCapture={() => setPaused(true)}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false);
        }}
      >
        <div className="lp-titlebar">
          <span className="lp-dot" />
          <span className="lp-dot" />
          <span className="lp-dot" />
          <span className="lp-titlebar-lbl">Sagacity: RAG and hallucination reduction</span>
          <span className="lp-titlebar-note">
            <span className="lp-live-dot" /> Autosaved
          </span>
        </div>

        <div className="lp-mock-body">
          <aside className="lp-side" aria-label="Research stages">
            <button type="button" className="lp-side-start" onClick={onStart}>
              <Sparkles size={14} /> Start a project
            </button>
            <div className="lp-side-nav">
              {PREVIEW_STAGES.map((stage, stageIndex) => {
                const Icon = stage.icon;
                const isActive = stageIndex === index;
                return (
                  <button
                    key={stage.key}
                    type="button"
                    className={`lp-stage${isActive ? ' is-active' : ''}`}
                    aria-pressed={isActive}
                    onClick={() => chooseStage(stageIndex)}
                  >
                    <Icon size={14} />
                    {stage.label}
                    <span className="n">{stage.count}</span>
                  </button>
                );
              })}
            </div>
            <div className="lp-side-label">Library</div>
            <div className="lp-side-lib">
              <div className="lp-lab">
                <Check size={13} /> Included
                <span>8</span>
              </div>
              <div className="lp-lab">
                <Plus size={13} /> Candidates
                <span>5</span>
              </div>
              <div className="lp-lab">
                <TriangleAlert size={13} /> Conflicts
                <span>1</span>
              </div>
              <div className="lp-lab">
                <CircleDot size={13} /> Gaps
                <span>3</span>
              </div>
            </div>
          </aside>

          <section className="lp-list" aria-hidden="true">
            <div className="lp-list-search">
              <Search size={14} />
              {LIST_SEARCH[active.key]}
            </div>
            <div className="lp-list-items" key={active.key}>
              {PREVIEW_SOURCES.map((source, sourceIndex) => (
                <div
                  key={`${source.ref}-${source.title}`}
                  className={`lp-list-item${sourceIndex === active.selected ? ' is-active' : ''}${
                    source.included ? ' is-included' : ' is-candidate'
                  }`}
                  style={{ '--lp-i': sourceIndex } as CSSProperties}
                >
                  <div className="lp-li-row">
                    <span className="lp-li-name">
                      <i className="lp-li-dot" />
                      {source.authors}
                    </span>
                    <span className="lp-li-meta">{source.stamp}</span>
                  </div>
                  <div className="lp-li-title">{source.title}</div>
                  <div className="lp-li-snippet">{source.snippet}</div>
                </div>
              ))}
            </div>
          </section>

          <section className="lp-reader" aria-label={`${STAGE_TITLES[active.key]} stage preview`}>
            <div className="lp-tool" aria-hidden="true">
              <span className="lp-tb">
                <BookOpen size={15} />
              </span>
              <span className="lp-tb">
                <Star size={15} />
              </span>
              <span className="lp-tb">
                <Link2 size={15} />
              </span>
              <span className="lp-tool-note">
                <span className="lp-live-dot" /> Live preview
              </span>
              <span className="lp-tb">
                <MoreHorizontal size={15} />
              </span>
            </div>
            <div className="lp-reader-swap" key={active.key}>
              <StageReader stage={active.key} />
            </div>
          </section>
        </div>
      </div>

      <div className="lp-mock-caption">
        <span className="lp-caption-text">
          <span className="lp-live-dot" /> Layout changes for the <strong>{active.label}</strong> stage
        </span>
        <span className="lp-progress" aria-hidden="true">
          <span
            key={`${index}-${manual ? 'm' : 'a'}`}
            style={{ animationPlayState: paused ? 'paused' : 'running' }}
          />
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Landing copy data                                                   */
/* ------------------------------------------------------------------ */

const INDEX_ITEMS = [
  'OpenAlex',
  'Semantic Scholar',
  'Crossref',
  'arXiv',
  'DOI records',
  'Open access',
  'Abstracts',
  'Citation checks',
  'Source links',
  'No fake papers',
];

const PRINCIPLES = [
  {
    num: '01',
    label: 'Citation check',
    title: 'Every claim carries a real source.',
    body: 'If the AI cites a paper outside the included library, Sagacity removes that reference before you see the report.',
  },
  {
    num: '02',
    label: 'Conflict mapping',
    title: 'Disagreement stays visible.',
    body: 'A conflict needs at least two real sources. When abstracts point in different directions, both sides sit side by side.',
  },
  {
    num: '03',
    label: 'Adaptive strategy',
    title: 'The plan changes when you give feedback.',
    body: 'Your feedback rewrites queries, filters, and focus. A new discovery pass then rebuilds the evidence map.',
  },
];

const PLAN_STEPS: {
  tier: string;
  name: string;
  desc: string;
  points: string[];
  cta: string;
}[] = [
  {
    tier: 'Step 01',
    name: 'Discover.',
    desc: 'Write a research question. Sagacity searches OpenAlex, Semantic Scholar, Crossref, and arXiv, applies your year and access filters, and builds a library of real papers.',
    points: [
      'Queries built from your question',
      'Year range and open-access filter',
      'Records from four academic indexes',
      'Up to 10 included sources, plus candidates',
    ],
    cta: 'Start a project',
  },
  {
    tier: 'Step 02',
    name: 'Synthesize.',
    desc: 'Read a brief for each paper, then compare the whole library. Themes, methods, conflicts, and gaps become one cited evidence map.',
    points: [
      'A brief for every included paper',
      'Themes, methods, conflicts, and gaps with sources',
      'Citations checked against the library',
    ],
    cta: 'Start a project',
  },
  {
    tier: 'Step 03',
    name: 'Steer.',
    desc: 'Tell the agent what to change. It revises the queries, adds or removes sources, and rebuilds the synthesis.',
    points: [
      'Feedback rewrites the search plan',
      'New queries appear in the agent panel',
      'A new search and synthesis rebuild run',
    ],
    cta: 'Create account',
  },
];

export function Landing({ user, onOpenAuth, onOpenWorkspace }: LandingProps) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const elements = Array.from(root.querySelectorAll<HTMLElement>('.lp-rise'));
    if (!('IntersectionObserver' in window)) {
      elements.forEach((el) => el.classList.add('in'));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -36px 0px' },
    );
    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const start = (mode: 'signin' | 'signup') => {
    if (user) onOpenWorkspace();
    else onOpenAuth(mode);
  };

  return (
    <div className="lp-root" ref={rootRef}>
      <div className="lp-bg" aria-hidden="true" />
      <div className="lp-guide lp-guide-l" aria-hidden="true" />
      <div className="lp-guide lp-guide-r" aria-hidden="true" />

      <div className="lp-content">
        <header className="lp-nav lp-rise" style={rise(0, -10)}>
          <div className="lp-wrap" style={{ position: 'relative' }}>
            <Brand />
            <nav
              className="lp-nav-links"
              aria-label="Primary"
              style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)' }}
            >
              <a href="#platform">Platform</a>
              <a href="#method">Method</a>
              <a href="#principles">Principles</a>
            </nav>
            <div className="lp-nav-actions">
              {user ? (
                <button type="button" className="lp-pill" onClick={onOpenWorkspace}>
                  Open workspace <ArrowRight size={15} className="lp-chev" />
                </button>
              ) : (
                <>
                  <button type="button" className="lp-nav-signin" onClick={() => onOpenAuth('signin')}>
                    Sign in
                  </button>
                  <button type="button" className="lp-pill" onClick={() => onOpenAuth('signup')}>
                    Create account <ArrowRight size={15} className="lp-chev" />
                  </button>
                </>
              )}
            </div>
          </div>
        </header>

        <main>
          <section className="lp-wrap lp-hero">
            <h1 className="lp-rise" style={rise(0.08, 28)}>
              <span>Your question.</span>
              <span className="lp-shiny">With real sources.</span>
            </h1>
            <p className="lp-rise" style={rise(0.2)}>
              Find real papers, compare what they report, and draft a review with checked citations. Steer the plan with
              feedback.
            </p>
            <div className="lp-hero-cta lp-rise" style={rise(0.32)}>
              <button type="button" className="lp-pill" onClick={() => start('signup')}>
                {user ? 'Open your workspace' : 'Create a free account'} <ArrowRight size={16} className="lp-chev" />
              </button>
              <small>Free account. Built-in free AI. No card needed.</small>
            </div>
          </section>

          <div className="lp-menubar lp-rise" style={rise(0.4, 0)}>
            <div className="lp-wrap">
              <div className="lp-mb-left">
                <Sparkles size={13} />
                <b>Sagacity</b>
                <span className="lp-mb-it">Discover</span>
                <span className="lp-mb-it">Analyze</span>
                <span className="lp-mb-it lp-mb-wide">Synthesize</span>
                <span className="lp-mb-it lp-mb-wide">Review</span>
              </div>
              <div className="lp-mb-right">
                <Search size={13} />
                <span className="hidden sm:inline">OpenAlex + Semantic Scholar + Crossref + arXiv</span>
                <span className="sm:hidden">4 academic indexes</span>
                <span className="lp-live-dot" />
              </div>
            </div>
          </div>

          <section id="platform" className="lp-wrap lp-mock-sec" aria-label="Workspace preview">
            <AdaptivePreview onStart={() => start('signup')} />
          </section>

          <section id="method" className="lp-wrap lp-triage">
            <div className="lp-tgrid">
              <div className="lp-rise">
                <div className="lp-eyebrow">
                  <i />
                  Method
                  <em>Stages</em>
                </div>
                <h2>
                  See where the papers
                  <br />
                  agree and disagree.
                </h2>
                <p className="lp-tp">
                  Sagacity reads each included abstract, groups shared findings, and marks the caveats. You get themes,
                  methods, conflicts, and gaps, and each point is tied to a real source.
                </p>
                <div className="lp-chips">
                  <span>Themes</span>
                  <span>Methods</span>
                  <span>Conflicts</span>
                  <span>Gaps</span>
                </div>
              </div>

              <div className="lp-glass lp-tcard lp-rise" style={rise(0.12)}>
                <div className="lp-tcard-ey">Example project, 8 included sources</div>
                <div className="lp-tsub lp-glass">
                  <div className="lp-tsub-h">
                    <i style={{ background: '#bdd08d' }} />
                    Themes
                    <span>03</span>
                  </div>
                  <ul>
                    <li>RAG as hallucination mitigation</li>
                    <li>Hallucination causes and residual errors</li>
                  </ul>
                </div>
                <div className="lp-tsub lp-glass">
                  <div className="lp-tsub-h">
                    <i style={{ background: '#e5e5e5' }} />
                    Methods
                    <span>03</span>
                  </div>
                  <ul>
                    <li>Naive, advanced, and modular RAG</li>
                    <li>Iterative retrieval-generation synergy</li>
                  </ul>
                </div>
                <div className="lp-tsub lp-glass">
                  <div className="lp-tsub-h">
                    <i style={{ background: '#b9a2ea' }} />
                    Conflict
                    <span>01</span>
                  </div>
                  <ul>
                    <li>Structured-output hallucination</li>
                    <li>RAG reduced errors in one workflow [S4], yet unsupported claims can persist [S5]</li>
                  </ul>
                </div>
                <div className="lp-tsub lp-glass">
                  <div className="lp-tsub-h">
                    <i style={{ background: '#8f8f8f' }} />
                    Gaps
                    <span>03</span>
                  </div>
                  <ul>
                    <li>Limited direct comparison of RAG variants</li>
                    <li>Need for domain-specific evidence</li>
                  </ul>
                </div>
              </div>
            </div>
          </section>

          <section id="showcase" className="relative overflow-hidden" aria-label="Sagacity workspace showcase">
            <MacbookScrollDemo />
          </section>

          <section className="lp-wrap lp-indexes" aria-label="Scholarly records and checks">
            <div className="lp-kicker lp-rise">Sources come from open scholarly indexes</div>
            <div className="lp-lgrid">
              {INDEX_ITEMS.map((item, itemIndex) => (
                <span key={item} className="lp-rise" style={rise(itemIndex * 0.05)}>
                  {item}
                </span>
              ))}
            </div>
          </section>

          <section id="principles" className="lp-band">
            <div className="lp-wrap lp-grid3">
              {PRINCIPLES.map((principle, principleIndex) => (
                <figure key={principle.num} className="lp-glass lp-note lp-rise" style={rise(principleIndex * 0.08)}>
                  <span className="lp-note-num">Principle {principle.num}</span>
                  <p className="lp-note-q">{principle.title}</p>
                  <figcaption>
                    <div className="lp-a">{principle.label}</div>
                    <div className="lp-b">{principle.body}</div>
                    <div className="lp-c">Sagacity, {principle.num}</div>
                  </figcaption>
                </figure>
              ))}
            </div>
          </section>

          <section id="workflow" className="lp-plans">
            <div className="lp-watermark lp-rise">
              <div className="lp-watermark-main">
                <span className="lp-wm-1">Your question.</span>
                <span className="lp-wm-2">With real sources.</span>
              </div>
            </div>

            <div className="lp-plan-grid">
              {PLAN_STEPS.map((plan, planIndex) => {
                const buttonLabel = user ? 'Open workspace' : plan.cta;
                return (
                  <article
                    key={plan.name}
                    className={`lp-plan lp-rise${planIndex === PLAN_STEPS.length - 1 ? ' lp-plan-pro' : ''}`}
                    style={rise(planIndex * 0.08)}
                  >
                    <div className="lp-plan-tier">{plan.tier}</div>
                    <div className="lp-plan-name">{plan.name}</div>
                    <p className="lp-plan-desc">{plan.desc}</p>
                    <ul className="lp-plan-list">
                      {plan.points.map((point) => (
                        <li key={point}>
                          <span className="lp-check">
                            <Check size={13} strokeWidth={3} />
                          </span>
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      className="lp-pill lp-plan-btn"
                      onClick={() => start('signup')}
                    >
                      {buttonLabel}
                    </button>
                  </article>
                );
              })}
            </div>
          </section>

          <section className="lp-wrap lp-final">
            <div className="lp-glass lp-fbox lp-rise">
              <div className="lp-glow" aria-hidden="true" />
              <h2>
                <span>Ask a question.</span>
                <span>See the evidence.</span>
              </h2>
              <p>
                Start with a free account. Sagacity finds real papers, shows every source, and revises the plan when you
                give feedback.
              </p>
              <div className="lp-fbtns">
                <button type="button" className="lp-pill" onClick={() => start('signup')}>
                  {user ? 'Open your workspace' : 'Create a free account'} <ArrowRight size={16} className="lp-chev" />
                </button>
                <a href="#platform" className="lp-ghost">
                  See the workspace <ChevronRight size={16} />
                </a>
              </div>
            </div>
          </section>
        </main>

        <footer className="lp-footer">
          <span>© 2026 Sagacity</span>
          <a href="/terms">Terms of Service</a>
          <a href="/privacy">Privacy Policy</a>
        </footer>
      </div>
    </div>
  );
}
