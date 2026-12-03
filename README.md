# API de préstamo de equipos

Express y Sequelize con PostgreSQL. Incluye el backend de **HU2 Inventario** y **HU4 Aprobación y entrega**. Producto representa el modelo del catálogo; Equipo representa una unidad física. Las rutas de autenticación, catálogo y solicitudes existentes se conservan. No se modificó el frontend ni se desplegó esta rama.

## Ejecutar

Requiere Node.js 22 o posterior y PostgreSQL.

```sh
npm ci
cp .env.example .env
# Completar .env con una base propia y un JWT_SECRET local.
npm run migrate:hu2
npm run dev
```

Para generar tu secreto local: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. No compartas el resultado ni lo subas al repositorio.

**Antes de desplegar HU2, el responsable de la base debe ejecutar `npm run migrate:hu2` con las variables privadas del entorno correspondiente.** No se ejecutó contra Neon. La migración agrega columnas y el estado `de_baja`, amplía la longitud de imagen y crea un índice único normalizado de marca/modelo. Es repetible y conserva los registros. Si hay marcas/modelos duplicados previos, debe resolverlos el responsable: la migración falla en vez de borrarlos.

La migración HU2 no usa `force`, `DROP` ni `TRUNCATE`. El seed sigue usando `sync({ alter: true })`: no lo ejecutes contra la base de producción sin respaldo.

### Variables de entorno

| Variable | Obligatoria | Uso |
|---|---|---|
| `DATABASE_URL` | sí | Cadena de conexión PostgreSQL (Neon en la nube, local en desarrollo). |
| `JWT_SECRET` | sí | Secreto para firmar tokens. Uno distinto por entorno; nunca en el repositorio. |
| `DATABASE_SSL` | no | SSL activo salvo `false` (solo para PostgreSQL local sin TLS). |
| `PORT` | no | Puerto (3000 por defecto; Render lo asigna solo). |
| `NODE_ENV` | no | `production` en Render. `development` en local habilita el código de recuperación visible (`codigoDesarrollo`). |
| `CORS_ORIGINS` | en producción | Orígenes del front separados por comas, p. ej. `https://mi-front.vercel.app,http://localhost:5173`. Admite `https://*.vercel.app` para vistas previas. Sin definir solo se aceptan `localhost`/`127.0.0.1` en los puertos 5173 y 4173 de Vite. |
| `DB_SYNC_ALTER` | no | `true`/`false`: si el arranque ejecuta `sync({ alter: true })`. Sin definir: activo en desarrollo y **apagado con `NODE_ENV=production`** (en producción el esquema se actualiza con `npm run migrate:hu4`, que incluye HU1 y HU2). |

### Despliegue en Render

- Build Command: `npm ci` · Start Command: `npm start` · Node 22 o posterior (`engines` en `package.json`).
- Variables: `DATABASE_URL`, `JWT_SECRET`, `NODE_ENV=production`, `CORS_ORIGINS` con el dominio de Vercel (y `DATABASE_SSL=true` u omitida).
- Antes del primer despliegue con HU1–HU4: respaldo de la base y `npm run migrate:hu4` con la `DATABASE_URL` de producción.
- Si la base no responde al iniciar, el proceso termina con código 1 (el despliegue falla en vez de quedar sin puerto). `GET /health` responde `{ "db": "conectada" }` o 503 `{ "db": "error" }`, sin detalles internos.
- Rutas inexistentes responden 404 en JSON y cualquier error, incluido un JSON malformado (400), responde `{ success: false, message }`.

## HU1 Registro de cuentas

`POST /auth/registro` valida lo mismo que `RegisterPage.jsx` y `RegistroEncargado.jsx` del front. Acepta los nombres de campo del front (`nombres`, `contrasena`, `confirmar`/`confirmarContrasena`) o los del API (`nombre`, `password`).

| Rol | Correo | Campos obligatorios | Estado inicial |
|---|---|---|---|
| `estudiante` | `@aloe.ulima.edu.pe` | nombres, apellidos, `carrera` (Ingeniería Civil, Electrónica, Industrial o de Sistemas), `ciclo` 1–10 | `activo` |
| `encargado` | `@ulima.edu.pe` | nombres, apellidos, `almacen` (Almacén H-102, Almacén N-005, Laboratorio de Electrónica H-210), `anexo` de 4 dígitos | `pendiente` (login 403 hasta aprobarlo) |
| `profesor` | `@ulima.edu.pe` | nombres, apellidos | `activo` (sin pantalla en el front; se conserva por compatibilidad) |

