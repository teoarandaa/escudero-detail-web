# Escudero Detail · Web

Web de **Escudero Detail**: páginas estáticas (HTML, CSS y JavaScript, carpeta `public/`) y un pequeño backend en Node (carpeta `server/`) que da a la calculadora las medidas oficiales de cada coche.

| Página | Secciones |
| --- | --- |
| `index.html` (principal) | Portada → **Servicios** (tarjetas y tabla de precios) → **Calculadora** → **Reservas** |
| `nosotros.html` | **Quiénes somos** → **Portafolio** (galería desde Google Drive) |
| `privacidad.html` | Aviso legal y privacidad (plantilla, faltan datos del titular) |

Estilo: negro, blanco y grises con detalles en dorado. Tipografías Cormorant Garamond (títulos) y Jost (texto).

---

## Ver la web en tu ordenador

Hace falta Node.js 20 o superior:

```bash
npm install
```

```bash
npm start
```

y abre <http://localhost:8080>. El mismo servidor sirve la web y el backend.

Sin token de Apify la calculadora funciona igual, con las medidas aproximadas de la lista propia. Para probar las medidas oficiales, copia `.env.example` como `.env`, pon tu `APIFY_TOKEN` y arranca con `npm run dev`.

## Publicar en Render

El archivo `render.yaml` es un *Blueprint*: Render crea todo de una vez, en plan gratuito.

| Pieza | Qué es |
| --- | --- |
| `escudero-detail` | La web (carpeta `public/`), servida desde la CDN de Render. Nunca se «duerme». |
| `escudero-detail-api` | El backend de medidas. Guarda el token de Apify, la caché y los topes de gasto. |
| `escudero-detail-cache` | Key Value (compatible con Redis): la caché sobrevive a los reinicios del backend. |

1. **Cuenta de Apify** (mejor a nombre del negocio): regístrate en <https://apify.com> con el plan gratuito, que incluye 5 $ de uso al mes sin tarjeta. Copia el token en *Settings → API & Integrations → Personal API tokens*.
2. **Render**: *New → Blueprint*, conecta este repositorio de GitHub y acepta. Render pedirá `APIFY_TOKEN`: pega el token.
3. **Comprueba las direcciones**: si Render no ha podido usar los nombres `escudero-detail` y `escudero-detail-api` y les ha añadido un sufijo, cambia:
   - `api.url` en `public/assets/js/config.js` por la dirección real del backend;
   - `ORIGENES_PERMITIDOS` en el panel del backend por la dirección real de la web.
4. **Dominio propio** (cuando lo tengáis): añádelo en la web (`escudero-detail` → *Settings → Custom Domains*) y súmalo a `ORIGENES_PERMITIDOS`, separado por una coma.
5. Haz una reserva de prueba para activar FormSubmit (ver «Reservas por correo»).

**Plan gratuito del backend**: si nadie entra en 15 minutos, Render lo duerme y tarda alrededor de un minuto en despertar. La web lo despierta en cuanto se carga la página. Mientras tanto la calculadora ya da el precio con las medidas aproximadas, y lo corrige en cuanto llegan las oficiales. Para que no se duerma nunca, cambia `escudero-detail-api` al plan *Starter* (unos 7 $ al mes).

**Otro hosting para la web**: la carpeta `public/` funciona en cualquier hosting estático. Solo hay que apuntar `api.url` al backend y añadir esa web a `ORIGENES_PERMITIDOS`.

---

## Dónde se cambia cada cosa

| Quiero cambiar… | Archivo |
| --- | --- |
| Correo, teléfono, Instagram, zona, envío de correos, Google Drive, fotos de portada, dirección del backend | `public/assets/js/config.js` |
| Precios, tallas, niveles de suciedad, servicios y **extras** | `public/assets/js/data/precios.js` |
| Lista rápida de coches (medidas aproximadas) | `public/assets/js/data/coches.js` |
| Textos de portada, reservas, etc. | `public/index.html` |
| Texto de «Quiénes somos» | `public/nosotros.html` |
| Colores y diseño | `public/assets/css/styles.css` (variables al principio) |
| Token de Apify, topes de gasto, webs permitidas | Variables del backend en Render (ver `.env.example`) |

### Precios

