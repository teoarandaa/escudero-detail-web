# Escudero Detail · Web

Web de **Escudero Detail** hecha con **Next.js** (React y TypeScript). Un solo proyecto contiene las páginas, el portafolio con Google Drive y la API que busca las medidas de cada coche para la calculadora (auto-data.net a través de Apify).

| Página | Secciones |
| --- | --- |
| `/` (principal) | Portada → **Servicios** (tarjetas con el precio «desde») → **Calculadora** → **Reservas** |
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

Sin variables de entorno la web funciona entera: la calculadora da el precio con la talla por confirmar y el portafolio sale de `galeria.json`. Para probar la búsqueda de medidas o Google Drive, copia `.env.example` como `.env.local` y rellena lo que necesites.

## Publicar en Render

El archivo `render.yaml` es un *Blueprint*: Render crea todo de una vez.

| Pieza | Qué es |
| --- | --- |
| `escudero-detail` | La web en Next.js: páginas, portafolio, API de medidas y envío de reservas. Guarda los secretos (Apify, Drive, Resend). |
| `escudero-detail-cache` | Key Value (compatible con Redis): la caché de medidas sobrevive a los reinicios. |

1. **Cuenta de Apify** (mejor a nombre del negocio): regístrate en <https://apify.com> con el plan gratuito, que incluye 5 $ de uso al mes sin tarjeta. Copia el token en *Settings → API & Integrations → Personal API tokens*.
2. **Render**: *New → Blueprint*, conecta este repositorio de GitHub y acepta. Render pedirá cuatro valores (se pueden dejar vacíos y rellenarlos más tarde en *Environment*):
   - `APIFY_TOKEN`: pega el token.
   - `RESEND_API_KEY`: la clave de Resend (ver «Reservas por correo»).
   - `DRIVE_FOLDER_ID` y `DRIVE_API_KEY`: los de «Fotos desde Google Drive».
3. **Dominio propio** (cuando lo tengáis): añádelo en *Settings → Custom Domains* y crea la variable `URL_WEB` con la dirección completa (p. ej. `https://escuderodetail.com`). Sirve para que la imagen se vea bien al compartir el enlace.
4. Haz una reserva de prueba (ver «Reservas por correo»).

Cada vez que se sube un cambio a GitHub, Render vuelve a publicar la web sola.

**Plan gratuito (el elegido por ahora).** Si nadie entra en 15 minutos, Render duerme la web y la siguiente visita tarda **alrededor de un minuto** en cargar. Antes, con la web estática, solo se dormía el backend de medidas; ahora la web y la API son el mismo servicio y se duerme todo. Cada cuenta de Render tiene 750 horas gratis al mes para los servicios gratuitos, suficiente para uno encendido todo el mes; si se acaban, Render los suspende hasta el mes siguiente. Si la espera llega a molestar, el plan **Starter** (unos 7 $ al mes) no se duerme nunca: cambia `plan: free` por `plan: starter` en `render.yaml`, o hazlo en el panel (*Settings → Instance Type*). El Key Value puede seguir en plan gratuito.

**Otro hosting**: funciona en cualquier sitio que ejecute Node.js 20.9+ (`npm run build` y `npm start`), como Vercel o un VPS. Fuera de Render, si no hay Redis, la caché va en memoria y se pierde al reiniciar.

---

## Dónde se cambia cada cosa

| Quiero cambiar… | Archivo |
| --- | --- |
| Correo, teléfono, Instagram, zona, envío de correos, fotos de portada y de «Quiénes somos» | `lib/config.ts` |
| Precios, tallas, niveles de suciedad, servicios y **extras** | `lib/datos/precios.ts` |
| Textos de portada | `components/inicio/Portada.tsx` |
| Textos de servicios, calculadora y reservas | `components/inicio/Servicios.tsx`, `Calculadora.tsx`, `Reservas.tsx` |
| Texto de «Quiénes somos» | `app/nosotros/page.tsx` |
| Aviso legal y privacidad | `app/privacidad/page.tsx` |
| Título y descripción para Google | `app/layout.tsx` |
| Colores y diseño | `app/globals.css` (variables al principio) |
| Token de Apify, clave de Resend, Google Drive, topes de búsquedas, dominio | Variables de entorno en Render (ver `.env.example`) |

