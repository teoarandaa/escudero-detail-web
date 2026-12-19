/**
 * Dirección pública de la web, para los enlaces absolutos (imagen al
 * compartir en redes, datos para buscadores). Con dominio propio, se pone
 * en la variable URL_WEB; en Render, sin ella, se usa la dirección .onrender.com.
 */
export const URL_WEB = (
  process.env.URL_WEB ||
  process.env.RENDER_EXTERNAL_URL ||
  'http://localhost:3000'
).replace(/\/+$/, '');

export const urlAbsoluta = (ruta: string) => new URL(ruta, URL_WEB + '/').href;
