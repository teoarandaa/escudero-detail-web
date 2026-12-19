import type { NextRequest } from 'next/server';
import { ErrorParametros, ipDe, json, reservas } from '@/lib/server/api';
import { validarReserva } from '@/lib/server/reservas';
import { ErrorCorreo } from '@/lib/server/resend';
import { ErrorLimite } from '@/lib/server/servicio';

export const dynamic = 'force-dynamic';

const MAX_CARACTERES = 20_000;

/** Recibe una solicitud del formulario de reservas y la envía por correo (Resend). */
export async function POST(req: NextRequest) {
  try {
    const cuerpo = await req.text();
    if (cuerpo.length > MAX_CARACTERES) return json({ error: 'demasiado-grande' }, 413);
    let datos: unknown;
    try {
      datos = JSON.parse(cuerpo);
    } catch {
      throw new ErrorParametros('JSON no válido');
    }
    const { confirmacion } = await (await reservas()).enviar(validarReserva(datos), ipDe(req));
    return json({ ok: true, confirmacion });
  } catch (e) {
    if (e instanceof ErrorParametros) return json({ error: 'parametros', detalle: e.message }, 400);
    if (e instanceof ErrorLimite) return json({ error: 'limite' }, 429);
    if (e instanceof ErrorCorreo) {
      if (e.estado === 503) return json({ error: 'no-configurado' }, 503);
      console.warn(`[reservas] ${e.message}`);
      return json({ error: 'proveedor' }, 502);
    }
    console.error('[reservas] error inesperado', e);
    return json({ error: 'interno' }, 500);
  }
}
