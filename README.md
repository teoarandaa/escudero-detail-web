# Escudero Detail · Web

Web estática (HTML, CSS y JavaScript, sin dependencias) para **Escudero Detail**.

| Página | Secciones |
| --- | --- |
| `index.html` (principal) | Portada → **Servicios** (tarjetas y tabla de precios) → **Calculadora** → **Reservas** |
| `nosotros.html` | **Quiénes somos** → **Portafolio** (galería desde Google Drive) |
| `privacidad.html` | Aviso legal y privacidad (plantilla, faltan datos del titular) |

Estilo: negro, blanco y grises con detalles en dorado. Tipografías Cormorant Garamond (títulos) y Jost (texto).

---

## Ver la web en tu ordenador

Hace falta un servidor local (los módulos JavaScript no se cargan abriendo el archivo con doble clic):

```bash
python3 -m http.server 8080
```

y abre <http://localhost:8080>.

## Publicarla

Es una web estática: sirve cualquier hosting (Hostinger, Netlify, Vercel, GitHub Pages…). Basta con subir **todos los archivos** de esta carpeta tal cual.

---

## Dónde se cambia cada cosa

| Quiero cambiar… | Archivo |
| --- | --- |
| Correo, teléfono, Instagram, zona, envío de correos, Google Drive, fotos de portada | `assets/js/config.js` |
| Precios, tallas, niveles de suciedad, servicios y **extras** | `assets/js/data/precios.js` |
| Coches de la calculadora (medidas) | `assets/js/data/coches.js` |
| Textos de portada, reservas, etc. | `index.html` |
| Texto de «Quiénes somos» | `nosotros.html` |
| Colores y diseño | `assets/css/styles.css` (variables al principio) |

### Precios

`assets/js/data/precios.js` es una copia de la **Tabla de precios Escudero Detail** (interior, exterior y tapicería por talla y nivel). La limpieza integral es la suma de las tres zonas, igual que la tabla *Total*. Las tarjetas de servicios, la tabla de tarifas y la calculadora salen de este archivo: si cambias un número, cambia en toda la web.

### Extras (pendiente)

Los extras (pelo de mascota y pulido de faros) aparecen como **«Precio a consultar»** y no suman al total. Cuando tengáis el precio, en `precios.js`:

```js
precio: 20,                 // mismo precio para todas las tallas
precio: [15, 20, 25, 30],   // o un precio por talla [S, M, L, XL]
```

---

## Calculadora

1. **Tu coche**, de tres formas:
   - **Buscar modelo**: buscador con ~460 modelos (43 marcas) habituales en España, con largo, ancho y alto.
   - **Elegir tamaño**: S, M, L o XL con ejemplos.
   - **Medidas**: el cliente escribe largo, ancho y alto de la ficha técnica.
2. **Servicio**: interior, exterior y/o tapicería (las tres = integral).
3. **Estado**: los cuatro niveles de suciedad. «Muy sucio» avisa de que se presupuesta con fotos.
4. **Extras**.

La talla se calcula con la fórmula del documento: **I = L × A × (1 + 0,25 × (H − 1,45))**, con S < 7,4 ≤ M < 8,72 ≤ L < 9,7 ≤ XL.

El botón **«Reservar con estos datos»** lleva al formulario de reservas con el presupuesto adjunto, y el presupuesto completo (coche, talla, medidas, desglose y precio) llega en el correo.

### ¿Por qué una base de coches propia y no una API?

Las APIs gratuitas o baratas de medidas de coches cubren sobre todo el mercado estadounidense, y les faltan muchas marcas habituales en España (Seat, Cupra, Dacia, Peugeot, Renault…). Las que cubren el mercado europeo cobran por consulta y suelen pedir una clave secreta, que no se puede poner en una web estática sin montar un servidor.

Por eso la calculadora usa una lista propia de modelos: es gratis, instantánea, funciona sin conexión a terceros y se puede ampliar copiando una línea. Las medidas son aproximadas (de la ficha técnica de cada generación). Si un modelo cae en una talla que no os cuadra, corregid sus medidas en `coches.js`. Si en el futuro queréis una API de pago, el punto de enganche es la función `buscar()` de `assets/js/calculadora.js`.

---

## Reservas por correo (sin abrir el programa de correo)

El formulario envía el correo **desde la propia web** mediante un servicio gratuito de formularios. Por defecto usa **FormSubmit**, que no necesita registro:

1. Publica la web.
2. Envía una solicitud de prueba desde la web publicada.
3. A `escuderodetail@gmail.com` llega un correo de FormSubmit con el botón **«Activate Form»**: púlsalo (mira en spam si no aparece).
4. Desde ese momento, cada reserva llega a ese correo. Al responder, se responde directamente al cliente.
5. Opcional: FormSubmit te da un código aleatorio. Ponlo en `correo.destino` de `config.js` en lugar del correo para que no quede a la vista en el código de la web.

El cliente recibe además una confirmación automática (texto en `correo.respuestaAutomatica`; déjalo vacío para no enviarla).

