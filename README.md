# Escudero Detail · Web

Web de **Escudero Detail** hecha con **Next.js** (React y TypeScript). Un solo proyecto contiene las páginas, el portafolio con Google Drive y la API que da a la calculadora las medidas oficiales de cada coche.

| Página | Secciones |
| --- | --- |
| `/` (principal) | Portada → **Servicios** (tarjetas y tabla de precios) → **Calculadora** → **Reservas** |
| `/nosotros` | **Quiénes somos** → **Portafolio** (galería desde Google Drive) |
| `/privacidad` | Aviso legal y privacidad (plantilla, faltan datos del titular) |

Estilo: negro, blanco y grises con detalles en dorado. Tipografías Cormorant Garamond (títulos) y Jost (texto), servidas por la propia web.

Las direcciones antiguas (`index.html`, `nosotros.html`, `privacidad.html`) redirigen a las nuevas.

---

## Ver la web en tu ordenador

Hace falta Node.js 20.9 o superior (<https://nodejs.org>, versión LTS). Desde la carpeta del proyecto:

```bash
./iniciar.sh
```

El script comprueba Node.js, instala las dependencias la primera vez, arranca la web en <http://localhost:3000> y abre el navegador. Los cambios en el código se ven al momento. Para pararla: `Ctrl+C`.

| Quiero… | Comando |
| --- | --- |
| Probar la versión final, igual que en Render | `./iniciar.sh produccion` |
| Usar otro puerto | `PUERTO=3001 ./iniciar.sh` |
| Que no abra el navegador | `./iniciar.sh --no-abrir` |
| Ver todas las opciones | `./iniciar.sh --help` |

Funciona en Mac y Linux. En Windows, ejecútalo desde Git Bash o WSL, o usa directamente `npm install` y `npm run dev`.

Sin variables de entorno la web funciona entera, con las medidas aproximadas de la lista propia y el portafolio de `galeria.json`. Para probar las medidas oficiales o Google Drive, copia `.env.example` como `.env.local` y rellena lo que necesites.

## Publicar en Render

El archivo `render.yaml` es un *Blueprint*: Render crea todo de una vez.

| Pieza | Qué es |
| --- | --- |
| `escudero-detail` | La web en Next.js: páginas, portafolio y API de medidas. Guarda los secretos (Apify, Drive). |
| `escudero-detail-cache` | Key Value (compatible con Redis): la caché de medidas sobrevive a los reinicios. |

1. **Cuenta de Apify** (mejor a nombre del negocio): regístrate en <https://apify.com> con el plan gratuito, que incluye 5 $ de uso al mes sin tarjeta. Copia el token en *Settings → API & Integrations → Personal API tokens*.
2. **Render**: *New → Blueprint*, conecta este repositorio de GitHub y acepta. Render pedirá tres valores:
   - `APIFY_TOKEN`: pega el token.
   - `DRIVE_FOLDER_ID` y `DRIVE_API_KEY`: los de «Fotos desde Google Drive». Se pueden dejar vacíos y rellenarlos más tarde en *Environment*.
3. **Dominio propio** (cuando lo tengáis): añádelo en *Settings → Custom Domains* y crea la variable `URL_WEB` con la dirección completa (p. ej. `https://escuderodetail.com`). Sirve para que la imagen se vea bien al compartir el enlace.
4. Haz una reserva de prueba para activar FormSubmit (ver «Reservas por correo»).

Cada vez que se sube un cambio a GitHub, Render vuelve a publicar la web sola.

**Plan gratuito (el elegido por ahora).** Si nadie entra en 15 minutos, Render duerme la web y la siguiente visita tarda **alrededor de un minuto** en cargar. Antes, con la web estática, solo se dormía el backend de medidas; ahora la web y la API son el mismo servicio y se duerme todo. Cada cuenta de Render tiene 750 horas gratis al mes para los servicios gratuitos, suficiente para uno encendido todo el mes; si se acaban, Render los suspende hasta el mes siguiente. Si la espera llega a molestar, el plan **Starter** (unos 7 $ al mes) no se duerme nunca: cambia `plan: free` por `plan: starter` en `render.yaml`, o hazlo en el panel (*Settings → Instance Type*). El Key Value puede seguir en plan gratuito.

**Otro hosting**: funciona en cualquier sitio que ejecute Node.js 20.9+ (`npm run build` y `npm start`), como Vercel o un VPS. Fuera de Render, si no hay Redis, la caché va en memoria y se pierde al reiniciar.

---

## Dónde se cambia cada cosa

| Quiero cambiar… | Archivo |
| --- | --- |
| Correo, teléfono, Instagram, zona, envío de correos, fotos de portada y de «Quiénes somos» | `lib/config.ts` |
| Precios, tallas, niveles de suciedad, servicios y **extras** | `lib/datos/precios.ts` |
| Lista rápida de coches (medidas aproximadas) | `lib/datos/coches.ts` |
| Textos de portada | `components/inicio/Portada.tsx` |
| Textos de servicios, calculadora y reservas | `components/inicio/Servicios.tsx`, `Calculadora.tsx`, `Reservas.tsx` |
| Texto de «Quiénes somos» | `app/nosotros/page.tsx` |
| Aviso legal y privacidad | `app/privacidad/page.tsx` |
| Título y descripción para Google | `app/layout.tsx` |
| Colores y diseño | `app/globals.css` (variables al principio) |
| Token de Apify, Google Drive, topes de gasto, dominio | Variables de entorno en Render (ver `.env.example`) |

Los secretos (token de Apify, clave de Google Drive) **no** van en el código: solo en las variables de entorno de Render. El servidor los usa y nunca llegan al navegador.

### Precios

`lib/datos/precios.ts` es una copia de la **Tabla de precios Escudero Detail** (interior, exterior y tapicería por talla y nivel). La limpieza integral es la suma de las tres zonas, igual que la tabla *Total*. Las tarjetas de servicios, la tabla de tarifas y la calculadora salen de este archivo: si cambias un número, cambia en toda la web.

### Extras (pendiente)

Los extras (pelo de mascota y pulido de faros) aparecen como **«Precio a consultar»** y no suman al total. Cuando tengáis el precio, en `precios.ts`:

```ts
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

- **Lista rápida** (`lib/datos/coches.ts`): las sugerencias del buscador y el primer precio salen de una lista propia, gratis e instantánea. Sus medidas son aproximadas.
- **Medidas oficiales**: al elegir un coche, la API de la web pide sus medidas a **cars-data.com** a través de su actor de Apify ([carsdatacom/car-specs-api](https://apify.com/carsdatacom/car-specs-api)). La ficha pasa a «Medidas oficiales» y, si cambia la talla, el precio se corrige solo. Se usa el ancho de carrocería **sin retrovisores**, que es el de la fórmula.
- **Base completa**: si el coche no está en la lista, el cliente puede buscarlo entre más de 100.000 versiones y elegir la suya.
- Si la API no responde, no encuentra el coche o se ha llegado a un tope, la calculadora sigue funcionando con la lista rápida («Medidas aproximadas»).

**Coste.** Apify cobra por consulta (*pay per event*): una búsqueda y una ficha por cada coche nuevo. La ficha de Apify anuncia desde 2,10 $ por 1.000 búsquedas, pero la documentación de cars-data.com da precios más altos para su propia API: 0,005 $ por búsqueda y 0,05 $ por ficha. Para saber cuál aplica, mirad la pestaña *Pricing* del actor antes de empezar. Con los precios altos, cada coche nuevo cuesta unos 5,5 céntimos de dólar. Además, todo lo consultado se guarda en la caché (las búsquedas 30 días y las medidas un año), así que **cada coche se paga una sola vez**.

**Topes de gasto**:
- En la web, `LIMITE_POR_IP_HORA` (20) y `LIMITE_POR_DIA` (150) llamadas a Apify.
- En Apify, el plan gratuito se corta al llegar a los 5 $ del mes, así que no hay sorpresas.
- En un plan de pago, poned un límite de uso mensual en la parte de facturación de Apify.

**Condiciones de cars-data.com** ([API Terms](https://cars-data.com/en/api/terms)):
- **Atribución**: hay que mostrar un enlace visible «Datos de cars-data.com», y la calculadora ya lo hace.
- **Caché**: se puede guardar lo que los clientes consultan de verdad, pero no está permitido descargar el catálogo entero. Por eso la web nunca hace consultas por su cuenta.

**Por comprobar con datos reales:** la API lee la respuesta del actor de forma flexible, pero hasta las primeras consultas reales no se ha podido ver su formato exacto. Si con algún modelo de la lista no encuentra la versión correcta, se queda en «Medidas aproximadas», nunca en las medidas de otro coche. El emparejamiento está en `lib/server/medidas.ts` (`elegirVariante`).

---

## Reservas por correo (sin abrir el programa de correo)

El formulario envía el correo **desde la propia web** mediante un servicio gratuito de formularios. Por defecto usa **FormSubmit**, que no necesita registro:

1. Publica la web.
2. Envía una solicitud de prueba desde la web publicada. La web dirá **«Las reservas online aún no están activadas»**: es lo normal la primera vez.
3. A `escuderodetail@gmail.com` llega un correo de FormSubmit con el botón **«Activate Form»**: púlsalo (mira en spam si no aparece).
4. Envía otra solicitud de prueba: ahora debe salir «Solicitud enviada». Desde ese momento, cada reserva llega a ese correo. Al responder, se responde directamente al cliente.
5. Opcional: FormSubmit te da un código aleatorio. Ponlo en `correo.destino` de `lib/config.ts` en lugar del correo para que no quede a la vista en el código de la web.

El cliente recibe además una confirmación automática (texto en `correo.respuestaAutomatica`; déjalo vacío para no enviarla).

**Si FormSubmit va lento o no responde** (a veces tarda o se cuelga): a los 8 segundos el formulario avisa de que está tardando, y a los 30 se rinde y le ofrece al cliente escribir por correo. Nunca se queda atascado en «Enviando…». Si pasa a menudo, cambia a Web3Forms.

**Alternativa: Web3Forms** (250 envíos/mes gratis). Crea una clave en <https://web3forms.com> con el correo de destino, y en `lib/config.ts` pon `proveedor: 'web3forms'` y la clave en `web3formsAccessKey`.

**Si cambia el correo** (p. ej. a uno con dominio propio): cambia `negocio.email` (el que se muestra) y `correo.destino`, y repite la activación. Con Web3Forms, crea una clave nueva con el correo nuevo.

---

## Fotos desde Google Drive (portafolio automático)

La web lee una carpeta **pública** de Google Drive y muestra sus fotos. Al subir una foto a la carpeta, aparece sola en la web en **10 minutos como mucho**. El servidor lee la carpeta y entrega la página ya hecha, así que la galería carga rápido y la clave no aparece en la página.

**La carpeta puede ser de cualquier cuenta de Google** (por ejemplo, la cuenta del negocio). La web no inicia sesión en ninguna cuenta ni usa contraseñas: solo lee la carpeta porque está compartida con «cualquier persona con el enlace». Quien lleve la cuenta del negocio hace los pasos 1 a 3 y pasa el **ID de la carpeta**. La clave del paso 4 puede crearla esa misma cuenta (recomendado) o cualquier otra, porque solo sirve para leer archivos públicos. Para subir fotos basta con tener acceso a la carpeta desde esa cuenta (o como editor); las fotos nuevas heredan el permiso público de la carpeta.

1. **Carpeta**: en el Google Drive de la cuenta del negocio, crea una carpeta (p. ej. «Portafolio web»). Opcional: crea subcarpetas como «Interior», «Exterior» o «Tapicería»; se convierten en **filtros** en la web.
2. **Compartir**: botón *Compartir* → *Acceso general* → **«Cualquier persona con el enlace» · Lector**.
3. **ID de la carpeta**: abre la carpeta; en la dirección `https://drive.google.com/drive/folders/XXXXXXXX`, el ID es `XXXXXXXX`.
4. **Clave de API** (gratis), en <https://console.cloud.google.com>:
   1. Crea un proyecto.
   2. *APIs y servicios* → *Biblioteca* → activa **Google Drive API**.
   3. *Credenciales* → *Crear credenciales* → **Clave de API**.
   4. Restringe la clave: *Restricciones de API* → **Google Drive API**. En *Restricciones de aplicaciones* deja **Ninguna**: la clave la usa el servidor de Render, no el navegador, así que una restricción por «Sitios web» la bloquearía.
5. En Render (*escudero-detail → Environment*): `DRIVE_FOLDER_ID` = el ID y `DRIVE_API_KEY` = la clave.

**Pies de foto**: en Drive, clic derecho sobre la foto → *Información del archivo* → **Descripción**. Si no tiene descripción, se usa el nombre del archivo (salvo nombres de cámara como `IMG_1234`).

**Sin Google Drive**: deja las dos variables vacías, copia las fotos en `public/assets/portfolio/` y lístalas en `public/assets/portfolio/galeria.json`:

```json
[{ "src": "/assets/portfolio/golf-interior.jpg", "titulo": "VW Golf · interior", "categoria": "Interior" }]
```

Mientras no haya fotos, el portafolio muestra huecos con el logo y el texto «Muy pronto».

### Otras fotos

- **Portada**: copia la foto en `public/assets/img/` y pon `imagenPortada: '/assets/img/portada.jpg'` en `lib/config.ts` (se oscurece automáticamente para que el texto se lea).
- **Quiénes somos**: `imagenNosotros: '/assets/img/equipo.jpg'`.

---

## Pendientes

- [ ] Cuenta de Apify y publicación en Render (ver «Publicar en Render»), en plan gratuito.
- [ ] Revisar las primeras medidas oficiales (que cada modelo de la lista encuentre su versión) y el precio real por consulta en Apify.
- [ ] Precios de los extras (`lib/datos/precios.ts`).
- [ ] Fotos: portafolio (Drive), portada y «Quiénes somos».
- [ ] Revisar los textos provisionales: «Quiénes somos» (`app/nosotros/page.tsx`) y lo que incluye cada servicio (`lib/datos/precios.ts`).
- [ ] Datos del titular en `app/privacidad/page.tsx` (nombre, NIF, domicilio).
- [ ] Activar FormSubmit tras publicar (ver arriba).
- [ ] Teléfono, Instagram y zona de servicio en `lib/config.ts`, si se quieren mostrar.
- [ ] Correo con dominio propio, cuando exista.
- [ ] Con el dominio definitivo: variable `URL_WEB` en Render.

## Pruebas

```bash
npm test
```

```bash
npm run typecheck
```

`npm test` (Vitest) comprueba:
- **Precios**: la fórmula de tallas con los ejemplos del documento (Fiat 500 → S, Golf → M, Serie 3 → M, Passat → L, X5 → XL), que interior + exterior + tapicería = tabla *Total*, los extras y el buscador de la lista de coches.
- **API de medidas**, con Apify simulado:
  - la lectura de medidas en distintos formatos, descartando el ancho con retrovisores;
  - la elección de la versión por marca, modelo, carrocería y años;
  - la caché: un coche se paga una sola vez, y dos peticiones simultáneas generan una sola llamada;
  - los topes por IP y por día;
  - las rutas `/api` (respuestas, errores y caché).

`npm run typecheck` revisa los tipos de TypeScript de todo el proyecto.

## Estructura

```
app/                        ← páginas y rutas (Next.js, App Router)
  layout.tsx                ← plantilla común: tipografías, título, iconos
  page.tsx                  ← página principal
  nosotros/page.tsx         ← quiénes somos + portafolio
  privacidad/page.tsx       ← aviso legal
  not-found.tsx             ← página 404
  globals.css               ← estilos
  api/                      ← API de medidas (route handlers)
    salud/ · coches/buscar/ · coches/medidas/ · coches/medidas/[id]/
components/
  Cabecera.tsx · Pie.tsx · AnimacionesEntrada.tsx …
  inicio/                   ← Portada, Servicios, Calculadora, Reservas
  nosotros/                 ← Portafolio (galería y visor), FotoNosotros
lib/
  config.ts                 ← configuración
  datos/precios.ts          ← tabla de precios
  datos/coches.ts           ← lista rápida de coches
  pricing.ts                ← fórmula y cálculo
  catalogo.ts               ← buscador de la lista rápida
  mailer.ts                 ← envío de reservas (FormSubmit / Web3Forms)
  server/                   ← solo se ejecuta en el servidor
    api.ts                  ← variables de entorno, respuestas y validación
    servicio.ts             ← caché, topes de gasto y llamadas a Apify
    apify.ts                ← cliente del actor de cars-data.com
    medidas.ts              ← lectura de medidas y elección de la versión
    almacen.ts              ← caché en Key Value (Redis) o en memoria
    drive.ts                ← lectura del portafolio en Google Drive
public/assets/
  img/                      ← logo.svg, monograma.svg, wordmark.svg, favicons, og-image.png
  portfolio/galeria.json    ← portafolio sin Google Drive
tests/   precios.test.ts · medidas.test.ts · correo.test.ts
iniciar.sh · render.yaml · .env.example · next.config.ts
```

### API de medidas

Está en la misma web (`/api/...`), así que no hace falta configurar direcciones ni permisos entre dominios.

| Ruta | Devuelve |
| --- | --- |
| `GET /api/salud` | `{ ok, medidas }`: si la web responde y tiene token de Apify |
| `GET /api/coches/buscar?q=seat leon` | Versiones del catálogo completo (una por generación y carrocería) |
| `GET /api/coches/medidas/:id` | Medidas oficiales (mm) de una versión |
| `GET /api/coches/medidas?marca=Seat&modelo=León&desde=2020` | Medidas oficiales de un modelo de la lista rápida |
