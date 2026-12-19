/**
 * CONFIGURACIÓN GENERAL DE LA WEB
 * ------------------------------------------------------------------
 * Todo lo que el negocio puede necesitar cambiar sin tocar el diseño
 * está aquí. Guarda el archivo y recarga la página.
 */
export const CONFIG = {
  negocio: {
    nombre: 'Escudero Detail',
    email: 'escuderodetail@gmail.com', // correo de contacto que se muestra en la web
    telefono: '', // p. ej. '+34 600 000 000' (vacío = no se muestra)
    instagram: '', // p. ej. 'https://instagram.com/escuderodetail' (vacío = no se muestra)
    zona: '', // p. ej. 'Madrid y alrededores' (vacío = no se muestra)
  },

  /**
   * Envío de correos desde la propia web (sin abrir el programa de correo).
   *
   * proveedor: 'formsubmit' → no necesita registro. La primera solicitud envía
   *            un correo de activación a `destino`; hay que pulsar "Activate".
   *            Después FormSubmit da un alias aleatorio que se puede poner en
   *            `destino` para no dejar el correo a la vista.
   * proveedor: 'web3forms' → crea una clave gratis en https://web3forms.com
   *            con el correo de destino y pégala en `web3formsAccessKey`.
   *
   * Si el correo cambia (p. ej. a uno con dominio propio), solo hay que cambiar
   * `destino` (FormSubmit) o generar una clave nueva (Web3Forms).
   */
  correo: {
    proveedor: 'formsubmit',
    destino: 'escuderodetail@gmail.com',
    web3formsAccessKey: '',
    // Correo de confirmación automática al cliente (solo FormSubmit). Vacío = no se envía.
    respuestaAutomatica:
      'Hola, hemos recibido tu solicitud de reserva en Escudero Detail. Te responderemos lo antes posible para confirmar el día, la hora y el precio final. ¡Gracias!',
  },

  /**
   * Backend en Render (ver README → "Publicar en Render").
   * Da a la calculadora las medidas oficiales de cars-data.com (vía Apify) y
   * permite buscar cualquier coche de su catálogo.
   *
   * url: dirección del servicio "escudero-detail-api" que crea Render, sin
   *      barra al final. Si Render le da otro nombre, cámbialo aquí.
   *      Vacío = la calculadora usa solo las medidas aproximadas de la lista.
   * En local (npm start → http://localhost:8080) se usa el mismo servidor.
   */
  api: {
    url: 'https://escudero-detail-api.onrender.com',
  },

  /**
   * Portafolio desde Google Drive (ver README → "Fotos desde Google Drive").
   * Deja los dos campos vacíos para usar assets/portfolio/galeria.json.
   */
  drive: {
    folderId: '',
    apiKey: '',
  },

  /** Imagen de fondo de la portada (opcional), p. ej. 'assets/img/portada.jpg'. */
  imagenPortada: '',

  /** Foto de la sección "Quiénes somos" (opcional), p. ej. 'assets/img/equipo.jpg'. */
  imagenNosotros: '',
};
