import crypto from 'node:crypto';
import { NextRequest } from 'next/server';
import { HttpError, nowISO, withUser } from '@/server/db';
import { requireAuth } from '@/server/auth';
import { buildProjectBundle, getProjectBundle } from '@/server/agent';
import { readJson, withRoute } from '@/server/http';
import { truncate } from '@/server/evidence.js';
import { confidenceFor, EVIDENCE_TYPES, normalizeForMatch, pageFromLocation, passageVerified, sectionFromLocation } from '@/server/research';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const STATUSES = new Set(['verified', 'unverified', 'rejected', 'user_confirmed']);

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    const { id } = await params;
    const bundle = await getProjectBundle(user.id, id);
    return { evidence: bundle.evidence };
  });
}

/** Add a manual evidence record. The quote must come from the paper's saved text when it can be checked. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    const { id } = await params;
    const body = await readJson(req);
    const paperId = String(body.paperId || '');
    const claim = truncate(String(body.claim || '').trim(), 600);
    const supportingPassage = truncate(String(body.supportingPassage || '').trim(), 600);
    const location = truncate(String(body.location || '').trim(), 120);
    const evidenceType = EVIDENCE_TYPES.includes(body.evidenceType) ? body.evidenceType : 'finding';
    const highlighted = Boolean(body.highlighted);
    if (!paperId) throw new HttpError(400, 'Choose a paper first.');
    if (!claim) throw new HttpError(400, 'Write the claim or interpretation.');
    const rejectPassage = body.rejectPassage === true;
    if (rejectPassage && supportingPassage.length < 10) throw new HttpError(400, 'Write the supporting passage to reject.');
    if (claim.length < 3) throw new HttpError(400, 'Write a claim with at least 3 characters.');
    const now = nowISO();

    const bundle = await withUser(user.id, async (tx) => {
      const paperRows = await tx.query('select * from public.papers where id = $1 and project_id = $2', [paperId, id]);
      if (!paperRows.rows.length) throw new HttpError(404, 'Source not found.');
      const paper = paperRows.rows[0];
      const docRows = await tx.query("select full_text from public.paper_documents where paper_id = $1 and status = 'ready'", [paperId]);
      const corpus = `${paper.abstract || ''}\n${docRows.rows[0]?.full_text || ''}`;
      const verified = passageVerified(supportingPassage, corpus);
      let verificationStatus = 'unverified';
      if (rejectPassage) verificationStatus = 'rejected';
      else if (verified) verificationStatus = 'verified';
      else if (body.confirmSource === true) verificationStatus = 'user_confirmed';
      const pageNumber = pageFromLocation(location);
      await tx.query(
        `insert into public.evidence
          (id, project_id, paper_id, user_id, claim, supporting_passage, page_number, section, evidence_type, extraction_confidence, verification_status, origin, highlighted, created_at, updated_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'user',$12,$13,$13)`,
        [
          crypto.randomUUID(),
          id,
          paperId,
          user.id,
          claim,
          supportingPassage,
          pageNumber,
          sectionFromLocation(location),
          evidenceType,
          confidenceFor(verificationStatus, 'user'),
          verificationStatus,
          highlighted,
          now,
        ],
      );
      await tx.query('update public.research_projects set updated_at = $1 where id = $2', [now, id]);
      return buildProjectBundle(tx, id);
    });
    return { ...bundle, ok: true };
  });
}
