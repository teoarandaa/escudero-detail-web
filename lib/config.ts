/**
 * CONFIGURACIÓN GENERAL DE LA WEB
 * ------------------------------------------------------------------
 * Todo lo que el negocio puede necesitar cambiar sin tocar el diseño
 * está aquí. Tras cambiarlo, Render vuelve a publicar la web sola al
 * subir el cambio a GitHub.
 *
 * Lo que es secreto (token de Apify, clave de Google Drive, clave de Resend) NO va aquí:
 * va en las variables de entorno del servicio (ver .env.example).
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
   * Envío de las reservas por correo (sin abrir el programa de correo).
   *
   * proveedor: 'resend' → lo envía el servidor de la web con Resend
   *            (https://resend.com). La clave va en la variable RESEND_API_KEY
   *            de Render, nunca aquí. Ver README → "Reservas por correo".
   * proveedor: 'formsubmit' → sin registro; la primera solicitud envía un
   *            correo de activación a `destino`. A veces tarda o no responde.
   * proveedor: 'web3forms' → clave gratis de https://web3forms.com en
   *            `web3formsAccessKey`.
   *
   * `destino` es el correo que recibe las reservas (con Resend se puede
   * cambiar también con la variable RESERVAS_PARA).
   */
  correo: {
    proveedor: 'resend' as 'resend' | 'formsubmit' | 'web3forms',
    destino: 'escuderodetail@gmail.com',
    web3formsAccessKey: '',
    // Confirmación automática al cliente. Vacío = no se envía.
    // Con Resend solo se envía con dominio propio (variable RESERVAS_DE); con Web3Forms, nunca.
    respuestaAutomatica:
      'Hola, hemos recibido tu solicitud de reserva en Escudero Detail. Te responderemos lo antes posible para confirmar el día, la hora y el precio final. ¡Gracias!',
  },

  /** Imagen de fondo de la portada (opcional), p. ej. '/assets/img/portada.jpg'. */
  imagenPortada: '',

  /** Foto de la sección "Quiénes somos" (opcional), p. ej. '/assets/img/equipo.jpg'. */
  imagenNosotros: '',
};