- Contraseña: mínimo 8 caracteres, una mayúscula y un número (máximo 72 bytes, límite de bcrypt).
- El correo se guarda en minúsculas y se compara sin distinguir mayúsculas: un correo repetido da **409** con `errores.correo`.
- Errores de validación: **400** `{ success:false, message, errores: { campo: mensaje } }`.
- Las respuestas de registro, login y perfil incluyen `apellidos`, `carrera`, `ciclo`, `celular`, `almacen` y `anexo` (`null` si no aplican) y nunca la contraseña.
- Las columnas nuevas son opcionales en la tabla: las cuentas creadas antes de HU1 siguen iniciando sesión. El login no aplica reglas de formato.

### Cuenta (HU1)

| Ruta | Qué hace | Errores |
|---|---|---|
| `GET /auth/perfil` | Datos de la propia cuenta (vista pública) | 401 sin token |
| `PUT /auth/perfil` | Edición parcial. Todos: `nombres` (o `nombre`), `apellidos`, `correo` (dominio del rol). Estudiante: `carrera`, `ciclo`, `celular` (9 dígitos empezando en 9; `""` lo borra). Encargado: `almacen`, `anexo` | 400 campo inválido, ajeno al rol (`rol`, `estado`, `password`, `almacen` para estudiante…) o cuerpo vacío; **409** correo de otra cuenta |
| `PUT /auth/password` | `{ actual, nueva, confirmar? }`; `nueva` cumple las reglas de registro y es distinta de `actual` | 400 con `errores.actual` / `errores.nueva` / `errores.confirmar` |
| `PUT /usuarios/:id/aprobar` | (encargado) Activa a un encargado **pendiente** | 400 id no entero positivo, 404 no existe, **409** no es encargado o ya está activo |
| `POST /auth/recuperar` | `{ correo }` (`@aloe.ulima.edu.pe` o `@ulima.edu.pe`). Genera un código de 6 dígitos válido 15 min. Responde igual exista o no la cuenta | 400 correo no institucional |
| `POST /auth/recuperar/confirmar` | `{ correo, codigo, nueva, confirmar? }` cambia la contraseña y anula el código | 400 código inválido, usado, vencido o tras 5 intentos fallidos |

**Recuperación sin correo real:** el código **solo** viaja en la respuesta (`codigoDesarrollo`) cuando `NODE_ENV=development`; en cualquier otro entorno no se devuelve y, al no haber envío de correo, la recuperación no puede completarse. Para probarla en local agrega `NODE_ENV=development` a tu `.env` (no al `.env.example`). En la base solo se guarda el hash SHA-256 del código.

Las respuestas de cuenta (registro, login, perfil, aprobar) nunca incluyen `password`, `deudaPendiente` ni las columnas `recuperacion*`. `GET /usuarios` (solo encargado) excluye `password` y `recuperacion*`.

Migración aditiva e idempotente: `npm run migrate:hu1` (también se ejecuta dentro de `migrate:hu2` y `migrate:hu4`). Pruebas: `HU1_TEST_DATABASE_URL=<base local *_test> npm run test:hu1`; sin esa variable, la parte de integración se omite.

## Rutas HU2

Las escrituras requieren `Authorization: Bearer TOKEN` con rol `encargado`. Las rutas del catálogo siguen siendo públicas.

| Método | Ruta | Acceso y resultado |
| --- | --- | --- |
| GET | `/productos` | Público, conserva `{data, meta}` y lista modelos con unidades activas |
| GET | `/productos/:id` | Público, ficha con unidades, fotos, accesorios y condiciones |
| GET | `/productos/inventario` | Encargado, incluye modelos sin unidades, `{data, meta}` |
| POST | `/productos` | Encargado, crea modelo y devuelve 201 |
| PUT | `/productos/:id` | Encargado, edición parcial de ficha |
| DELETE | `/productos/:id` | Encargado, eliminación lógica, conserva historial |
| GET | `/productos/:id/condiciones` | Público, consulta condiciones |
| PUT | `/productos/:id/condiciones` | Encargado, edición parcial de condiciones |
| POST | `/productos/:id/unidades` | Encargado, registra unidad disponible y devuelve 201 |
| GET | `/equipos` | Con sesión, conserva la respuesta de lista de unidades |
| GET | `/equipos/:id` | Con sesión, consulta unidad |
| POST | `/equipos` | Encargado, ruta previa compatible; usar productoId para unidades del catálogo |
| PUT | `/equipos/:id` | Encargado, ubicación, observaciones y código sin historial de préstamos |
| PUT | `/equipos/:id/estado` | Encargado, estado y motivo obligatorio |
| DELETE | `/equipos/:id` | Encargado, baja definitiva con motivo en el JSON; no borra la unidad |

