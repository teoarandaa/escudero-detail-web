import { responder } from '@/lib/server/api';

export const dynamic = 'force-dynamic';

/** GET /api/coches/marcas → marcas que se pueden buscar (las del actor de Apify). */
export function GET() {
  return responder(async (servicio) => ({ marcas: await servicio.marcas() }), 'public, max-age=86400');
}
