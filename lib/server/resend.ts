import 'server-only';

/**
 * Cliente mínimo de la API de Resend (https://resend.com/docs/api-reference/emails/send-email).
 * Va por HTTPS (puerto 443): el plan gratuito de Render bloquea el correo por SMTP.
 */

export interface Email {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  reply_to?: string;
}

export class ErrorCorreo extends Error {
  constructor(
    readonly estado: number,
    mensaje: string,
  ) {
    super(mensaje);
    this.name = 'ErrorCorreo';
  }
}

export interface ClienteResend {
  configurado: boolean;
  /** Envía un correo. `idempotencia` evita duplicados si se repite la misma petición. */
  enviar(email: Email, idempotencia?: string): Promise<{ id: string }>;
}

export function crearClienteResend({
  clave,
  baseUrl = 'https://api.resend.com',
  timeoutMs = 15_000,
}: {
  clave: string;
  baseUrl?: string;
  timeoutMs?: number;
}): ClienteResend {
  const api = baseUrl.replace(/\/+$/, '');
  return {
    configurado: Boolean(clave),
    async enviar(email, idempotencia) {
      if (!clave) throw new ErrorCorreo(503, 'Falta RESEND_API_KEY');
      let res: Response;
      try {
        res = await fetch(`${api}/emails`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${clave}`,
            'Content-Type': 'application/json',
            ...(idempotencia ? { 'Idempotency-Key': idempotencia } : {}),
          },
          body: JSON.stringify(email),
          cache: 'no-store',
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (e) {
        const nombre = (e as Error)?.name;
        const motivo = nombre === 'TimeoutError' || nombre === 'AbortError' ? 'sin respuesta' : (e as Error)?.message;
        throw new ErrorCorreo(504, `Resend: ${motivo}`);
      }
      const datos = await res.json().catch(() => ({}));
      if (!res.ok || typeof datos?.id !== 'string') {
        throw new ErrorCorreo(res.status, `Resend ${res.status}: ${datos?.message || datos?.name || 'respuesta no válida'}`);
      }
      return { id: datos.id };
    },
  };
}
