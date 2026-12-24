import { NextRequest } from 'next/server';
import { HttpError, nowISO, withUser } from '@/server/db';
import { requireAuth } from '@/server/auth';
import { buildProjectBundle } from '@/server/agent';
import { readJson, withRoute } from '@/server/http';
import { truncate } from '@/server/evidence.js';
import { confidenceFor, EVIDENCE_TYPES, pageFromLocation, passageVerified, sectionFromLocation } from '@/server/research';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const STATUSES = new Set(['verified', 'unverified', 'rejected', 'user_confirmed']);

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string; evidenceId: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    const { id, evidenceId } = await params;
    const body = await readJson(req);

    const bundle = await withUser(user.id, async (tx) => {
      const rows = await tx.query('select * from public.evidence where id = $1 and project_id = $2', [evidenceId, id]);
      if (!rows.rows.length) throw new HttpError(404, 'Evidence record not found.');
      const current = rows.rows[0];

      const claim = body.claim !== undefined ? truncate(String(body.claim || '').trim(), 600) : current.claim;
      const supportingPassage =
        body.supportingPassage !== undefined ? truncate(String(body.supportingPassage || '').trim(), 600) : current.supporting_passage;
      const location = body.location !== undefined ? truncate(String(body.location || '').trim(), 120) : '';
      const evidenceType = body.evidenceType !== undefined ? (EVIDENCE_TYPES.includes(body.evidenceType) ? body.evidenceType : current.evidence_type) : current.evidence_type;
      const highlighted = body.highlighted !== undefined ? Boolean(body.highlighted) : Boolean(current.highlighted);
      if (!claim) throw new HttpError(400, 'A claim cannot be empty.');

      let verificationStatus = current.verification_status;
      let confidence = Number(current.extraction_confidence) || 0;
      let pageNumber = current.page_number === null || current.page_number === undefined ? null : Number(current.page_number);
      let section = current.section || '';

      if (body.verificationStatus !== undefined) {
        const requested = String(body.verificationStatus || '');
        if (!STATUSES.has(requested)) throw new HttpError(400, 'Unknown verification status.');
        if (requested === 'verified') {
          const paperRows = await tx.query('select abstract from public.papers where id = $1', [current.paper_id]);
          const docRows = await tx.query("select full_text from public.paper_documents where paper_id = $1 and status = 'ready'", [current.paper_id]);
          const corpus = `${paperRows.rows[0]?.abstract || ''}\n${docRows.rows[0]?.full_text || ''}`;
          if (!passageVerified(supportingPassage, corpus)) {
            throw new HttpError(400, 'This passage was not found in the saved abstract or full text. Check the quote, or mark it as user-confirmed.');
          }
          verificationStatus = 'verified';
          confidence = Math.max(confidence, confidenceFor('verified', current.origin || 'ai'));
        } else if (requested === 'user_confirmed') {
          verificationStatus = 'user_confirmed';
          confidence = Math.max(confidence, 0.9);
        } else if (requested === 'rejected') {
          verificationStatus = 'rejected';
          confidence = Math.min(confidence || 0.3, 0.3);
        } else {
          verificationStatus = 'unverified';
          confidence = confidenceFor('unverified', current.origin || 'ai');
        }
      }
      if (location) {
        pageNumber = pageFromLocation(location);
        section = sectionFromLocation(location) || section;
      }
      if (body.pageNumber !== undefined) {
        const n = Number(body.pageNumber);
        pageNumber = Number.isInteger(n) && n > 0 ? n : null;
      }
      if (body.section !== undefined) section = truncate(String(body.section || '').trim(), 80);

      await tx.query(
        `update public.evidence
         set claim = $1, supporting_passage = $2, page_number = $3, section = $4, evidence_type = $5,
             verification_status = $6, highlighted = $7, extraction_confidence = $8, updated_at = $9
         where id = $10`,
        [claim, supportingPassage, pageNumber, section, evidenceType, verificationStatus, highlighted, confidence, nowISO(), evidenceId],
      );
      return buildProjectBundle(tx, id);
    });
    return { ...bundle, ok: true };
  });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string; evidenceId: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    const { id, evidenceId } = await params;
    const bundle = await withUser(user.id, async (tx) => {
      const deleted = await tx.query('delete from public.evidence where id = $1 and project_id = $2 returning id', [evidenceId, id]);
      if (!deleted.rows.length) throw new HttpError(404, 'Evidence record not found.');
      return buildProjectBundle(tx, id);
    });
    return { ...bundle, ok: true };
  });
}
