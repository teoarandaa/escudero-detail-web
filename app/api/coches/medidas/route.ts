import type { NextRequest } from 'next/server';
import { anio, ipDe, responder, texto } from '@/lib/server/api';

export const dynamic = 'force-dynamic';

/**
 * GET /api/coches/medidas?marca=&modelo=&desde=&hasta=
 * → medidas exactas de un modelo de la lista rápida de la calculadora.
 */
export function GET(req: NextRequest) {
  return responder((servicio) => {
    const p = req.nextUrl.searchParams;
    const datos = {
      marca: texto(p.get('marca'), { nombre: 'marca' }),
      modelo: texto(p.get('modelo'), { nombre: 'modelo' }),
      desde: anio(p.get('desde'), 'desde'),
      hasta: anio(p.get('hasta'), 'hasta'),
    };
    return servicio.medidasPorModelo(datos, ipDe(req));
  });
}
