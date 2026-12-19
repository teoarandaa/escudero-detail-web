import type { NextRequest } from 'next/server';
import { ipDe, responder, texto } from '@/lib/server/api';

export const dynamic = 'force-dynamic';

/** GET /api/coches/buscar?q=seat leon → versiones del catálogo completo. */
export function GET(req: NextRequest) {
  return responder(async (servicio) => {
    const q = texto(req.nextUrl.searchParams.get('q'), { min: 2, max: 60, nombre: 'q' });
    return { resultados: await servicio.buscar(q, ipDe(req)), fuente: 'cars-data.com' };
  });
}