Inventario: `?q=INV-OSC&categoria=medicion&estado=disponible&disponibilidad=libres&orden=az&page=1&limit=8`.
Categorías: robotica, medicion, audiovisual, computo, redes y fisica. Orden admite disponibles, az, za y categoria. `/equipos` admite q, categoria, estado y productoId. Los contadores de producto distinguen `total` (todas las unidades), `activas` (sin bajas) y `libres` (disponibles). `estado` filtra el inventario por existencia de una unidad en ese estado.

### Contrato de producto

Alta requiere nombre, marca, modelo y categoria. Admite codigo (opcional, se genera si falta), descripcion, imagen, fotos y accesorios. Las fotos son rutas locales o URLs HTTP(S), hasta ocho; no se suben archivos ni base64. Accesorios es una lista de textos. Si se envía fotos, su primera entrada actualiza imagen para mantener compatibilidad con HU3. Marca/modelo son únicos entre productos no eliminados, ignorando espacios exteriores y mayúsculas.

Las condiciones se editan en su endpoint: `duracionMax` es entero de 1 a 365 o null; `requiereAutorizacion` y `admiteRenovacion` son booleanos; `penalizacion` admite cero y hasta dos decimales. El límite se lee desde el producto en las solicitudes existentes de HU3. Autorización y renovación quedan disponibles para que HU4/HU5 las consuman; esta rama no reimplementa sus flujos.

Unidad nueva requiere codigo y ubicacion, admite observaciones. En el alta anidada, nombre/categoria/descripcion se obtienen del producto. productoId no cambia después. Un código con historial de préstamos no se renombra. Para registros antiguos sin producto se conserva el alta independiente con nombre obligatorio.

### Estados y compromisos

Se conserva la nomenclatura del API: `disponible`, `prestado`, `mantenimiento`, `de_baja`.

Correspondencia con las etiquetas del front (`Inventario.jsx`, `FichaPublica.jsx`). El API **no** acepta las etiquetas (400): el front debe traducirlas.

| Front | API | Cuenta en `activas` | Cuenta en `libres` (contador de disponibles) |
|---|---|---|---|
| Disponible | `disponible` | sí | sí |
| Prestada | `prestado` | sí | no |
| Mantenimiento | `mantenimiento` | sí | no |
| De baja | `de_baja` | no | no |

`total` cuenta todas las unidades. Una unidad aprobada pero aún no entregada sigue en `disponible` (igual que en el front, que la marca Prestada al entregar); la disponibilidad por fechas la controla HU4. El catálogo público muestra productos con al menos una unidad activa; `disponibilidad=libres` exige al menos una libre. Un producto eliminado responde 404 en ficha y condiciones, desaparece del catálogo y del inventario y no admite solicitudes.

- Disponible pasa a mantenimiento o de_baja.
- Mantenimiento pasa a disponible o de_baja.
- Prestado se administra por el flujo de préstamos, no mediante cambio manual.
- De_baja es definitivo.

Cada transición manual registra motivo, estado anterior, estado nuevo y fecha en historialEstados. Se rechaza retirar una unidad con préstamos/solicitudes asignados o que sea necesaria para compromisos pendientes del modelo. Eliminar un producto exige que no haya préstamos activos o pendientes ni unidades prestadas; las unidades se dan de baja y los préstamos históricos permanecen.

Las escrituras HU2 usan transacciones, bloquean primero el producto y después sus unidades. **HU4 utiliza ya ese mismo orden de bloqueo. HU5 deberá conservarlo al implementar daños, penalidades y renovación.** Solo se mantiene una devolución básica transaccional para compatibilidad con la ruta anterior. No existe tabla de reservas en este API: la protección de compromisos utiliza los registros `prestamos` pendientes/activos disponibles actualmente, no datos del localStorage del frontend.

Errores: 400 validación, 401 sin sesión, 403 rol incorrecto, 404 inexistente, 409 duplicado/compromiso/transición incompatible y 500 error interno. Las validaciones de formulario incluyen `errores` por campo cuando corresponde. No se devuelven consultas ni cadenas de conexión.

