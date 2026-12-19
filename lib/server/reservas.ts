import 'server-only';
import { createHash } from 'node:crypto';
import type { Almacen, Log } from './almacen';
import { ErrorParametros } from './errores';
import { ErrorCorreo, type ClienteResend } from './resend';
import { ErrorLimite } from './servicio';

/**
 * Reservas: el formulario envía la solicitud a /api/reservas y el servidor la
 * manda por correo con Resend. La clave de Resend vive solo en el servidor.
 *
 *  - Correo al negocio con todos los datos; al responder, se responde al cliente.
 *  - Confirmación al cliente, solo con dominio propio verificado en Resend
 *    (con el remitente de pruebas onboarding@resend.dev, Resend solo deja
 *    enviar a la dirección de la propia cuenta).
 *  - Topes por IP y por día para frenar abusos y no pasar del plan gratuito
 *    (100 correos al día).
 */

export interface Reserva {
  asunto: string;
  nombre: string;
  email: string;
  /** Etiqueta → valor, en el orden en que se muestran en el correo. */
  campos: Record<string, string>;
}

/* ------------------------------------------------------------------ */
/* Validación                                                          */
/* ------------------------------------------------------------------ */

const EMAIL = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/;
// Caracteres de control (salvo el salto de línea)
const CONTROL = /[\u0000-\u0009\u000B-\u001F\u007F]/g;

function limpiar(valor: unknown, nombre: string, { max, min = 1, lineas = false }: { max: number; min?: number; lineas?: boolean }) {
  if (typeof valor !== 'string') throw new ErrorParametros(`"${nombre}" no válido`);
  let v = valor.replace(/\r\n?/g, '\n').replace(CONTROL, ' ');
  v = lineas ? v.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim() : v.replace(/\s+/g, ' ').trim();
  if (v.length < min || v.length > max) throw new ErrorParametros(`"${nombre}" no válido`);
  return v;
}

export function validarReserva(cuerpo: unknown): Reserva {
  if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) throw new ErrorParametros('Datos no válidos');
  const c = cuerpo as Record<string, unknown>;
  const nombre = limpiar(c.nombre, 'nombre', { max: 100 });
  const email = limpiar(c.email, 'email', { max: 200 });
  if (!EMAIL.test(email)) throw new ErrorParametros('"email" no válido');
  const asunto = limpiar(c.asunto, 'asunto', { max: 200 });
  if (!c.campos || typeof c.campos !== 'object' || Array.isArray(c.campos)) throw new ErrorParametros('"campos" no válido');
  const entradas = Object.entries(c.campos as Record<string, unknown>);
  if (entradas.length > 30) throw new ErrorParametros('Demasiados campos');
  const campos: Record<string, string> = {};
  for (const [etiqueta, valor] of entradas) {
    campos[limpiar(etiqueta, 'campo', { max: 60 })] = limpiar(valor, etiqueta.slice(0, 60), { max: 2000, min: 0, lineas: true });
  }
  return { asunto, nombre, email, campos };
}

/* ------------------------------------------------------------------ */
/* Correos                                                             */
/* ------------------------------------------------------------------ */

const escapar = (t: string) =>
  t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Filas del correo: el correo del cliente va justo después del nombre. */
function filas(r: Reserva): [string, string][] {
  const lista = Object.entries(r.campos);
  const i = lista.findIndex(([k]) => k === 'Nombre');
  lista.splice(i >= 0 ? i + 1 : 0, 0, ['Correo', r.email]);
  return lista;
}

export function correoNegocio(r: Reserva, negocio: string) {
  const celdas = filas(r)
    .map(([k, v]) => {
      const destacado = k === 'Precio orientativo';
      return (
        `<tr><th align="left" valign="top" style="width:34%;padding:9px 12px;background:#f6f4ef;border:1px solid #e4dfd3;font-weight:600">${escapar(k)}</th>` +
        `<td style="padding:9px 12px;border:1px solid #e4dfd3;white-space:pre-line${destacado ? ';font-weight:700;color:#8a6a2c' : ''}">${escapar(v || '—')}</td></tr>`
      );
    })
    .join('');
  const html =
    `<div style="font-family:Arial,Helvetica,sans-serif;max-width:640px;margin:0 auto;color:#1a1a1a;font-size:14px;line-height:1.5">` +
    `<p style="margin:0 0 4px;color:#8a6a2c;letter-spacing:2px;font-size:11px;text-transform:uppercase">${escapar(negocio)} · Web</p>` +
    `<h2 style="margin:0 0 6px;font-weight:normal;font-size:22px">Nueva solicitud de reserva</h2>` +
    `<p style="margin:0 0 18px;color:#666">Responde a este correo para contestar directamente a ${escapar(r.nombre)}.</p>` +
    `<table cellspacing="0" cellpadding="0" style="border-collapse:collapse;width:100%">${celdas}</table>` +
    `</div>`;
  const text =
    `Nueva solicitud de reserva (${negocio})\n\n` +
    filas(r)
      .map(([k, v]) => `${k}: ${v || '—'}`)
      .join('\n') +
    `\n\nResponde a este correo para contestar directamente al cliente.`;
  return { subject: r.asunto, html, text };
}

