import type { NextRequest } from 'next/server';
import { ErrorParametros, ipDe, responder } from '@/lib/server/api';

export const dynamic = 'force-dynamic';

/** GET /api/coches/medidas/:id → medidas exactas de una versión. */
export function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return responder(async (servicio) => {
    const { id } = await params;
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) throw new ErrorParametros('Parámetro "id" no válido');
    return servicio.medidasPorId(id, ipDe(req));
  });
}