## HU3 Catálogo y solicitudes

**Catálogo** `GET /productos` (público): `q`, `categoria` (lista separada por comas), `disponibilidad` (`todas` | `libres`), **`duracion`** (`7` | `15` | `sin-limite`, por defecto `sin-limite`), `orden` (`disponibles` | `az` | `za` | `categoria`), `page`, `limit` (8 por defecto, máx. 50). Respuesta `{ data, meta }`; cada producto trae `total`, `activas` y `libres`. `duracion=7` deja solo productos con `duracionMax` de hasta 7 días: los que no tienen límite (`null`) quedan fuera, igual que en `Catalogo.jsx`. Otro valor da 400.

**Solicitud** `POST /prestamos`: además de producto y fechas, `curso` (texto obligatorio, máx. 200; el front envía uno de su lista) y `motivo` (mínimo 20 caracteres sin contar espacios de los extremos, máx. 2000). Se guardan sin espacios sobrantes.

**Mis solicitudes** `GET /prestamos` (el estudiante ve solo las suyas; el encargado, todas), más recientes primero:

| Parámetros | Respuesta |
|---|---|
| ninguno | arreglo (forma original) |
| `estado` | arreglo filtrado |
| `page` y/o `limit` (10 por defecto, máx. 50), con o sin `estado` | `{ data, meta: { total, page, limit, totalPages }, contadores: { pendiente, aprobado, activo, rechazado, devuelto } }` |

Estados del API frente a las pestañas del front: Enviada = `pendiente`, Aprobada = `aprobado`, Entregada = `activo`, Devuelta = `devuelto`, Rechazada = `rechazado`. Cada solicitud trae `motivoRechazo` / `motivoAprobacion` y la unidad asignada. Retirar (`DELETE /prestamos/:id/retirar`) solo mientras está `pendiente`. Parámetros desconocidos o valores fuera de rango dan 400.

Pruebas: `HU3_TEST_DATABASE_URL=<base local *_test> npm run test:hu3`.

## Pruebas

```sh
npm test
```

Sin configuración de base de prueba se ejecutan las validaciones y se omite explícitamente la integración HTTP. Para ejecutar todo, usa una base **local aislada con nombre terminado en `_test`**, nunca la base de Neon del grupo.

Ejemplo reproducible con Docker (puerto limitado a la PC y contraseña descartable de prueba):

```sh
docker run -d --rm --name pw-hu2-test -p 127.0.0.1:55432:5432 -e POSTGRES_USER=hu2 -e POSTGRES_PASSWORD=hu2_local_test -e POSTGRES_DB=hu2_test postgres:16
# Esperar a que PostgreSQL esté listo.
HU2_TEST_DATABASE_URL=postgresql://hu2:hu2_local_test@127.0.0.1:55432/hu2_test npm run test:hu2
docker stop pw-hu2-test
```

Las pruebas rechazan hosts remotos y nombres de base que no terminen en `_test`. Crean un esquema previo de HU2 si no existe, ejecutan la migración dos veces, conservan un registro anterior y llaman a Express por HTTP real. Cubren JWT/roles, CRUD, fotos, condiciones, bajas, historial, SQL parametrizado, filtros, paginación y duplicados/retiros concurrentes. La base de prueba conserva sus fixtures hasta eliminar el contenedor.

Resultado de la batería HU2 verificado localmente: **21 pruebas aprobadas, cero omitidas**, con PostgreSQL 16 temporal. También se revisó la sintaxis JavaScript. Quedan pendientes la migración/despliegue del entorno del grupo, la conexión del frontend y la integración concurrente completa con HU4/HU5. No hay script de build: es JavaScript ejecutado directamente con Node.

`src/test/InventarioHU2.http` contiene ejemplos manuales. Usa un token real de encargado en tu entorno de pruebas; los ejemplos no crean cuentas ni almacenan credenciales.

## Organización

- routes: contrato HTTP y permisos.
- controllers: validación de entradas y respuestas.
- repositories: consultas Sequelize, reglas de integridad y transacciones.
- models: tablas y relaciones.
- utils: validaciones y capacidad de inventario.
- migrations: evolución controlada del esquema.
- test: validaciones y HTTP con PostgreSQL real.

Se utilizó Codex como asistente para implementar y revisar HU2 y preparar pruebas. El prompt solicitó solo el backend de inventario sobre el código existente, en commits pequeños. Para la declaración individual, completar el modelo mostrado en la interfaz, los prompts utilizados y la revisión propia. Antes de sustentar, revisar las validaciones, el índice marca/modelo, la eliminación lógica y las transacciones de cambio de estado.


