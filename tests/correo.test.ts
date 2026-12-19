import { afterEach, describe, expect, it, vi } from 'vitest';
import { enviarCorreo, ErrorEnvio, type MotivoError } from '@/lib/mailer';

const correo = {
  asunto: 'Nueva reserva',
  nombre: 'Ana',
  email: 'ana@example.com',
  campos: { Teléfono: '600000000' },
};

const respuesta = (cuerpo: object, estado = 200) =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { 'Content-Type': 'application/json' } });

/** Un fetch que no responde nunca (salvo que se cancele), como FormSubmit cuando se cuelga. */
const fetchColgado = (_url: string, init?: RequestInit) =>
  new Promise<Response>((_, rechazar) => {
    init?.signal?.addEventListener('abort', () => rechazar(new DOMException('Cancelado', 'AbortError')));
  });

async function motivoDe(promesa: Promise<unknown>): Promise<MotivoError | 'sin-error'> {
  try {
    await promesa;
    return 'sin-error';
  } catch (err) {
    expect(err).toBeInstanceOf(ErrorEnvio);
    return (err as ErrorEnvio).motivo;
  }
}

afterEach(() => vi.unstubAllGlobals());

describe('envío de reservas (FormSubmit)', () => {
  it('envía los datos y termina si FormSubmit confirma', async () => {
    const fetch = vi.fn(async () => respuesta({ success: 'true' }));
    vi.stubGlobal('fetch', fetch);
    await enviarCorreo(correo);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://formsubmit.co/ajax/escuderodetail%40gmail.com');
    const cuerpo = JSON.parse(String(init.body));
    expect(cuerpo).toMatchObject({ _subject: 'Nueva reserva', _replyto: 'ana@example.com', Teléfono: '600000000' });
  });

  it('distingue el aviso de activación del primer envío', async () => {
    vi.stubGlobal('fetch', async () =>
      respuesta({
        success: 'false',
        message: "This form needs Activation. We've sent you an email containing an 'Activate Form' button.",
      }),
    );
    expect(await motivoDe(enviarCorreo(correo))).toBe('activacion');
  });

  it('no se queda esperando para siempre si FormSubmit no responde', async () => {
    vi.stubGlobal('fetch', fetchColgado);
    const inicio = Date.now();
    expect(await motivoDe(enviarCorreo(correo, { limiteMs: 50 }))).toBe('tiempo');
    expect(Date.now() - inicio).toBeLessThan(2000);
  });

  it('avisa si no hay conexión', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    expect(await motivoDe(enviarCorreo(correo))).toBe('red');
  });

  it('trata como error cualquier respuesta que no sea un éxito claro', async () => {
    vi.stubGlobal('fetch', async () => respuesta({ success: 'false', message: 'Otro problema' }));
    expect(await motivoDe(enviarCorreo(correo))).toBe('proveedor');
    vi.stubGlobal('fetch', async () => new Response('<html>522</html>', { status: 522 }));
    expect(await motivoDe(enviarCorreo(correo))).toBe('proveedor');
  });
});