**Alternativa: Web3Forms** (250 envíos/mes gratis). Crea una clave en <https://web3forms.com> con el correo de destino, y en `config.js` pon `proveedor: 'web3forms'` y la clave en `web3formsAccessKey`.

**Si cambia el correo** (p. ej. a uno con dominio propio): cambia `negocio.email` (el que se muestra) y `correo.destino`, y repite la activación. Con Web3Forms, crea una clave nueva con el correo nuevo.

---

## Fotos desde Google Drive (portafolio automático)

Sí se puede: la web lee una carpeta **pública** de Google Drive y muestra sus fotos. Al subir una foto a la carpeta, aparece sola en la web (cada visitante ve los cambios en 10 minutos como mucho).

**La carpeta puede ser de cualquier cuenta de Google** (por ejemplo, la cuenta del negocio). La web no inicia sesión en ninguna cuenta ni usa contraseñas: solo lee la carpeta porque está compartida con «cualquier persona con el enlace». Quien lleve la cuenta del negocio hace los pasos 1 a 3 y pasa el **ID de la carpeta**; la clave del paso 4 puede crearla esa misma cuenta (recomendado) o cualquier otra, porque solo sirve para leer archivos públicos. Para subir fotos basta con tener acceso a la carpeta desde esa cuenta (o como editor); las fotos nuevas heredan el permiso público de la carpeta.

1. **Carpeta**: en el Google Drive de la cuenta del negocio, crea una carpeta (p. ej. «Portafolio web»). Opcional: crea subcarpetas como «Interior», «Exterior» o «Tapicería»; se convierten en **filtros** en la web.
2. **Compartir**: botón *Compartir* → *Acceso general* → **«Cualquier persona con el enlace» · Lector**.
3. **ID de la carpeta**: abre la carpeta; en la dirección `https://drive.google.com/drive/folders/XXXXXXXX`, el ID es `XXXXXXXX`.
4. **Clave de API** (gratis), en <https://console.cloud.google.com>:
   1. Crea un proyecto.
   2. *APIs y servicios* → *Biblioteca* → activa **Google Drive API**.
   3. *Credenciales* → *Crear credenciales* → **Clave de API**.
   4. Restringe la clave: *Restricciones de aplicaciones* → **Sitios web** → añade tu dominio (p. ej. `https://tudominio.com/*`); *Restricciones de API* → **Google Drive API**.
5. En `config.js`:

   ```js
   drive: { folderId: 'XXXXXXXX', apiKey: 'AIza...' },
   ```

La clave queda visible en el código de la página. Es normal para este tipo de clave: con las restricciones del paso 4 solo funciona desde vuestro dominio y solo puede leer archivos públicos.

**Pies de foto**: en Drive, clic derecho sobre la foto → *Información del archivo* → **Descripción**. Si no tiene descripción, se usa el nombre del archivo (salvo nombres de cámara como `IMG_1234`).

**Sin Google Drive**: deja `folderId` y `apiKey` vacíos, copia las fotos en `assets/portfolio/` y lístalas en `assets/portfolio/galeria.json`:

```json
[{ "src": "assets/portfolio/golf-interior.jpg", "titulo": "VW Golf · interior", "categoria": "Interior" }]
```

Mientras no haya fotos, el portafolio muestra huecos con el logo y el texto «Muy pronto».

### Otras fotos

- **Portada**: `imagenPortada: 'assets/img/portada.jpg'` en `config.js` (se oscurece automáticamente para que el texto se lea).
- **Quiénes somos**: `imagenNosotros: 'assets/img/equipo.jpg'`.

---

## Pendientes

- [ ] Precios de los extras (`precios.js`).
- [ ] Fotos: portafolio (Drive), portada y «Quiénes somos».
- [ ] Revisar los textos provisionales: «Quiénes somos» (`nosotros.html`) y lo que incluye cada servicio (`precios.js`).
- [ ] Datos del titular en `privacidad.html` (nombre, NIF, domicilio).
- [ ] Activar FormSubmit tras publicar (ver arriba).
- [ ] Teléfono, Instagram y zona de servicio en `config.js`, si se quieren mostrar.
- [ ] Correo con dominio propio, cuando exista.
- [ ] Con el dominio definitivo: poner la URL completa en `og:image` y en el bloque `application/ld+json` de `index.html` (para que se vea bien al compartir el enlace).

## Pruebas

```bash
npm test
```

Comprueba la fórmula de tallas con los ejemplos del documento (Fiat 500 → S, Golf → M, Serie 3 → M, Passat → L, X5 → XL), que interior + exterior + tapicería = tabla Total, los extras y la base de coches.

## Estructura

```
index.html · nosotros.html · privacidad.html
assets/
  css/styles.css
  img/        logo.svg, monograma.svg, wordmark.svg (vectorizados del logo), favicons, og-image.png
  js/
    config.js         ← configuración
    data/precios.js   ← tabla de precios
    data/coches.js    ← medidas de coches
    pricing.js        ← fórmula y cálculo (sin dependencias del navegador)
    main.js · servicios.js · calculadora.js · reservas.js · mailer.js · galeria.js
  portfolio/galeria.json
tests/pricing.test.js
```