## HU4 Aprobación y entrega

Esta rama parte de `feat/hu2-inventario`: contiene 35 commits propios de HU4 con autor Elrosh874. Los commits anteriores de HU2 conservan su autor FerCM14. Si HU2 todavía no está en main, revisa HU4 inicialmente contra la rama HU2 o fusiona primero el PR de HU2. No cambies los autores ni vuelvas a incluirlos como trabajo nuevo de HU4.

Solo backend. No se conectó el frontend, no se desplegó en Vercel y no se migró Neon.

### Esquema y migración

```sh
npm run migrate:hu4
```

Este comando ejecuta primero la migración HU2 y después HU4. Agrega el estado `aprobado`, código de préstamo, autor/fecha/motivo de aprobación, fecha y autor de entrega, accesorios y observaciones, copia JSON de la constancia y `fechaDevolucionReal`. Agrega `usuarios.deudaPendiente` como saldo compartido; HU5 deberá actualizarlo al registrar o regularizar penalidades. El cliente no puede asignar ese saldo en una decisión de HU4.

La migración es aditiva y repetible. A los registros antiguos activos o devueltos les asigna un código si falta, pero **no inventa fecha de entrega, accesorios ni constancia**. Una constancia antigua no documentada responde 404. La fecha pactada que el código anterior sobrescribió al devolver no se puede reconstruir automáticamente.

Antes del despliegue, el responsable de la base debe ejecutar la migración con las variables privadas del entorno y revisar la integración. No ejecutar las pruebas contra la base compartida.

### Estados y rutas

El flujo nuevo es `pendiente → aprobado → activo → devuelto`. Alternativamente `pendiente → rechazado`. La aprobación reserva una unidad para las fechas solicitadas, pero no la marca físicamente prestada; esa operación corresponde a la entrega.

| Método | Ruta | Acceso y respuesta |
| --- | --- | --- |
| GET | `/prestamos/bandeja` | Encargado, `{data, meta, contadores}` |
| GET | `/prestamos/:id/unidades-disponibles` | Encargado, unidades con código y ubicación; solo pendientes |
| PUT | `/prestamos/:id/aprobar` | Encargado, equipoId, motivoAprobacion opcional y autorizacionVerificada si corresponde |
| PUT | `/prestamos/:id/rechazar` | Encargado, motivoRechazo obligatorio; detalle obligatorio para Otro |
| PUT | `/prestamos/:id/reprogramar` | Encargado, fechaInicio y fechaDevolucion; solo pendientes |
| PUT | `/prestamos/:id/entrega` | Encargado, fechaEntrega, accesoriosEntregados y observacionesEntrega |
| PUT | `/prestamos/:id/devolucion` | Encargado, fechaDevolucionReal opcional; solo activos (ver sección H4) |
| GET | `/prestamos/:id/constancia` | Encargado o propietario habilitado, antes y después de devolver |
| GET | `/prestamos/vigentes` | Encargado, `{data, meta, resumen}`; solo activos |

Todas requieren JWT. El encargado se vuelve a comprobar contra la base, no solo contra el rol del token. Para la constancia se comprueba además el propietario. Los resultados de escritura devuelven el préstamo persistido; errores usan `{success:false,message,errores?}` con 400/401/403/404/409/500. `errores` permite mostrar la validación junto al campo correspondiente.

Bandeja admite `q`, `estado`, `productoId`, `equipoId`, `categoria`, `desde`, `hasta`, `page` y `limit`. Estado admite pendiente, aprobado, activo, rechazado, devuelto o todos. El rango filtra solicitudes que se cruzan con esas fechas, no solo las creadas dentro del periodo. La búsqueda incluye código de préstamo, código de producto o unidad, estudiante, curso y motivo. Los contadores respetan los filtros excepto estado.

Vigentes admite los mismos filtros y `vencimiento=todos|hoy|vencidos|proximos`. Clasifica según la fecha pactada y el día actual en America/Lima. Su resumen incluye total, vencidos, hoy, proximos y sinFecha. La respuesta identifica cada fila como vencido, vence_hoy, en_curso o sin_fecha. Page parte de 1; limit va de 1 a 50.

### Contrato de entrega y constancia

