import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST as rutaReservas } from '@/app/api/reservas/route';
import { crearAlmacenMemoria } from '@/lib/server/almacen';
import { fijarReservas } from '@/lib/server/api';
import { ErrorParametros } from '@/lib/server/errores';
import {
  correoNegocio,
  crearServicioReservas,
  esRemitenteDePruebas,
  validarReserva,
  type Reserva,
} from '@/lib/server/reservas';
import { crearClienteResend, ErrorCorreo, type ClienteResend, type Email } from '@/lib/server/resend';
import { ErrorLimite } from '@/lib/server/servicio';

const silencio = { info() {}, warn() {}, error() {} };

const reserva: Reserva = {
  asunto: 'Nueva solicitud de reserva · Ana · Kia Sportage',
  nombre: 'Ana',
  email: 'ana@example.com',
  campos: {
    Nombre: 'Ana',
    Teléfono: '600123456',
    Coche: 'Kia Sportage',
    'Precio orientativo': '185 €',
    Comentarios: 'Tiene pelo de perro.\nY manchas en el asiento.',
  },
};

/** Resend de mentira: guarda lo que se le pide enviar. */
function resendFalso({ configurado = true, fallaCon }: { configurado?: boolean; fallaCon?: (e: Email) => boolean } = {}) {
  const enviados: { email: Email; idempotencia?: string }[] = [];
  const cliente: ClienteResend = {
    configurado,
    async enviar(email, idempotencia) {
      if (fallaCon?.(email)) throw new ErrorCorreo(422, 'Resend 422: rechazado');
      enviados.push({ email, idempotencia });
      return { id: `id-${enviados.length}` };
    },
  };
  return { cliente, enviados };
}

const servicio = (resend: ClienteResend, opciones: Partial<Parameters<typeof crearServicioReservas>[0]> = {}) =>
  crearServicioReservas({
    resend,
    almacen: crearAlmacenMemoria(),
    para: 'escuderodetail@gmail.com',
    de: 'Escudero Detail <onboarding@resend.dev>',
    negocio: 'Escudero Detail',
    respuestaAutomatica: 'Hola, hemos recibido tu solicitud.',
    log: silencio,
    ...opciones,
  });

describe('validación de la reserva', () => {
  it('acepta una reserva normal y limpia espacios y caracteres raros', () => {
    const r = validarReserva({ ...reserva, nombre: '  Ana \u0007 López ', campos: { ...reserva.campos, Comentarios: '  hola\r\n\r\n\r\n\r\nadiós  ' } });
    expect(r.nombre).toBe('Ana López');
    expect(r.campos.Comentarios).toBe('hola\n\nadiós');
  });

  it('rechaza datos incompletos, correos no válidos o demasiado largos', () => {
    const mal = [
      null,
      'texto',
      [],
      { ...reserva, email: 'no-es-un-correo' },
      { ...reserva, email: 'ana@example.com\nBcc: x@y.com' },
      { ...reserva, nombre: '' },
      { ...reserva, nombre: 'a'.repeat(101) },
      { ...reserva, campos: 'x' },
      { ...reserva, campos: { Comentarios: 'a'.repeat(2001) } },
      { ...reserva, campos: Object.fromEntries(Array.from({ length: 31 }, (_, i) => [`c${i}`, 'x'])) },
      { ...reserva, campos: { Teléfono: 600123456 } },
    ];
    for (const datos of mal) expect(() => validarReserva(datos), JSON.stringify(datos)?.slice(0, 80)).toThrow(ErrorParametros);
  });
});

describe('correo al negocio', () => {
  it('incluye todos los datos, con el correo del cliente tras el nombre, y escapa el HTML', () => {
    const { subject, html, text } = correoNegocio(
      { ...reserva, campos: { ...reserva.campos, Comentarios: '<script>alert(1)</script>' } },
      'Escudero Detail',
    );
    expect(subject).toBe(reserva.asunto);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(text.indexOf('Correo: ana@example.com')).toBeGreaterThan(text.indexOf('Nombre: Ana'));
    expect(text.indexOf('Correo: ana@example.com')).toBeLessThan(text.indexOf('Teléfono'));
    expect(text).toContain('Precio orientativo: 185 €');
  });
});

