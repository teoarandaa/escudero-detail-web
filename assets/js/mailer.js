/**
 * Envío de correos desde la web, sin abrir el programa de correo del usuario.
 * Proveedores soportados (se elige en config.js):
 *   - FormSubmit (https://formsubmit.co): sin registro, gratuito.
 *   - Web3Forms  (https://web3forms.com): clave gratuita, 250 envíos/mes.
 */
import { CONFIG } from './config.js';

/**
 * @param {object} p
 * @param {string} p.asunto
 * @param {string} p.nombre
 * @param {string} p.email       correo del cliente (para poder responderle)
 * @param {Record<string,string>} p.campos  etiqueta → valor (se muestran en el correo)
 * @returns {Promise<void>} lanza un Error si no se pudo enviar
 */
export async function enviarCorreo({ asunto, nombre, email, campos }) {
  const { proveedor, destino, web3formsAccessKey, respuestaAutomatica } = CONFIG.correo;

  if (proveedor === 'web3forms') {
    if (!web3formsAccessKey) throw new Error('Falta la clave de Web3Forms en config.js');
    const res = await fetch('https://api.web3forms.com/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        access_key: web3formsAccessKey,
        subject: asunto,
        from_name: `Web ${CONFIG.negocio.nombre}`,
        name: nombre,
        email,
        replyto: email,
        ...campos,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) throw new Error(data.message || `Error ${res.status}`);
    return;
  }

  // FormSubmit (por defecto)
  if (!destino) throw new Error('Falta el correo de destino en config.js');
  const res = await fetch(`https://formsubmit.co/ajax/${encodeURIComponent(destino)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      _subject: asunto,
      _template: 'table',
      _captcha: 'false',
      _replyto: email,
      ...(respuestaAutomatica ? { _autoresponse: respuestaAutomatica } : {}),
      email, // FormSubmit usa este campo para la respuesta automática
      ...campos,
    }),
  });
  const data = await res.json().catch(() => ({}));
  const ok = res.ok && String(data.success) === 'true';
  if (!ok) throw new Error(data.message || `Error ${res.status}`);
}
