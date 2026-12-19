/**
 * Envío de correos desde la web, sin abrir el programa de correo del usuario.
 * Proveedores soportados (se elige en lib/config.ts):
 *   - Resend     (https://resend.com): lo envía el servidor de la web
 *                (/api/reservas); la clave va en la variable RESEND_API_KEY.
 *   - FormSubmit (https://formsubmit.co): sin registro, gratuito, a veces lento.
 *   - Web3Forms  (https://web3forms.com): clave gratuita, 250 envíos/mes.
 */
import { CONFIG } from './config';

export type Proveedor = 'resend' | 'formsubmit' | 'web3forms';

export interface Correo {
  asunto: string;
  nombre: string;
  /** Correo del cliente (para poder responderle). */
  email: string;
  /** Etiqueta → valor (se muestran en el correo). */
  campos: Record<string, string>;
}

/** Tiempo máximo de espera: si el servicio no responde, se avisa al cliente. */
export const LIMITE_ENVIO_MS = 30_000;

/**
 * Por qué no se pudo enviar:
 *  - 'activacion': FormSubmit aún no está activado (falta pulsar "Activate Form").
 *  - 'tiempo': el servicio no respondió a tiempo (puede que el correo llegue igual).
 *  - 'red': no hubo conexión con el servicio.
 *  - 'limite': demasiadas solicitudes seguidas (tope anti-abusos de /api/reservas).
 *  - 'configuracion': falta la clave de Resend en el servidor.
 *  - 'proveedor': el servicio respondió con un error.
 */
export type MotivoError = 'activacion' | 'tiempo' | 'red' | 'limite' | 'configuracion' | 'proveedor';

export class ErrorEnvio extends Error {
  constructor(
    readonly motivo: MotivoError,
    mensaje: string,
  ) {
    super(mensaje);
    this.name = 'ErrorEnvio';
  }
}

/** fetch con tiempo límite y errores con motivo. */
async function pedir(url: string, cuerpo: object, limiteMs: number) {
  // AbortController + setTimeout (y no AbortSignal.timeout) para que funcione en iPhone antiguos
  const control = new AbortController();
  const temporizador = setTimeout(() => control.abort(), limiteMs);
  try {
    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(cuerpo),
        signal: control.signal,
      });
    } catch (err) {
      if (control.signal.aborted) {
        throw new ErrorEnvio('tiempo', `Sin respuesta en ${Math.round(limiteMs / 1000)} s`);
      }
      throw new ErrorEnvio('red', (err as Error)?.message || 'Sin conexión');
    }
    const data = await res.json().catch(() => ({}));
    return { res, data };
  } finally {
    clearTimeout(temporizador);
  }
}

/** Lanza un ErrorEnvio si no se pudo enviar. */
export async function enviarCorreo(
  { asunto, nombre, email, campos }: Correo,
  { limiteMs = LIMITE_ENVIO_MS, proveedor = CONFIG.correo.proveedor }: { limiteMs?: number; proveedor?: Proveedor } = {},
): Promise<void> {
  const { destino, web3formsAccessKey, respuestaAutomatica } = CONFIG.correo;

  if (proveedor === 'resend') {
    const { res, data } = await pedir('/api/reservas', { asunto, nombre, email, campos }, limiteMs);
    if (res.ok && data.ok === true) return;
    const motivo: MotivoError =
      res.status === 429 ? 'limite' : res.status === 503 && data.error === 'no-configurado' ? 'configuracion' : 'proveedor';
    throw new ErrorEnvio(motivo, String(data.error || `Error ${res.status}`));
  }

  if (proveedor === 'web3forms') {
    if (!web3formsAccessKey) throw new ErrorEnvio('proveedor', 'Falta la clave de Web3Forms en lib/config.ts');
    const { res, data } = await pedir(
      'https://api.web3forms.com/submit',
      {
        access_key: web3formsAccessKey,
        subject: asunto,
        from_name: `Web ${CONFIG.negocio.nombre}`,
        name: nombre,
        email,
        replyto: email,
        ...campos,
      },
      limiteMs,
    );
    if (!res.ok || data.success === false) {
      throw new ErrorEnvio('proveedor', data.message || `Error ${res.status}`);
    }
    return;
  }

  // FormSubmit (por defecto)
  if (!destino) throw new ErrorEnvio('proveedor', 'Falta el correo de destino en lib/config.ts');
  const { res, data } = await pedir(
    `https://formsubmit.co/ajax/${encodeURIComponent(destino)}`,
    {
      _subject: asunto,
      _template: 'table',
      _captcha: 'false',
      _replyto: email,
      ...(respuestaAutomatica ? { _autoresponse: respuestaAutomatica } : {}),
      email, // FormSubmit usa este campo para la respuesta automática
      ...campos,
    },
    limiteMs,
  );
  if (res.ok && String(data.success) === 'true') return;
  const mensaje = String(data.message || `Error ${res.status}`);
  // Primer envío: FormSubmit manda el correo de activación y no entrega la reserva
  throw new ErrorEnvio(/activat/i.test(mensaje) ? 'activacion' : 'proveedor', mensaje);
}