Los secretos (token de Apify, clave de Resend, clave de Google Drive) **no** van en el código: solo en las variables de entorno de Render. El servidor los usa y nunca llegan al navegador.

### Precios

`lib/datos/precios.ts` es una copia de la **Tabla de precios Escudero Detail** (interior, exterior y tapicería por talla y nivel). La limpieza integral es la suma de las tres zonas, igual que la tabla *Total*. Las tarjetas de servicios y la calculadora salen de este archivo: si cambias un número, cambia en toda la web. La tabla completa no se muestra en la web; el cliente ve su precio en la calculadora.

- **Precio «desde»** de las tarjetas: el de la talla S con suciedad de **uso normal** (`NIVEL_DESDE`).
- **Mantenimiento mensual**: por ahora se ofrece en persona, así que no sale en la calculadora (`soloEnPersona: true`). Sus precios siguen en el archivo: al quitar esa línea vuelve a aparecer.

### Extras (pendiente)

Los extras (pelo de mascota y pulido de faros) aparecen como **«Precio a consultar»** y no suman al total. Cuando tengáis el precio, en `precios.ts`:

```ts
precio: 20,                 // mismo precio para todas las tallas
precio: [15, 20, 25, 30],   // o un precio por talla [S, M, L, XL]
```

---

## Calculadora

1. **Tu coche**: el cliente escribe **marca** (con sugerencias), **modelo** y **año**, y pulsa **«Buscar medidas»**. La búsqueda tarda de 1 a 3 minutos y va en segundo plano: mientras, puede seguir con los pasos. Al terminar elige su **versión** (generación y carrocería, p. ej. «Leon IV Sportstourer · Familiar») y el precio pasa a ser el de su talla.
   - Mientras no hay versión elegida (sin buscar, buscando, no encontrado o sin elegir), la calculadora muestra el precio de la talla S a la XL (por ejemplo, integral con uso normal: 155–255 €). La reserva llega con «Talla: Por confirmar», el coche escrito y el motivo, para que calculéis la talla a mano.
2. **Servicio**: interior, exterior y/o tapicería (las tres = integral).
3. **Estado**: uso normal, uso intenso / sucio y muy sucio. «Muy sucio» avisa de que se presupuesta con fotos. El mantenimiento mensual no sale aquí (ver «Precios»).
4. **Extras**.

La talla se calcula con la fórmula del documento: **I = L × A × (1 + 0,25 × (H − 1,45))**, con S < 7,4 ≤ M < 8,72 ≤ L < 9,7 ≤ XL.

El botón **«Reservar con estos datos»** lleva al formulario de reservas con el presupuesto adjunto, y el presupuesto completo (coche, talla, medidas, desglose y precio) llega en el correo.

### Medidas: Car Data Scraper (auto-data.net) en Apify