`fechaInicio` y `fechaDevolucion` representan días planificados, enviados por HU3 como AAAA-MM-DD. `fechaEntrega` debe llevar hora ISO y zona, por ejemplo `2026-12-02T10:30:00-05:00`. El frontend puede convertir su datetime-local con `new Date(valor).toISOString()`. La entrega no puede ser futura ni quedar fuera de los días aprobados.

`accesoriosEntregados` es una lista de `{nombre,entregado}` con un booleano por cada accesorio actual del modelo, incluso cuando uno no se entrega. Se rechazan duplicados, accesorios ajenos y listas incompletas. `observacionesEntrega` es texto opcional. No hay cargas de archivos.

La constancia JSON almacena código, estudiante, encargado, producto, unidad y ubicación, fechas, accesorios, estado inicial y penalidad diaria configurada. Es una copia de la información de la entrega: cambiar después un perfil, un producto o la fecha pactada no altera el documento ya emitido. No almacena contraseñas ni saldo del usuario. El frontend podrá reutilizar su componente de constancia o generar su PDF a partir de esta respuesta; esta rama no implementa un servicio de archivos PDF.

`PUT /prestamos/:id/estado` se conserva como adaptador de las operaciones anteriores:

- `estado: aprobado` usa la validación de aprobación y requiere equipoId.
- `estado: rechazado` requiere motivoRechazo.
- `estado: activo` registra la entrega y exige que el préstamo **ya esté aprobado**, además de los datos reales de entrega. **Dejó de aprobar implícitamente un pendiente.** Actualizar el frontend HU4 para realizar las dos operaciones explícitas.
- `estado: devuelto` conserva la devolución básica previa, ahora en una transacción. No sobrescribe fechaDevolucion: guarda fechaDevolucionReal, admite ese campo ISO opcional y conserva la constancia.

Retirar o eliminar solo es posible para pendientes. El propietario retira su solicitud y el encargado puede quitar una pendiente; no se borran préstamos resueltos ni constancias. Los listados anteriores de `/prestamos` conservan su respuesta de lista para que HU3 pueda mostrar también aprobado y motivoRechazo.

### Integridad e integración pendiente

Las decisiones bloquean primero producto, después unidades en orden de id, préstamo y solicitante. Se comprueban de nuevo estado, cuenta, saldo, condiciones y disponibilidad bajo la transacción. Los préstamos aprobados/activos son compromisos; los pendientes todavía no garantizan una asignación. Se utiliza siempre el vencimiento actual del registro, por lo que los cambios de fecha de una renovación también afectan la disponibilidad. Un activo vencido sigue ocupando su unidad hasta que se registre la devolución. Mantenimiento y de_baja no son elegibles.

La entrega exige la unidad físicamente disponible y comprueba otra vez los compromisos. Préstamo, unidad e información de constancia se guardan dentro de la misma transacción. HU2 respeta el estado aprobado al retirar capacidad o eliminar productos.

No se implementaron daños, faltantes, cálculo/cobro de penalidades, renovación ni gestión del saldo: corresponden a HU5. Tampoco hay entidad de reservas en este API. HU5 debe utilizar el mismo protocolo de bloqueo para mantener esta garantía al integrarse; no basta con hacer dos updates independientes.

### Pruebas HU4

```sh
npm run test:hu4
```

Sin HU4_TEST_DATABASE_URL se ejecutan las pruebas puras y se omite explícitamente la prueba HTTP. Para toda la integración usa PostgreSQL local aislado, con nombre de base terminado en `_test`. Las pruebas rechazan destinos remotos.

Ejemplo con Docker, para Git Bash:

```sh
docker run -d --rm --name pw-hu4-test -p 127.0.0.1:55434:5432 -e POSTGRES_USER=hu4 -e POSTGRES_PASSWORD=hu4_local_test -e POSTGRES_DB=hu4_test postgres:16
# Esperar a que PostgreSQL esté listo antes de ejecutar pruebas.
HU4_TEST_DATABASE_URL=postgresql://hu4:hu4_local_test@127.0.0.1:55434/hu4_test npm run test:hu4
# Regresión HU2 + HU4, con bases independientes dentro del contenedor temporal.
docker exec pw-hu4-test createdb -U hu4 hu2_test
HU2_TEST_DATABASE_URL=postgresql://hu4:hu4_local_test@127.0.0.1:55434/hu2_test HU4_TEST_DATABASE_URL=postgresql://hu4:hu4_local_test@127.0.0.1:55434/hu4_test npm test
docker stop pw-hu4-test
```