`public/assets/js/data/precios.js` es una copia de la **Tabla de precios Escudero Detail** (interior, exterior y tapicería por talla y nivel). La limpieza integral es la suma de las tres zonas, igual que la tabla *Total*. Las tarjetas de servicios, la tabla de tarifas y la calculadora salen de este archivo: si cambias un número, cambia en toda la web.

### Extras (pendiente)

Los extras (pelo de mascota y pulido de faros) aparecen como **«Precio a consultar»** y no suman al total. Cuando tengáis el precio, en `precios.js`:

```js
precio: 20,                 // mismo precio para todas las tallas
precio: [15, 20, 25, 30],   // o un precio por talla [S, M, L, XL]
```

---

## Calculadora

1. **Tu coche**, de tres formas:
   - **Buscar modelo**: buscador instantáneo con ~460 modelos (43 marcas) habituales en España. Si el coche no está, ofrece **buscarlo en la base completa** de cars-data.com (más de 100.000 versiones).
   - **Elegir tamaño**: S, M, L o XL con ejemplos.
   - **Medidas**: el cliente escribe largo, ancho y alto de la ficha técnica.
2. **Servicio**: interior, exterior y/o tapicería (las tres = integral).
3. **Estado**: los cuatro niveles de suciedad. «Muy sucio» avisa de que se presupuesta con fotos.
4. **Extras**.

La talla se calcula con la fórmula del documento: **I = L × A × (1 + 0,25 × (H − 1,45))**, con S < 7,4 ≤ M < 8,72 ≤ L < 9,7 ≤ XL.

El botón **«Reservar con estos datos»** lleva al formulario de reservas con el presupuesto adjunto, y el presupuesto completo (coche, talla, medidas, desglose y precio) llega en el correo.

### Medidas: lista rápida + medidas oficiales de cars-data.com