Las medidas salen de **auto-data.net** a través del actor de Apify [mrbridge/car-data-scraper](https://apify.com/mrbridge/car-data-scraper). La web no guarda ninguna lista de coches propia: solo lo que los clientes buscan.

- **Cómo busca**: la web arranca el actor con `models: ["Marca Modelo"]`, `yearMin` y `yearMax` = año del coche y un máximo de motorizaciones (`APIFY_MAX_FILAS`, 20). El navegador pregunta cada 4 segundos cómo va. El actor devuelve una fila por motorización; la web las agrupa por generación y carrocería y usa la mediana de largo, ancho (sin retrovisores, el de la fórmula) y alto.
- **Nombres**: auto-data.net usa los nombres en inglés y sin versión. La web quita acentos («León» → «Leon»), traduce «Serie 3» → «3 Series» y «Clase A» → «A-class», y si no encuentra el modelo prueba quitando palabras del final («Leon ST» → «Leon»), hasta 3 intentos. Los intentos fallidos tardan unos segundos y casi no cuestan.
- **Marcas**: la lista de sugerencias es la del formulario del actor (392 marcas), leída de Apify y guardada 7 días.
- **Caché** (Key Value): las medidas de cada modelo se guardan **un año** y sirven para otros años de la misma generación (buscar un Leon de 2022 después de uno de 2020 no vuelve a pagar). Un modelo que no existe se recuerda 7 días.
- Dos clientes que buscan lo mismo a la vez comparten la misma ejecución.

**Tiempo.** Cada búsqueda nueva tarda **de 1 a 3 minutos** (pruebas reales: Seat Leon 2020, 62–75 s; Seat Ibiza 2018, 100 s; Volkswagen Golf 2020, 153 s). Lo que ya está en caché responde al momento. Si una ejecución llega a su tiempo máximo (`APIFY_TIMEOUT_SEG`, 240 s), el actor entrega lo que lleva.

**Coste** (*pay per event*): unos **0,005 $ por motorización** encontrada más 0,00005 $ por ejecución. Con el tope de 20 motorizaciones, una búsqueda cuesta como mucho unos **0,10 $** (pruebas reales: 0,05–0,12 $ por modelo; un nombre que no existe, prácticamente 0). Con los 5 $ al mes del plan gratuito de Apify salen unas **50–100 búsquedas nuevas al mes**; las repetidas salen de la caché gratis.

**Topes de gasto**:
- En la web: `LIMITE_POR_IP_HORA` (5), `LIMITE_POR_DIA` (15) y `LIMITE_POR_MES` (60) búsquedas nuevas. Al llegar al tope, la calculadora sigue funcionando con la talla por confirmar.
- Por ejecución: Apify la corta al llegar a `APIFY_MAX_USD_BUSQUEDA` (0,15 $).
- En Apify, el plan gratuito se corta al llegar a los 5 $ del mes.

**Límites conocidos del actor**: el orden de las filas no se puede elegir, así que con el tope de 20 motorizaciones un modelo con muchas versiones puede salir sin alguna carrocería (en la prueba del Mercedes-Benz A-class 2019 solo salió el sedán). Subir `APIFY_MAX_FILAS` mejora la cobertura pero encarece cada búsqueda. Si el cliente no ve su versión, no elige ninguna y la talla se calcula a mano.

---

## Reservas por correo (Resend)

El formulario manda la solicitud al servidor de la propia web (`/api/reservas`), y el servidor la envía por correo con **Resend** (<https://resend.com>). Es rápido (unos segundos), gratis hasta 3.000 correos al mes y 100 al día, y la clave nunca llega al navegador.

### Ponerlo en marcha (sin dominio propio)

1. **Cuenta de Resend con el correo del negocio**: regístrate en <https://resend.com> con `escuderodetail@gmail.com`. Es importante: mientras no verifiquéis un dominio, Resend solo deja enviar correos **a la dirección con la que se creó la cuenta**, así que tiene que ser la que recibe las reservas.
2. **Clave de API**: en Resend, *API Keys → Create API Key*, con permiso **Sending access**. Cópiala (empieza por `re_`): solo se muestra una vez.
3. **Render**: en el servicio `escudero-detail` → *Environment*, añade `RESEND_API_KEY` con la clave y guarda con *Save, rebuild, and deploy*. Si todavía no habéis creado el Blueprint, Render la pedirá al crearlo.
4. **Prueba**: haz una reserva desde la web publicada. En unos segundos llega a `escuderodetail@gmail.com` un correo «Nueva solicitud de reserva» con todos los datos, enviado desde `onboarding@resend.dev`. La primera vez, míralo en spam y márcalo como «No es spam». Al darle a «Responder», contestas directamente al cliente.

Para comprobar que la clave está puesta, abre `/api/salud` en la web: debe decir `"reservas":true`.

### Con dominio propio (cuando lo tengáis)

1. En Resend, *Domains → Add Domain* y escribe el dominio (p. ej. `escuderodetail.com`). Resend da unos registros DNS que hay que crear donde comprasteis el dominio. Cuando los detecta, el dominio pasa a **Verified**.
2. En Render, añade `RESERVAS_DE` = `Escudero Detail <reservas@escuderodetail.com>` (cualquier dirección de vuestro dominio) y vuelve a publicar.
3. Desde entonces:
   - las reservas salen desde vuestro dominio, con mejor entrega y menos riesgo de spam;
   - el cliente recibe la **confirmación automática** (texto en `correo.respuestaAutomatica` de `lib/config.ts`; déjalo vacío para no enviarla). Es un texto fijo: no repite lo que escribió el cliente, para que nadie pueda usar el formulario para enviar spam;
   - podéis recibir las reservas en otra dirección con la variable `RESERVAS_PARA`.

### Límites y protección

- Plan gratuito de Resend: 3.000 correos al mes y 100 al día. Cada reserva es 1 correo (2 con la confirmación).
- Topes de la web: `RESERVAS_LIMITE_IP_HORA` (5 por hora desde una misma conexión) y `RESERVAS_LIMITE_DIA` (40 al día). Al superarlos, el cliente ve un mensaje con vuestro correo.
- Si el cliente reenvía exactamente la misma solicitud, Resend no la manda dos veces.
- Si el envío tarda, a los 8 segundos el formulario avisa, y a los 30 se rinde y ofrece escribir por correo. Nunca se queda atascado en «Enviando…».

### Si no llegan las reservas

- **El formulario dice «No hemos podido enviar…»**: mira *Logs* del servicio en Render, donde aparece una línea `[reservas]` con el motivo.
  - «Falta RESEND_API_KEY», o `/api/salud` dice `"reservas":false`: falta la clave en *Environment*.
  - «You can only send testing emails to your own email address»: la cuenta de Resend no está a nombre de `escuderodetail@gmail.com`, o `RESERVAS_PARA` apunta a otra dirección. Verificad un dominio o usad una cuenta con ese correo.
- **Dice «Solicitud enviada» pero no llega nada**: mira en spam. En Resend → *Emails* aparece cada envío con su estado.

### Otras opciones

`correo.proveedor` en `lib/config.ts` admite también:
- `'formsubmit'`: sin registro, pero a veces tarda o no responde. La primera solicitud no llega: FormSubmit manda un correo para activar el formulario («Activate Form»).
- `'web3forms'`: clave gratis de <https://web3forms.com> en `web3formsAccessKey`. 250 envíos al mes, sin confirmación al cliente.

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
- [ ] Vigilar el gasto de Apify el primer mes (*Billing* en la consola de Apify) y ajustar `APIFY_MAX_FILAS` y los topes de búsquedas.
- [ ] Precios de los extras (`lib/datos/precios.ts`).
- [ ] Fotos: portafolio (Drive), portada y «Quiénes somos».
- [ ] Revisar los textos provisionales: «Quiénes somos» (`app/nosotros/page.tsx`) y lo que incluye cada servicio (`lib/datos/precios.ts`).
- [ ] Datos del titular en `app/privacidad/page.tsx` (nombre, NIF, domicilio).
- [ ] Cuenta de Resend con `escuderodetail@gmail.com` y `RESEND_API_KEY` en Render (ver «Reservas por correo»).
- [ ] Teléfono, Instagram y zona de servicio en `lib/config.ts`, si se quieren mostrar.
- [ ] Correo con dominio propio, cuando exista.
- [ ] Decidir cómo ofrecer el **mantenimiento mensual** en la web (ahora solo en persona).
- [ ] Con el dominio definitivo: variable `URL_WEB` en Render, y verificar el dominio en Resend con `RESERVAS_DE` (confirmación al cliente).

## Pruebas

```bash
npm test
```

```bash
npm run typecheck
```

`npm test` (Vitest) comprueba:
- **Precios**: la fórmula de tallas con coches medidos en auto-data.net (Ibiza → S, Golf → M, Leon Sportstourer → M, Serie 3 larga → L), que interior + exterior + tapicería = tabla *Total*, los precios «desde» (uso normal), que el mantenimiento mensual no sale en la calculadora, el rango de precios con la talla por confirmar y los extras.
- **API de medidas**, con Apify simulado:
  - la lectura de las filas del actor y su agrupación en versiones (generación + carrocería, mediana de medidas, filtro por año);
  - las marcas (acentos, alias como «VW») y los nombres de modelo que se prueban («León ST» → «Leon ST», «Leon»; «Serie 3» → «3 Series»);
  - la búsqueda en dos pasos (arrancar y preguntar), sin preguntar a Apify más de una vez cada pocos segundos;
  - la caché: un modelo se paga una sola vez y sirve para otros años de la misma generación; dos búsquedas simultáneas comparten la ejecución;
  - los topes por IP, por día y por mes, y los fallos de Apify;
  - las rutas `/api` (respuestas, errores y caché).
- **Reservas**, con Resend simulado:
  - la validación de los datos del formulario;
  - el correo al negocio (todos los datos, HTML escapado, respuesta directa al cliente) y la confirmación al cliente solo con dominio propio;
  - los topes por conexión y por día, y la ruta `/api/reservas`;
  - el formulario: nunca se queda en «Enviando…» y explica cada tipo de error.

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
  api/                      ← API de la web (route handlers)
    salud/ · reservas/ · coches/buscar/ · coches/marcas/
components/
  Cabecera.tsx · Pie.tsx · AnimacionesEntrada.tsx …
  inicio/                   ← Portada, Servicios, Calculadora, Reservas
  nosotros/                 ← Portafolio (galería y visor), FotoNosotros
lib/
  config.ts                 ← configuración
  datos/precios.ts          ← tabla de precios
  pricing.ts                ← fórmula y cálculo
  mailer.ts                 ← envío del formulario (a /api/reservas, FormSubmit o Web3Forms)
  server/                   ← solo se ejecuta en el servidor
    api.ts                  ← variables de entorno, respuestas y validación
    servicio.ts             ← búsquedas en segundo plano, caché y topes de gasto
    apify.ts                ← cliente del actor Car Data Scraper (Apify)
    medidas.ts              ← filas del actor → versiones, marcas y nombres de modelo
    almacen.ts              ← caché en Key Value (Redis) o en memoria
    drive.ts                ← lectura del portafolio en Google Drive
    reservas.ts             ← reservas: validación, topes y correos
    resend.ts               ← cliente de la API de Resend
    errores.ts              ← errores comunes de la API
public/assets/
  img/                      ← logo.svg, monograma.svg, wordmark.svg, favicons, og-image.png
  portfolio/galeria.json    ← portafolio sin Google Drive
tests/   precios.test.ts · medidas.test.ts · correo.test.ts · reservas.test.ts
iniciar.sh · render.yaml · .env.example · next.config.ts
```

### API de la web

Está en la misma web (`/api/...`), así que no hace falta configurar direcciones ni permisos entre dominios.

| Ruta | Devuelve |
| --- | --- |
| `GET /api/salud` | `{ ok, medidas, reservas }`: si la web responde y tiene token de Apify y clave de Resend |
| `POST /api/reservas` | Envía una solicitud del formulario por correo (Resend) |
| `GET /api/coches/marcas` | `{ marcas }`: las marcas que se pueden buscar |
| `POST /api/coches/buscar` con `{ marca, modelo, anio }` | Lo guardado o, si no hay nada, arranca la búsqueda en Apify: `{ estado: 'buscando' }` |
| `GET /api/coches/buscar?marca=Seat&modelo=Leon&anio=2020` | Cómo va: `buscando`, `listo` (con `versiones`: nombre, carrocería, años y medidas en mm), `no-encontrado`, `sin-anio` o `sin-busqueda`. No arranca búsquedas |