Resultado ejecutado: **49 pruebas aprobadas, cero fallos y cero omitidas**: 21 de HU2 y 28 de HU4. Incluyen migración de esquema previo e idempotencia, roles/cuenta actual, deuda sobrevenida, motivo visible, rango y renovación, autorización, entrega y rollback, constancia tras devolución, filtros y cuatro carreras concurrentes. Las pruebas HU4 usan Express y Sequelize con PostgreSQL real, sin reemplazar el repositorio por datos en memoria. Una prueba de fallo inyecta un hook antes de persistir para comprobar el rollback de ambos registros.

`src/test/AprobacionEntregaHU4.http` contiene ejemplos para el grupo. Cambiar tokens, ids y fechas antes de ejecutarlos. Quedan pendientes la migración del entorno compartido, el despliegue, la conexión del frontend y la integración completa de HU5. No se probaron los ejemplos manuales contra el API público.

Se utilizó Codex para implementar HU4 sobre el código existente y preparar las pruebas. El prompt pidió código sencillo, sin comentarios decorativos y commits pequeños; para la declaración individual se debe indicar el modelo mostrado en la interfaz, los prompts y la revisión realizada por el estudiante. No se presentan estas pruebas locales como evidencia de despliegue en la nube.

## H4 Gestión de estados de préstamos

Esta sección resume el contrato de estados para integrar el frontend. Complementa la sección HU4 anterior.

### Transiciones

```
pendiente ──aprobar──▶ aprobado ──entrega──▶ activo ──devolución──▶ devuelto
    │
    ├──rechazar──▶ rechazado
    └──retirar (estudiante) / eliminar (encargado) ──▶ se borra el registro
```

| Acción | Ruta específica | Equivalente en `PUT /prestamos/:id/estado` | Desde | Hacia | Rol |
| --- | --- | --- | --- | --- | --- |
| Solicitar | `POST /prestamos` | — | — | pendiente | estudiante, profesor |
| Retirar | `DELETE /prestamos/:id/retirar` | — | pendiente | (borrado) | dueño de la solicitud |
| Aprobar | `PUT /prestamos/:id/aprobar` | `{ "estado": "aprobado", ... }` | pendiente | aprobado | encargado activo |
| Rechazar | `PUT /prestamos/:id/rechazar` | `{ "estado": "rechazado", ... }` | pendiente | rechazado | encargado activo |
| Reprogramar | `PUT /prestamos/:id/reprogramar` | — | pendiente | pendiente | encargado activo |
| Entregar | `PUT /prestamos/:id/entrega` | `{ "estado": "activo", ... }` | aprobado | activo | encargado activo |
| Devolver | `PUT /prestamos/:id/devolucion` | `{ "estado": "devuelto", ... }` | activo | devuelto | encargado activo |
| Eliminar | `DELETE /prestamos/:id` | — | pendiente | (borrado) | encargado activo |

`/estado` se mantiene por compatibilidad: valida el mismo body que la ruta específica y llama a la misma operación. Para el frontend se recomiendan las rutas específicas, una por operación del `PrestamoContext`.

### Filtro por categoría (bandeja y vigentes)

`GET /prestamos/bandeja` y `GET /prestamos/vigentes` aceptan `categoria`, con los mismos valores que el inventario (HU2): `robotica`, `medicion`, `audiovisual`, `computo`, `redes` o `fisica`. Se ignoran mayúsculas y espacios exteriores. `todas` o vacío no filtra. Un valor distinto responde 400 "Categoría inválida.".

- El filtro se aplica a la categoría del producto del préstamo, también en `contadores` (bandeja) y en `resumen` (vigentes).
- Cada fila devuelve `producto.categoria`, para que el frontend la muestre sin otra consulta.
- Los préstamos antiguos creados solo con `equipoId` y sin producto no coinciden con ninguna categoría.

Ejemplo: `GET /prestamos/bandeja?estado=pendiente&categoria=robotica&page=1&limit=7`.

### Bodies

| Operación | Campos | Notas |
| --- | --- | --- |
| Solicitar | `productoId` o `equipoId` (entero positivo), `fechaInicio`, `fechaDevolucion` (AAAA-MM-DD), `curso?`, `motivo?` | Si se envían ambos ids, manda `equipoId` |
| Aprobar | `equipoId` (obligatorio), `motivoAprobacion?`, `autorizacionVerificada?` (booleano) | La unidad sale de `GET /prestamos/:id/unidades-disponibles` |
| Rechazar | `motivoRechazo` (obligatorio), `detalle` (obligatorio si el motivo es "Otro") | Se guarda como `motivo: detalle` |
| Reprogramar | `fechaInicio`, `fechaDevolucion` (AAAA-MM-DD) | |
| Entregar | `fechaEntrega` (ISO con zona), `accesoriosEntregados: [{ nombre, entregado }]`, `observacionesEntrega?` | Un elemento por cada accesorio del producto |
| Devolver | `fechaDevolucionReal?` (ISO con zona) | Sin body o sin fecha usa la hora actual |

