import { NextResponse } from 'next/server';
import { nowISO } from '@/server/time.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({ ok: true, time: nowISO(), service: 'sagacity' }, { headers: { 'Cache-Control': 'no-store' } });
}
