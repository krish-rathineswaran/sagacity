import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { NextRequest } from 'next/server';
import { HttpError, nowISO, toISO, withUser } from '@/server/db';
import { requireAuth } from '@/server/auth';
import { logActivity } from '@/server/agent';
import { remember } from '@/server/memory';
import { rateLimitUser, readJsonOptional, withExclusive, withRoute } from '@/server/http';
import { assertSafePdfUrl } from '@/server/net';

const execFileAsync = promisify(execFile);

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function documentDto(row: any, cached: boolean) {
  return {
    paperId: row.paper_id,
    pageCount: Number(row.page_count) || 0,
    extractedPages: Number(row.extracted_pages) || 0,
    charCount: Number(row.char_count) || 0,
    status: row.status || 'ready',
    extractedAt: toISO(row.extracted_at),
    preview: String(row.full_text || '').slice(0, 700),
    cached,
  };
}

/**
 * Record the failure message. An older, ready full text is kept (with its
 * status) so the user does not lose saved progress after a failed refresh.
 */
async function saveErrorDoc(userId: string, projectId: string, paperId: string, message: string): Promise<void> {
  const now = nowISO();
  await withUser(userId, async (tx) => {
    await tx.query(
      `insert into public.paper_documents
        (paper_id, project_id, user_id, full_text, page_count, extracted_pages, char_count, status, error, extracted_at, created_at, updated_at)
       values ($1, $2, $3, '', 0, 0, 0, 'error', $4, $5, $5, $5)
       on conflict (paper_id) do update set error = excluded.error, updated_at = excluded.updated_at`,
      [paperId, projectId, userId, message.slice(0, 500), now],
    );
  });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; paperId: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    rateLimitUser('fulltext', user.id, 20, 10 * 60 * 1000);
    const { id, paperId } = await params;
    const body = await readJsonOptional(req);
    const refresh = Boolean(body.refresh);

    return withExclusive(`fulltext:${user.id}:${id}:${paperId}`, 'PDF extraction', async () => {
      const prep = await withUser(user.id, async (tx) => {
        const projectRows = await tx.query('select id from public.research_projects where id = $1', [id]);
        if (!projectRows.rows.length) throw new HttpError(404, 'Project not found.');
        const paperRows = await tx.query('select id, project_id, title, pdf_url from public.papers where id = $1 and project_id = $2', [
          paperId,
          id,
        ]);
        if (!paperRows.rows.length) throw new HttpError(404, 'Source not found.');
        const docRows = await tx.query('select * from public.paper_documents where paper_id = $1', [paperId]);
        return { paper: paperRows.rows[0], doc: docRows.rows[0] || null };
      });

      const { paper, doc } = prep;
      if (!refresh && doc && doc.status === 'ready' && doc.full_text) {
        return { document: documentDto(doc, true), message: 'Full text loaded from research memory.' };
      }
      if (!paper.pdf_url) {
        throw new HttpError(400, 'This source has no PDF link to extract.');
      }

      // Only public http(s) links are opened. This blocks local and private
      // network targets before the extractor downloads anything.
      await assertSafePdfUrl(paper.pdf_url);

      // Locate the Python interpreter with PyMuPDF. A project virtualenv is
      // preferred when present; PDF_PYTHON overrides both.
      const venvPython = path.join(process.cwd(), '.venv', 'bin', 'python');
      const python = process.env.PDF_PYTHON || (fs.existsSync(venvPython) ? venvPython : 'python3');
      const script = path.join(process.cwd(), 'scripts', 'extract_pdf.py');

      let parsed: any = null;
      let failure = '';
      try {
        const { stdout } = await execFileAsync(python, [script, paper.pdf_url, '--max-pages', '40', '--max-chars', '120000'], {
          timeout: 90_000,
          maxBuffer: 15 * 1024 * 1024,
        });
        parsed = JSON.parse(String(stdout));
      } catch (err: any) {
        const rawOut = err?.stdout ? String(err.stdout) : '';
        if (rawOut) {
          try {
            parsed = JSON.parse(rawOut);
          } catch {
            /* keep failure text below */
          }
        }
        if (!parsed) {
          if (err?.code === 'ENOENT') failure = 'The Python PDF extractor is not installed. Run `pip install -r requirements.txt`.';
          else if (err?.killed || err?.signal) failure = 'PDF extraction took too long and was stopped.';
          else failure = `Could not run the PDF extractor${err?.message ? `: ${String(err.message).slice(0, 160)}` : '.'}`;
        }
      }

      if (!parsed || !parsed.ok) {
        const message = failure || String(parsed?.error || 'Could not extract text from this PDF.').slice(0, 300);
        await saveErrorDoc(user.id, id, paperId, message);
        throw new HttpError(502, message);
      }

      const fullText = String(parsed.text || '');
      const pageCount = Number(parsed.pageCount) || 0;
      const extractedPages = Number(parsed.extractedPages) || 0;
      const charCount = Number(parsed.charCount) || fullText.length;

      const saved = await withUser(user.id, async (tx) => {
        const now = nowISO();
        const upserted = await tx.query(
          `insert into public.paper_documents
            (paper_id, project_id, user_id, full_text, page_count, extracted_pages, char_count, status, error, extracted_at, created_at, updated_at)
           values ($1, $2, $3, $4, $5, $6, $7, 'ready', '', $8, $8, $8)
           on conflict (paper_id) do update set
             full_text = excluded.full_text, page_count = excluded.page_count, extracted_pages = excluded.extracted_pages,
             char_count = excluded.char_count, status = 'ready', error = '', extracted_at = excluded.extracted_at,
             updated_at = excluded.updated_at
           returning *`,
          [paperId, id, user.id, fullText, pageCount, extractedPages, charCount, now],
        );
        await tx.query('update public.research_projects set updated_at = $1 where id = $2', [now, id]);
        await logActivity(
          tx,
          id,
          user.id,
          'analysis',
          `Full text extracted: ${paper.title}`,
          `PyMuPDF read ${extractedPages} of ${pageCount} pages (${charCount} characters) and saved the text to research memory.`,
          { paperId, pageCount, extractedPages, charCount },
        );
        await remember(tx, id, user.id, 'fulltext', `Full text: ${paper.title}`, fullText.slice(0, 8000), {
          paperId,
          pageCount,
          extractedPages,
          charCount,
        });
        return upserted.rows[0];
      });

      return {
        document: documentDto(saved, false),
        message: 'Full text extracted and saved to research memory.',
      };
    });
  });
}
