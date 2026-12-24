import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Copy,
  Download,
  ListTree,
  LoaderCircle,
  PenLine,
  Save,
  WandSparkles,
} from 'lucide-react';
import type { CitationStyle, OutlineData, Project, Synthesis } from '../types';
import {
  buildDraftFromSynthesis,
  copyToClipboard,
  countWords,
  downloadText,
  fileSafeName,
  sourceReferenceLine,
  truncate,
  withReferences,
} from '../lib/utils';
import { CITATION_STYLES, CITATION_STYLE_NOTE } from '../lib/citations';
import { projectApi } from '../lib/api';
import { useToast } from '../components/Toast';
import { CollapseButton } from './PanelChrome';

interface ReviewPanelProps {
  project: Project;
  synthesis: Synthesis | null;
  draft: string;
  onDraftChange: (draft: string) => void;
  draftStatus: 'saved' | 'saving' | 'error';
  citationStyle: CitationStyle;
  onCitationStyleChange: (style: CitationStyle) => void;
  onOutlineSaved: (project: Project) => void;
  busy: boolean;
  onGoSynthesize: () => void;
  onOpenPaper: (paperId: string) => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

function variantToMarkdown(project: Project, outline: OutlineData, variantKey: string): string {
  const variant = outline.variants.find((v) => v.key === variantKey) || outline.variants[0];
  const lines: string[] = [`# ${project.title}: literature review outline`, ''];
  lines.push(`> Research question: ${project.question}`, '');
  lines.push(`> Organizing lens: ${variant?.label || variantKey}`, '');
  if (outline.caution) lines.push(`> Note: ${outline.caution}`, '');
  lines.push('## Outline', '');
  (variant?.sections || []).forEach((section, index) => {
    lines.push(`### ${index + 1}. ${section.heading}`);
    if (section.refs.length) lines.push(`Sources: ${section.refs.map((ref) => `[${ref}]`).join(' ')}`);
    for (const paragraph of section.paragraphs) lines.push(`- ${paragraph}`);
    if (section.note) lines.push(`- Note: ${section.note}`);
    lines.push('');
  });
  if (outline.gaps.length) {
    lines.push('## Potential research gaps (leads, not established facts)', '');
    outline.gaps.forEach((gap, index) => {
      lines.push(`${index + 1}. ${gap.text}${gap.refs.length ? ` (${gap.refs.map((ref) => `[${ref}]`).join(' ')})` : ''}`);
      lines.push(`   - Caution: ${gap.caution || 'This is a potential gap from the included sources, not an established fact.'}`);
    });
    lines.push('');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}

export function ReviewPanel({
  project,
  synthesis,
  draft,
  onDraftChange,
  draftStatus,
  citationStyle,
  onCitationStyleChange,
  onOutlineSaved,
  busy,
  onGoSynthesize,
  onOpenPaper,
  collapsed = false,
  onToggleCollapse,
}: ReviewPanelProps) {
  const { notify } = useToast();
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState(false);
  const [view, setView] = useState<'draft' | 'outline'>('draft');
  const [outlineVariant, setOutlineVariant] = useState<string>('themes');
  const [outlineText, setOutlineText] = useState('');
  const [outlineDirty, setOutlineDirty] = useState(false);
  const [outlineSaving, setOutlineSaving] = useState(false);
  const [outlineLoaded, setOutlineLoaded] = useState(false);
  const [outlineCopied, setOutlineCopied] = useState(false);

  const outlineData = synthesis?.payload.outline;
  const sources = synthesis?.payload.sources || [];
  const words = countWords(draft);
  const hasDraft = draft.trim().length > 0;

  const generatedOutline = useMemo(() => {
    if (!outlineData) return '';
    return variantToMarkdown(project, outlineData, outlineVariant);
  }, [project, outlineData, outlineVariant]);

  // Load the saved outline (or the generated variant) when the panel opens.
  useEffect(() => {
    if (!outlineData || outlineLoaded) return;
    const savedText = project.outline?.text;
    const savedVariant = project.outline?.variant;
    if (savedText) {
      setOutlineText(savedText);
      if (savedVariant && outlineData.variants.some((v) => v.key === savedVariant)) setOutlineVariant(savedVariant);
    } else {
      setOutlineText(variantToMarkdown(project, outlineData, outlineData.variants[0]?.key || 'themes'));
    }
    setOutlineLoaded(true);
  }, [outlineData, outlineLoaded, project]);

  // Reset the local builder when the project changes.
  useEffect(() => {
    setOutlineLoaded(false);
    setOutlineDirty(false);
    setOutlineText('');
  }, [project.id]);

  const generate = () => {
    if (!synthesis) return;
    const generated = buildDraftFromSynthesis(project, synthesis, citationStyle);
    if (draft.trim() && draft.trim() !== generated.trim()) {
      const ok = window.confirm('Replace the current draft with a fresh copy generated from the latest synthesis?');
      if (!ok) return;
    }
    onDraftChange(generated);
    notify('Draft generated from the synthesis. Edit it in your own voice.', 'success');
    window.setTimeout(() => {
      editorRef.current?.focus();
      editorRef.current?.setSelectionRange(0, 0);
      editorRef.current?.scrollTo({ top: 0 });
    }, 60);
  };

  const copyDraft = async () => {
    const text = withReferences(draft, sources, citationStyle);
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
      notify('Draft copied as Markdown, with references.', 'success');
    } else {
      notify('Could not copy the draft. Select the text and copy it manually.', 'error');
    }
  };

  const downloadDraft = () => {
    downloadText(fileSafeName(project.title), withReferences(draft, sources, citationStyle));
    notify('Markdown file downloaded.', 'success');
  };

  const insertCitation = (ref: string) => {
    if (!ref) return;
    const editor = editorRef.current;
    const start = editor?.selectionStart ?? draft.length;
    const end = editor?.selectionEnd ?? draft.length;
    const before = draft.slice(0, start);
    const after = draft.slice(end);
    const spacer = before.length > 0 && !/\s$/.test(before) ? ' ' : '';
    const marker = `${spacer}[${ref}]`;
    const next = before + marker + after;
    onDraftChange(next);
    window.requestAnimationFrame(() => {
      if (!editor) return;
      editor.focus();
      const cursor = (before + marker).length;
      editor.setSelectionRange(cursor, cursor);
    });
  };

  const pickVariant = (key: string) => {
    setOutlineVariant(key);
    if (!outlineData) return;
    if (outlineDirty && outlineText.trim() && !window.confirm('Replace your edited outline with the generated version for this lens?')) {
      return;
    }
    setOutlineText(variantToMarkdown(project, outlineData, key));
    setOutlineDirty(false);
  };

  const saveOutline = async () => {
    setOutlineSaving(true);
    try {
      const result = await projectApi.saveOutline(project.id, outlineText, outlineVariant);
      onOutlineSaved(result.project);
      setOutlineDirty(false);
      notify('Outline saved to this project.', 'success');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not save the outline.', 'error');
    } finally {
      setOutlineSaving(false);
    }
  };

  const copyOutline = async () => {
    const suffix = sources.length ? `\n## References\n\n${withReferences('', sources, citationStyle).replace(/^\n+/, '')}` : '';
    const ok = await copyToClipboard(`${outlineText.trimEnd()}\n${suffix}`);
    if (ok) {
      setOutlineCopied(true);
      window.setTimeout(() => setOutlineCopied(false), 2000);
      notify('Outline copied as Markdown, with references.', 'success');
    } else {
      notify('Could not copy the outline. Select the text and copy it manually.', 'error');
    }
  };

  const downloadOutline = () => {
    const suffix = sources.length ? `\n\n## References\n\n${withReferences('', sources, citationStyle).replace(/^\n+/, '')}` : '';
    downloadText(`${fileSafeName(project.title)}-outline`, `${outlineText.trimEnd()}\n${suffix}`);
    notify('Outline downloaded as Markdown.', 'success');
  };

  if (!synthesis) {
    return (
      <>
        <header className="panel-head review-head">
          <div>
            <h2>Draft &amp; references</h2>
          </div>
          {onToggleCollapse && <CollapseButton collapsed={collapsed} onToggle={onToggleCollapse} label="draft and references" />}
        </header>
        <div className="panel-scroll review-scroll">
          <div className="synth-empty">
            <div className="synth-empty-orb" aria-hidden="true">
              <PenLine size={26} />
            </div>
            <h3>Build the synthesis first</h3>
            <p>Build a synthesis first. Then Sagacity can assemble cited paragraphs and a reference list.</p>
            <button type="button" className="btn btn-primary btn-lg" onClick={onGoSynthesize}>
              <WandSparkles size={17} /> Go to synthesis
            </button>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <header className="panel-head review-head">
        <div>
          <h2>Draft, outline &amp; references</h2>
        </div>
        <div className="synthesis-head-actions">
          <div className="review-mode-switch" role="tablist" aria-label="Review builder view">
            <button type="button" role="tab" aria-selected={view === 'draft'} className={view === 'draft' ? 'active' : ''} onClick={() => setView('draft')}>
              <PenLine size={13} /> Draft
            </button>
            <button type="button" role="tab" aria-selected={view === 'outline'} className={view === 'outline' ? 'active' : ''} onClick={() => setView('outline')}>
              <ListTree size={13} /> Outline builder
            </button>
          </div>
          {view === 'draft' && hasDraft && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={generate} disabled={busy}>
              <WandSparkles size={14} /> Regenerate draft
            </button>
          )}
          {onToggleCollapse && <CollapseButton collapsed={collapsed} onToggle={onToggleCollapse} label="draft and references" />}
        </div>
      </header>

      {view === 'outline' ? (
        <div className="panel-scroll review-scroll outline-builder">
          {!outlineData ? (
            <div className="synth-empty">
              <div className="synth-empty-orb" aria-hidden="true">
                <ListTree size={26} />
              </div>
              <h3>Rebuild the synthesis to generate outlines</h3>
              <p>The outline builder needs a current synthesis. Rebuild it, then return here.</p>
              <button type="button" className="btn btn-primary" onClick={onGoSynthesize}>
                <WandSparkles size={16} /> Go to synthesis
              </button>
            </div>
          ) : (
            <>
              <div className="outline-controls">
                <div className="outline-variants" role="group" aria-label="Outline lens">
                  {outlineData.variants.map((variant) => (
                    <button
                      key={variant.key}
                      type="button"
                      className={`variant-pill ${outlineVariant === variant.key ? 'active' : ''}`}
                      onClick={() => pickVariant(variant.key)}
                      aria-pressed={outlineVariant === variant.key}
                    >
                      {variant.label}
                    </button>
                  ))}
                </div>
                <div className="review-tools">
                  <label className="cite-insert">
                    <span className="sr-only">Citation style</span>
                    <select value={citationStyle} onChange={(event) => onCitationStyleChange(event.target.value as CitationStyle)} aria-label="Citation style">
                      {CITATION_STYLES.map((style) => (
                        <option key={style.key} value={style.key}>
                          {style.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={copyOutline}>
                    <Copy size={14} /> {outlineCopied ? 'Copied' : 'Copy'}
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={downloadOutline}>
                    <Download size={14} /> Download .md
                  </button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={saveOutline} disabled={outlineSaving || !outlineDirty}>
                    {outlineSaving ? <LoaderCircle size={14} className="spin" /> : <Save size={14} />} {outlineDirty ? 'Save outline' : 'Outline saved'}
                  </button>
                </div>
              </div>

              <p className="gaps-caution">
                <AlertTriangle size={13} aria-hidden="true" /> {outlineData.caution}
              </p>

              <div className="editor-wrap outline-editor-wrap">
                <textarea
                  className="draft-editor outline-editor"
                  value={outlineText}
                  onChange={(event) => {
                    setOutlineText(event.target.value);
                    setOutlineDirty(true);
                  }}
                  spellCheck
                  aria-label="Editable literature review outline"
                  placeholder="Edit the outline here…"
                />
              </div>

              {outlineData.gaps.length > 0 && (
                <div className="outline-gaps">
                  <h4>
                    Potential research gaps <span>(leads, not established facts)</span>
                  </h4>
                  <ul>
                    {outlineData.gaps.map((gap, index) => (
                      <li key={index}>
                        <strong>{gap.text}</strong>
                        {gap.refs.length > 0 && <span className="gap-refs"> {gap.refs.map((ref) => `[${ref}]`).join(' ')}</span>}
                        <p>{gap.caution || 'This is a potential gap from the included sources, not an established fact.'}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <p className="refs-note">
                [S#] markers stay tied to the references below. {CITATION_STYLE_NOTE} The outline saves in this project with your other work.
              </p>

              <aside className="outline-refs" aria-label="Outline references">
                <div className="refs-head">
                  <span>References ({citationStyle === 'apa' ? 'APA 7' : citationStyle === 'mla' ? 'MLA 9' : citationStyle === 'chicago' ? 'Chicago' : 'IEEE'})</span>
                  <span className="tiny-count">{sources.length}</span>
                </div>
                <ol className="ref-list ref-list-inline">
                  {sources.map((source, index) => (
                    <li key={source.ref}>
                      <div className="ref-top">
                        <button
                          type="button"
                          className="cite-chip cite-chip-soft"
                          onClick={() => onOpenPaper(source.paperId)}
                          title={`Open source ${source.ref}: ${source.title}`}
                        >
                          {source.ref}
                          <ArrowUpRight size={10} />
                        </button>
                        <span className="ref-year">{source.year || 'n.d.'}</span>
                      </div>
                      <p>{sourceReferenceLine(source, citationStyle)}</p>
                    </li>
                  ))}
                </ol>
              </aside>
            </>
          )}
        </div>
      ) : !hasDraft ? (
        <div className="panel-scroll review-scroll">
          <div className="synth-empty">
            <div className="synth-empty-orb" aria-hidden="true">
              <PenLine size={26} />
            </div>
            <h3>Turn the synthesis into your review draft</h3>
            <p>
              Generate an editable draft with headings, cited paragraphs, and a reference list built from real index metadata.
              Then rewrite it in your own voice and add your own analysis.
            </p>
            <ul className="synth-empty-points">
              <li>
                <CheckCircle2 size={16} /> Markdown headings and cited paragraphs
              </li>
              <li>
                <CheckCircle2 size={16} /> Numbered references linked to each source (APA 7, MLA 9, Chicago, IEEE)
              </li>
              <li>
                <CheckCircle2 size={16} /> Autosave in this project, copy, and download
              </li>
            </ul>
            <button type="button" className="btn btn-primary btn-lg" onClick={generate} disabled={busy}>
              <WandSparkles size={17} /> Generate draft from synthesis
            </button>
            <p className="synth-empty-note">
              You can also{' '}
              <button
                type="button"
                className="text-button inline-text-button"
                onClick={() => onDraftChange(`# ${project.title}\n\n> Research question: ${project.question}\n\n## Introduction\n\n`)}
              >
                start from a blank page
              </button>{' '}
              and insert citations from the reference panel.
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="review-toolbar">
            <div className="review-status">
              <span className={`save-state save-${draftStatus}`} role="status">
                {draftStatus === 'saving' ? (
                  <>
                    <LoaderCircle size={13} className="spin" /> Saving…
                  </>
                ) : draftStatus === 'error' ? (
                  <>
                    <AlertTriangle size={13} /> Not saved
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={13} /> Saved
                  </>
                )}
              </span>
              <span className="word-count">
                {words.toLocaleString()} words, about {Math.max(1, Math.ceil(words / 220))} min read
              </span>
            </div>
            <div className="review-tools">
              <label className="cite-insert">
                <span className="sr-only">Citation style</span>
                <select value={citationStyle} onChange={(event) => onCitationStyleChange(event.target.value as CitationStyle)} aria-label="Citation style">
                  {CITATION_STYLES.map((style) => (
                    <option key={style.key} value={style.key}>
                      {style.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="cite-insert">
                <span className="sr-only">Insert citation marker</span>
                <select
                  value=""
                  onChange={(event) => {
                    insertCitation(event.target.value);
                    event.target.value = '';
                  }}
                  disabled={!sources.length}
                >
                  <option value="">Insert citation…</option>
                  {sources.map((source) => (
                    <option key={source.ref} value={source.ref}>
                      [{source.ref}] {truncate(source.authors?.[0] || 'Unknown', 18)} {source.year || ''}: {truncate(source.title, 42)}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="btn btn-secondary btn-sm" onClick={copyDraft}>
                <Copy size={14} /> {copied ? 'Copied' : 'Copy'}
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={downloadDraft}>
                <Download size={14} /> Download .md
              </button>
            </div>
          </div>

          <div className="review-body">
            <div className="editor-wrap">
              <textarea
                ref={editorRef}
                className="draft-editor"
                value={draft}
                onChange={(event) => onDraftChange(event.target.value)}
                spellCheck
                aria-label="Literature review draft"
                placeholder="Write your review draft…"
              />
            </div>

            <aside className="review-refs" aria-label="References">
              <div className="refs-head">
                <span>References</span>
                <span className="tiny-count">{sources.length}</span>
              </div>
              <ol className="ref-list">
                {sources.map((source) => (
                  <li key={source.ref}>
                    <div className="ref-top">
                      <button
                        type="button"
                        className="cite-chip cite-chip-soft"
                        onClick={() => onOpenPaper(source.paperId)}
                        title={`Open source ${source.ref}: ${source.title}`}
                      >
                        {source.ref}
                        <ArrowUpRight size={10} />
                      </button>
                      <span className="ref-year">{source.year || 'n.d.'}</span>
                    </div>
                    <p>{sourceReferenceLine(source, citationStyle)}</p>
                  </li>
                ))}
              </ol>
              <p className="refs-note">
                Built from real index metadata. [S#] markers in the draft stay tied to these sources. {CITATION_STYLE_NOTE}
              </p>
            </aside>
          </div>
        </>
      )}
    </>
  );
}