describe('servicio de reservas', () => {
  it('envía la reserva al negocio con respuesta directa al cliente', async () => {
    const { cliente, enviados } = resendFalso();
    const s = servicio(cliente);
    expect(await s.enviar(reserva, '1.1.1.1')).toEqual({ confirmacion: false });
    expect(enviados).toHaveLength(1);
    const { email, idempotencia } = enviados[0];
    expect(email).toMatchObject({
      from: 'Escudero Detail <onboarding@resend.dev>',
      to: 'escuderodetail@gmail.com',
      reply_to: 'ana@example.com',
      subject: reserva.asunto,
    });
    expect(idempotencia).toMatch(/^res-[0-9a-f]{48}$/);
  });

  it('con el remitente de pruebas no envía confirmación al cliente (Resend no lo permite)', () => {
    expect(esRemitenteDePruebas('Escudero Detail <onboarding@resend.dev>')).toBe(true);
    expect(esRemitenteDePruebas('onboarding@resend.dev')).toBe(true);
    expect(esRemitenteDePruebas('Escudero Detail <reservas@escuderodetail.com>')).toBe(false);
    expect(servicio(resendFalso().cliente).confirmaAlCliente).toBe(false);
  });

  it('con dominio propio envía también la confirmación, con texto fijo', async () => {
    const { cliente, enviados } = resendFalso();
    const s = servicio(cliente, { de: 'Escudero Detail <reservas@escuderodetail.com>' });
    expect(await s.enviar(reserva, '1.1.1.1')).toEqual({ confirmacion: true });
    expect(enviados).toHaveLength(2);
    const conf = enviados[1].email;
    expect(conf).toMatchObject({ to: 'ana@example.com', reply_to: 'escuderodetail@gmail.com' });
    expect(conf.text).toContain('Hola, hemos recibido tu solicitud.');
    expect(conf.text).not.toContain('Kia');
    expect(enviados[1].idempotencia).toMatch(/^conf-/);
  });

  it('si falla la confirmación, la reserva cuenta como enviada', async () => {
    const { cliente, enviados } = resendFalso({ fallaCon: (e) => e.to === 'ana@example.com' });
    const s = servicio(cliente, { de: 'Escudero Detail <reservas@escuderodetail.com>' });
    expect(await s.enviar(reserva, '1.1.1.1')).toEqual({ confirmacion: false });
    expect(enviados).toHaveLength(1);
  });

  it('si falla el correo al negocio, da error', async () => {
    const { cliente } = resendFalso({ fallaCon: () => true });
    await expect(servicio(cliente).enviar(reserva, '1.1.1.1')).rejects.toBeInstanceOf(ErrorCorreo);
  });

  it('frena a quien envía muchas seguidas y respeta el tope diario', async () => {
    const { cliente, enviados } = resendFalso();
    const s = servicio(cliente, { limitePorIpHora: 2, limitePorDia: 3 });
    await s.enviar(reserva, '1.1.1.1');
    await s.enviar(reserva, '1.1.1.1');
    await expect(s.enviar(reserva, '1.1.1.1')).rejects.toBeInstanceOf(ErrorLimite);
    await s.enviar(reserva, '2.2.2.2');
    await expect(s.enviar(reserva, '3.3.3.3')).rejects.toMatchObject({ tipo: 'dia' });
    expect(enviados).toHaveLength(3);
  });

  it('sin clave de Resend no intenta enviar', async () => {
    const { cliente } = resendFalso({ configurado: false });
    await expect(servicio(cliente).enviar(reserva, '1.1.1.1')).rejects.toMatchObject({ estado: 503 });
  });
});

describe('cliente de Resend', () => {
  afterEach(() => vi.unstubAllGlobals());
  const email: Email = { from: 'a <onboarding@resend.dev>', to: 'b@example.com', subject: 's', html: '<p>h</p>', text: 't', reply_to: 'c@example.com' };

  it('llama a la API con la clave y la marca de idempotencia', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ id: 'abc' }), { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    const r = await crearClienteResend({ clave: 're_prueba' }).enviar(email, 'res-1');
    expect(r).toEqual({ id: 'abc' });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer re_prueba', 'Idempotency-Key': 'res-1' });
    expect(JSON.parse(String(init.body))).toEqual(email);
  });

  it('convierte los errores de Resend y la falta de respuesta en ErrorCorreo', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ name: 'validation_error', message: 'Invalid `to`' }), { status: 422 }));
    await expect(crearClienteResend({ clave: 'x' }).enviar(email)).rejects.toMatchObject({ estado: 422 });
    vi.stubGlobal(
      'fetch',
      (_: string, init: RequestInit) =>
        new Promise((_, rechazar) => init.signal?.addEventListener('abort', () => rechazar(new DOMException('', 'TimeoutError')))),
    );
    await expect(crearClienteResend({ clave: 'x', timeoutMs: 50 }).enviar(email)).rejects.toMatchObject({ estado: 504 });
  });
});

describe('ruta /api/reservas', () => {
  afterEach(() => fijarReservas(undefined));
  const post = (cuerpo: unknown, ip = '9.9.9.9') =>
    rutaReservas(
      new NextRequest('http://localhost/api/reservas', {
        method: 'POST',
        body: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo),
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': ip },
      }),
    );

  it('envía la reserva y responde ok', async () => {
    const { cliente, enviados } = resendFalso();
    fijarReservas(servicio(cliente));
    const r = await post(reserva);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, confirmacion: false });
    expect(r.headers.get('cache-control')).toBe('no-store');
    expect(enviados).toHaveLength(1);
  });

  it('responde 400, 413, 429, 503 y 502 según el caso', async () => {
    const { cliente } = resendFalso();
    fijarReservas(servicio(cliente, { limitePorIpHora: 1 }));
    expect((await post('{roto')).status).toBe(400);
    expect((await post({ ...reserva, email: 'x' })).status).toBe(400);
    expect((await post({ ...reserva, campos: { Comentarios: 'a'.repeat(25_000) } })).status).toBe(413);
    expect((await post(reserva, '5.5.5.5')).status).toBe(200);
    const limitada = await post(reserva, '5.5.5.5');
    expect(limitada.status).toBe(429);
    expect(await limitada.json()).toEqual({ error: 'limite' });

    fijarReservas(servicio(resendFalso({ configurado: false }).cliente));
    const sinClave = await post(reserva);
    expect(sinClave.status).toBe(503);
    expect(await sinClave.json()).toEqual({ error: 'no-configurado' });

    fijarReservas(servicio(resendFalso({ fallaCon: () => true }).cliente));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fallo = await post(reserva);
    expect(fallo.status).toBe(502);
    expect(await fallo.json()).toEqual({ error: 'proveedor' });
  });
});