- **Lista rápida** (`coches.js`): las sugerencias del buscador y el primer precio salen de una lista propia, gratis e instantánea. Sus medidas son aproximadas.
- **Medidas oficiales**: al elegir un coche, el backend pide sus medidas a **cars-data.com** a través de su actor de Apify ([carsdatacom/car-specs-api](https://apify.com/carsdatacom/car-specs-api)). La ficha pasa a «Medidas oficiales» y, si cambia la talla, el precio se corrige solo. Se usa el ancho de carrocería **sin retrovisores**, que es el de la fórmula.
- **Base completa**: si el coche no está en la lista, el cliente puede buscarlo entre más de 100.000 versiones y elegir la suya.
- Si el backend no responde, no encuentra el coche o se ha llegado a un tope, la calculadora sigue funcionando con la lista rápida («Medidas aproximadas»).

**Coste.** Apify cobra por consulta (*pay per event*): una búsqueda y una ficha por cada coche nuevo. La ficha de Apify anuncia desde 2,10 $ por 1.000 búsquedas, pero la documentación de cars-data.com da precios más altos para su propia API: 0,005 $ por búsqueda y 0,05 $ por ficha. Para saber cuál aplica, mirad la pestaña *Pricing* del actor antes de empezar. Con los precios altos, cada coche nuevo cuesta unos 5,5 céntimos de dólar. Además, todo lo consultado se guarda en la caché (las búsquedas 30 días y las medidas un año), así que **cada coche se paga una sola vez**.

**Topes de gasto**:
- En el backend, `LIMITE_POR_IP_HORA` (20) y `LIMITE_POR_DIA` (150) llamadas a Apify.
- En Apify, el plan gratuito se corta al llegar a los 5 $ del mes, así que no hay sorpresas.
- En un plan de pago, poned un límite de uso mensual en la parte de facturación de Apify.

**Condiciones de cars-data.com** ([API Terms](https://cars-data.com/en/api/terms)):
- **Atribución**: hay que mostrar un enlace visible «Datos de cars-data.com», y la calculadora ya lo hace.
- **Caché**: se puede guardar lo que los clientes consultan de verdad, pero no está permitido descargar el catálogo entero. Por eso el backend nunca hace consultas por su cuenta.

**Por comprobar con datos reales:** el backend lee la respuesta del actor de forma flexible, pero hasta las primeras consultas reales no se ha podido ver su formato exacto. Si con algún modelo de la lista no encuentra la versión correcta, se queda en «Medidas aproximadas», nunca en las medidas de otro coche. El emparejamiento está en `server/medidas.js` (`elegirVariante`).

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

**Sin Google Drive**: deja `folderId` y `apiKey` vacíos, copia las fotos en `public/assets/portfolio/` y lístalas en `public/assets/portfolio/galeria.json`:

```json
[{ "src": "assets/portfolio/golf-interior.jpg", "titulo": "VW Golf · interior", "categoria": "Interior" }]
```

Mientras no haya fotos, el portafolio muestra huecos con el logo y el texto «Muy pronto».

### Otras fotos

- **Portada**: copia la foto en `public/assets/img/` y pon `imagenPortada: 'assets/img/portada.jpg'` en `config.js` (se oscurece automáticamente para que el texto se lea).
- **Quiénes somos**: `imagenNosotros: 'assets/img/equipo.jpg'`.

---

## Pendientes

- [ ] Cuenta de Apify y publicación en Render (ver «Publicar en Render»).
- [ ] Revisar las primeras medidas oficiales (que cada modelo de la lista encuentre su versión) y el precio real por consulta en Apify.
- [ ] Precios de los extras (`precios.js`).
- [ ] Fotos: portafolio (Drive), portada y «Quiénes somos».
- [ ] Revisar los textos provisionales: «Quiénes somos» (`nosotros.html`) y lo que incluye cada servicio (`precios.js`).
- [ ] Datos del titular en `privacidad.html` (nombre, NIF, domicilio).
- [ ] Activar FormSubmit tras publicar (ver arriba).
- [ ] Teléfono, Instagram y zona de servicio en `config.js`, si se quieren mostrar.
- [ ] Correo con dominio propio, cuando exista.
- [ ] Con el dominio definitivo: poner la URL completa en `og:image` y en el bloque `application/ld+json` de `index.html` (para que se vea bien al compartir el enlace), y añadirlo a `ORIGENES_PERMITIDOS`.

## Pruebas

```bash
npm test
```

Comprueba:
- **Precios**: la fórmula de tallas con los ejemplos del documento (Fiat 500 → S, Golf → M, Serie 3 → M, Passat → L, X5 → XL), que interior + exterior + tapicería = tabla *Total*, los extras y la lista de coches.
- **Backend**, con Apify simulado:
  - la lectura de medidas en distintos formatos, descartando el ancho con retrovisores;
  - la elección de la versión por marca, modelo, carrocería y años;
  - la caché: un coche se paga una sola vez, y dos peticiones simultáneas generan una sola llamada;
  - los topes por IP y por día;
  - las rutas HTTP y CORS.

## Estructura

```
public/                 ← la web (lo que se publica)
  index.html · nosotros.html · privacidad.html
  assets/
    css/styles.css
    img/        logo.svg, monograma.svg, wordmark.svg (vectorizados del logo), favicons, og-image.png
    js/
      config.js         ← configuración
      data/precios.js   ← tabla de precios
      data/coches.js    ← lista rápida de coches
      pricing.js        ← fórmula y cálculo (sin dependencias del navegador)
      main.js · servicios.js · calculadora.js · reservas.js · mailer.js · galeria.js
    portfolio/galeria.json
server/                 ← backend (Node + Express)
  index.js     ← arranque y variables de entorno
  app.js       ← rutas /api
  servicio.js  ← caché, topes de gasto y llamadas a Apify
  apify.js     ← cliente del actor de cars-data.com
  medidas.js   ← lectura de medidas y elección de la versión
  almacen.js   ← caché en Key Value (Redis) o en memoria
tests/   pricing.test.js · servidor.test.js
render.yaml · .env.example
```

### API del backend

| Ruta | Devuelve |
| --- | --- |
| `GET /api/salud` | `{ ok, medidas }`: si el backend está despierto y tiene token de Apify |
| `GET /api/coches/buscar?q=seat leon` | Versiones del catálogo completo (una por generación y carrocería) |
| `GET /api/coches/medidas/:id` | Medidas oficiales (mm) de una versión |
| `GET /api/coches/medidas?marca=Seat&modelo=León&desde=2020` | Medidas oficiales de un modelo de la lista rápida |
