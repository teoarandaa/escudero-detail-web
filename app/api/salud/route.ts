import { json, medidasActivas, reservasActivas } from '@/lib/server/api';

export const dynamic = 'force-dynamic';

/** Estado del servicio (Render lo usa como comprobación de salud). */
export function GET() {
  return json({ ok: true, medidas: medidasActivas(), reservas: reservasActivas() });
}