Campos no previstos en el body (por ejemplo, `motivoRechazo` al aprobar) responden 400.

### Validaciones al solicitar (`POST /prestamos`)

1. 400: falta `productoId`/`equipoId` o `fechaInicio`; falta `curso` o el `motivo` tiene menos de 20 caracteres (HU3, `errores.curso` / `errores.motivo`; se valida antes de buscar el producto); un id no es entero positivo (el mensaje nombra el campo); fechas inválidas, en el pasado o por encima de `duracionMax`.
2. 404: el producto o el equipo no existe.
3. 409: la cuenta del solicitante no está activa o tiene `deudaPendiente` distinta de 0.
4. 409: no hay ninguna unidad libre en **todo** el rango pedido. Se usa el mismo cálculo que la aprobación (`unidadesDisponibles`): cuentan como compromisos los préstamos aprobados y activos, y un activo vencido sigue ocupando su unidad. Una solicitud pendiente no reserva unidades.

La aprobación vuelve a comprobar todo dentro de una transacción con bloqueos, porque entre la solicitud y la decisión pueden cambiar la deuda o la disponibilidad.

### Errores

Todas las rutas de préstamos responden errores con `{ success: false, message, errores? }`.

| Código | Cuándo |
| --- | --- |
| 400 | Body o id con formato inválido, campo desconocido, estado inválido, fechas fuera de regla, accesorios incompletos, falta la autorización verificada |
| 401 | Sin token o token vencido |
| 403 | Rol sin permiso, encargado no activo, solicitud o constancia ajena |
| 404 | El préstamo, producto o equipo no existe (o la solicitud fue retirada) |
| 409 | Transición fuera de orden (por ejemplo, aprobar algo ya resuelto), solicitante con deuda o no habilitado, unidad no libre en el rango |

### Mapeo con el frontend (`PROYECTO-PROGRAMACION-WEB`)

El frontend todavía guarda los datos en localStorage. Al conectarlo:

| Frontend | API |
| --- | --- |
| Solicitud `Enviada` | `pendiente` |
| Solicitud `Aprobada` + préstamo `Pendiente de entrega` | `aprobado` |
| Solicitud `Entregada` + préstamo `Entregado` | `activo` |
| Solicitud `Devuelta` + préstamo `Devuelto` | `devuelto` |
| Solicitud `Rechazada` | `rechazado` |
| Solicitud `Retirada` (se conserva) | La API borra el registro; el front debe quitarla de la lista |
| Código de solicitud (`SOL-…`) y de préstamo | `id` numérico; `codigo` (`PRE-AAAA-NNNN`) se asigna al aprobar |
| Unidad por código (`OSC-042`) | `equipoId` numérico; el código está en `equipo.codigo` |
| Filtros de la bandeja (`filtroEquipo`, `filtroCategoria`, `fechaDesde`/`fechaHasta`, búsqueda, 7 por página) | `productoId`, `categoria`, `desde`/`hasta`, `q`, `page` y `limit=7` |
| Formulario: `equipoId: producto.id`, `inicio`, `devolucion` | `productoId`, `fechaInicio`, `fechaDevolucion` (el `equipoId` del front es el id del producto) |
| `fechaEntrega` de `datetime-local` (sin zona) | Enviar `new Date(valor).toISOString()` |
| Entrega `{ accesorios, observaciones }` | `{ accesoriosEntregados, observacionesEntrega }` |

Pendiente en el backend (HU5): renovación, y en la devolución daños, faltantes, penalidad, deuda, retrasos y envío de la unidad a mantenimiento. Hoy la devolución solo registra `fechaDevolucionReal` y la unidad vuelve a `disponible`.

### Pruebas H4

Con bases locales aisladas `*_test` en 127.0.0.1 (ver "Pruebas HU4"): `npm run test:hu4` da 30/30 y `npm test` (HU2 + HU4) da 51/51. Incluyen la validación del filtro `categoria` y su efecto en bandeja, contadores y vigentes.