/** Confirmación al cliente: texto fijo (no repite lo que escribió, para que nadie pueda usarla para enviar spam). */
export function correoCliente(texto: string, negocio: string) {
  const parrafos = texto
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px">${escapar(p).replace(/\n/g, '<br>')}</p>`)
    .join('');
  return {
    subject: `Hemos recibido tu solicitud · ${negocio}`,
    html:
      `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#1a1a1a;font-size:15px;line-height:1.6">` +
      `${parrafos}<p style="margin:18px 0 0;color:#8a6a2c">— ${escapar(negocio)}</p></div>`,
    text: `${texto}\n\n— ${negocio}`,
  };
}

/** El remitente de pruebas de Resend solo puede escribir a la dirección de la propia cuenta. */
export const esRemitenteDePruebas = (de: string) => /@resend\.dev\s*>?\s*$/i.test(de.trim());

/* ------------------------------------------------------------------ */
/* Servicio                                                            */
/* ------------------------------------------------------------------ */

export interface ServicioReservas {
  configurado: boolean;
  confirmaAlCliente: boolean;
  enviar(r: Reserva, ip: string): Promise<{ confirmacion: boolean }>;
}

export function crearServicioReservas({
  resend,
  almacen,
  para,
  de,
  negocio,
  respuestaAutomatica = '',
  limitePorIpHora = 5,
  limitePorDia = 40,
  log = console,
}: {
  resend: ClienteResend;
  almacen: Almacen;
  /** Dirección que recibe las reservas. */
  para: string;
  /** Remitente, p. ej. "Escudero Detail <reservas@escuderodetail.com>". */
  de: string;
  negocio: string;
  respuestaAutomatica?: string;
  limitePorIpHora?: number;
  limitePorDia?: number;
  log?: Log;
}): ServicioReservas {
  const confirmaAlCliente = Boolean(respuestaAutomatica.trim()) && !esRemitenteDePruebas(de);
  return {
    configurado: resend.configurado,
    confirmaAlCliente,
    async enviar(r, ip) {
      if (!resend.configurado) throw new ErrorCorreo(503, 'Falta RESEND_API_KEY');

      const ahora = new Date().toISOString();
      if ((await almacen.incr(`v1:res:ip:${ip}:${ahora.slice(0, 13)}`, 3600)) > limitePorIpHora) {
        throw new ErrorLimite('ip');
      }
      const nDia = await almacen.incr(`v1:res:dia:${ahora.slice(0, 10)}`, 2 * 86400);
      if (nDia > limitePorDia) {
        if (nDia === limitePorDia + 1) log.warn(`[reservas] Tope diario de ${limitePorDia} reservas alcanzado`);
        throw new ErrorLimite('dia');
      }

      // Si el cliente reintenta la misma solicitud, Resend no la manda dos veces
      const clave = createHash('sha256').update(JSON.stringify(r)).digest('hex').slice(0, 48);
      await resend.enviar({ from: de, to: para, reply_to: r.email, ...correoNegocio(r, negocio) }, `res-${clave}`);

      let confirmacion = false;
      if (confirmaAlCliente) {
        try {
          await resend.enviar(
            { from: de, to: r.email, reply_to: para, ...correoCliente(respuestaAutomatica.trim(), negocio) },
            `conf-${clave}`,
          );
          confirmacion = true;
        } catch (e) {
          // La reserva ya ha llegado: un fallo aquí no se le muestra al cliente
          log.warn(`[reservas] No se pudo enviar la confirmación al cliente: ${(e as Error).message}`);
        }
      }
      return { confirmacion };
    },
  };
}
