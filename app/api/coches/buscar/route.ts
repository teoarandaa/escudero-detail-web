import type { NextRequest } from 'next/server';
import { anio, ErrorParametros, ipDe, responder, texto } from '@/lib/server/api';
import type { Consulta } from '@/lib/server/servicio';

export const dynamic = 'force-dynamic';

function consulta(datos: { marca?: unknown; modelo?: unknown; anio?: unknown }): Consulta {
  const cadena = (v: unknown) => (typeof v === 'string' ? v : null);
  return {
    marca: texto(cadena(datos.marca), { nombre: 'marca', max: 40 }),
    modelo: texto(cadena(datos.modelo), { nombre: 'modelo', max: 60 }),
    anio: anio(datos.anio, 'anio'),
  };
}

/**
 * POST /api/coches/buscar  { marca, modelo, anio }
 * → medidas guardadas o, si no las hay, arranca la búsqueda en Apify
 *   (responde { estado: 'buscando' } y el navegador pregunta con GET).
 */
export function POST(req: NextRequest) {
  return responder(async (servicio) => {
    const cuerpo = await req.json().catch(() => {
      throw new ErrorParametros('Cuerpo JSON no válido');
    });
    return servicio.buscar(consulta(cuerpo ?? {}), ipDe(req));
  });
}

/** GET /api/coches/buscar?marca=&modelo=&anio= → cómo va la búsqueda (no arranca ninguna). */
export function GET(req: NextRequest) {
  return responder((servicio) => {
    const p = req.nextUrl.searchParams;
    return servicio.consultar(consulta({ marca: p.get('marca'), modelo: p.get('modelo'), anio: p.get('anio') }));
  });
}
