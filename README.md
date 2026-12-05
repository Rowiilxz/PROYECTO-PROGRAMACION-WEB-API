# API de préstamo de equipos

API REST con Node.js, Express y Sequelize sobre PostgreSQL. Cubre **HU1 Cuenta y acceso**, **HU2 Inventario**, **HU3 Catálogo y solicitud** y **HU4 Aprobación y entrega**. Lo consume el frontend [PROYECTO-PROGRAMACION-WEB](https://github.com/FerCM14/PROYECTO-PROGRAMACION-WEB).

| Pieza | URL |
|---|---|
| API REST (Render) | https://proyecto-programacion-web-api-02nz.onrender.com |
| Estado del API | https://proyecto-programacion-web-api-02nz.onrender.com/health |
| Aplicativo web (Vercel) | https://proyecto-programacion-web-xi.vercel.app |
| Base de datos | PostgreSQL en Neon (`neondb`) |

En el plan gratuito de Render, la primera petición tras un periodo sin uso puede tardar unos 50 segundos.

## Ejecución local

Requiere Node.js 22 o posterior y PostgreSQL.

```sh
npm ci
cp .env.example .env      # completar DATABASE_URL y JWT_SECRET
npm run migrate:hu4       # migraciones HU1, HU2 y HU4 (aditivas y repetibles)
npm run dev
```

Para generar un secreto local: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. No lo compartas ni lo subas al repositorio.

### Variables de entorno

| Variable | Obligatoria | Uso |
|---|---|---|
| `DATABASE_URL` | sí | Cadena de conexión PostgreSQL (Neon en la nube, local en desarrollo). |
| `JWT_SECRET` | sí | Secreto para firmar tokens. Uno distinto por entorno; nunca en el repositorio. |
| `DATABASE_SSL` | no | SSL activo salvo `false` (solo para PostgreSQL local sin TLS). |
| `PORT` | no | Puerto (3000 por defecto; Render lo asigna). |
| `NODE_ENV` | no | `production` en Render. `development` en local devuelve el código de recuperación de contraseña en la respuesta. |
| `CORS_ORIGINS` | en producción | Orígenes del front separados por comas, por ejemplo `https://mi-front.vercel.app,http://localhost:5173`. Admite `https://*.vercel.app`. Sin definir solo se aceptan los puertos locales 5173 y 4173 de Vite. |
| `DB_SYNC_ALTER` | no | `true`/`false`: si el arranque ejecuta `sync({ alter: true })`. Sin definir: activo en desarrollo y apagado con `NODE_ENV=production`, donde el esquema se actualiza con `npm run migrate:hu4`. |

### Despliegue en Render

- Build Command `npm ci` · Start Command `npm start` · Node 22 o posterior.
- Variables: `DATABASE_URL`, `JWT_SECRET`, `NODE_ENV=production` y `CORS_ORIGINS` con el dominio de Vercel.
- Ante un cambio de esquema: respaldo de la base y `npm run migrate:hu4` con la `DATABASE_URL` de producción. Las migraciones no usan `force`, `DROP` ni `TRUNCATE`; el seed sí usa `sync({ alter: true })`, por lo que no debe ejecutarse contra producción sin respaldo.
- Si la base no responde al iniciar, el proceso termina con código 1. `GET /health` responde `{ "db": "conectada" }` o 503 `{ "db": "error" }`.

## Organización

| Carpeta | Responsabilidad |
|---|---|
| `src/routes` | Contrato HTTP y permisos por rol |
| `src/controllers` | Validación de entradas y armado de respuestas |
| `src/repositories` | Consultas Sequelize, reglas de integridad y transacciones (`RepositoryBase.js` para el CRUD común) |
| `src/models` | Modelos `Usuario`, `Producto`, `Equipo` y `Prestamo`, y sus asociaciones en `relaciones.js` |
| `src/config` | Conexión (`database.js`), CORS y variables de entorno |
| `src/data` | Listas fijas (`catalogos.js`): categorías, carreras, ciclos, almacenes, ubicaciones, cursos, motivos de rechazo y lugar de recojo |
| `src/utils` | Validaciones, disponibilidad por rango y constancia |
| `src/migrations` | Evolución controlada del esquema (`hu1.js`, `hu2.js`, `hu4.js`) |
| `src/test` | Pruebas automatizadas y ejemplos `.http` |

`GET /catalogos` (público) devuelve esas listas fijas; el front las carga al iniciar y no las tiene escritas en su código. Las validaciones del API usan las mismas listas.

**Producto** es el modelo del catálogo (nombre, marca, fotos, accesorios y condiciones) y **Equipo** es cada unidad física, con su código y ubicación.

Todas las respuestas de error tienen la forma `{ success: false, message, errores? }`, donde `errores` indica el mensaje por campo:

| Código | Cuándo |
|---|---|
| 400 | Body, id o parámetro inválido, campo desconocido, fechas fuera de regla |
| 401 | Sin token o token vencido |
| 403 | Rol sin permiso, encargado no activo, recurso ajeno |
| 404 | Recurso inexistente o ruta no encontrada |
| 409 | Duplicado, transición fuera de orden, unidad no libre, solicitante con deuda o no habilitado |
| 500 | Error interno (sin detalles en la respuesta) |

## HU1 Cuenta y acceso

| Método | Ruta | Acceso y resultado |
|---|---|---|
| POST | `/auth/registro` | Público. Crea estudiante (`@aloe.ulima.edu.pe`, carrera y ciclo 1–10) o encargado (`@ulima.edu.pe`, almacén y anexo). El encargado queda `pendiente` |
| POST | `/auth/login` | Público. Devuelve el token JWT; un encargado pendiente recibe 403 |
| GET / PUT | `/auth/perfil` | Con sesión. Consulta o edición parcial de la propia cuenta, según el rol |
| PUT | `/auth/password` | Con sesión. `{ actual, nueva, confirmar? }` |
| POST | `/auth/recuperar` y `/auth/recuperar/confirmar` | Público. Código de 6 dígitos válido 15 minutos y máximo 5 intentos |
| GET | `/usuarios` | Encargado. Lista de cuentas |
| PUT | `/usuarios/:id/aprobar` | Encargado. Activa a un encargado pendiente |
| DELETE | `/usuarios/:id` | Encargado. Elimina una cuenta (no la propia) |

- **Contraseña:** mínimo 8 caracteres, con una mayúscula y un número. Se guarda con bcrypt.
- **Correo:** se guarda en minúsculas. Uno repetido responde 409.
- **Datos sensibles:** las respuestas nunca incluyen la contraseña ni los datos de recuperación.
- **Recuperación:** no hay envío de correo. El código solo viaja en la respuesta (`codigoDesarrollo`) con `NODE_ENV=development`, y en la base se guarda únicamente su hash.

## HU2 Inventario

| Método | Ruta | Acceso y resultado |
|---|---|---|
| GET | `/productos` | Público. Catálogo `{ data, meta }` con contadores `total`, `activas` y `libres` |
| GET | `/productos/:id` | Público. Ficha con unidades, fotos, accesorios y condiciones |
| GET | `/productos/inventario` | Encargado. Incluye modelos sin unidades |
| POST / PUT / DELETE | `/productos[/:id]` | Encargado. Alta (201), edición parcial y eliminación lógica que conserva el historial |
| GET / PUT | `/productos/:id/condiciones` | `duracionMax` (1–365 o null), `requiereAutorizacion`, `admiteRenovacion` y `penalizacion` |
| POST | `/productos/:id/unidades` | Encargado. Registra una unidad con código, ubicación y observaciones |
| GET | `/equipos[/:id]` | Con sesión. Unidades, filtrables por `q`, `categoria`, `estado` y `productoId` |
| PUT | `/equipos/:id` | Encargado. Ubicación, observaciones y código si no tiene préstamos |
| PUT | `/equipos/:id/estado` | Encargado. Cambio de estado con motivo obligatorio |
| DELETE | `/equipos/:id` | Encargado. Baja definitiva con motivo; la unidad no se borra |

- **Producto:** requiere nombre, marca, modelo y categoría (`robotica`, `medicion`, `audiovisual`, `computo`, `redes` o `fisica`). Admite hasta ocho fotos como URL y una lista de accesorios. Marca y modelo son únicos entre los productos no eliminados.
- **Estados de la unidad:** `disponible`, `prestado`, `mantenimiento` y `de_baja`. Transiciones manuales:
  - disponible pasa a mantenimiento o a baja;
  - mantenimiento pasa a disponible o a baja;
  - `prestado` solo lo cambia el flujo de préstamos;
  - la baja es definitiva.

  Cada cambio queda en `historialEstados`, con su motivo y fecha.
- **Integridad:** no se puede retirar una unidad que tiene préstamos asignados o que es necesaria para compromisos ya aprobados. Las escrituras usan transacciones que bloquean primero el producto y después sus unidades.

## HU3 Catálogo y solicitud

- **Catálogo** `GET /productos`. Parámetros:
  - `q` (búsqueda) y `categoria` (lista separada por comas);
  - `disponibilidad=todas|libres`;
  - `duracion=7|15|sin-limite`;
  - `orden=disponibles|az|za|categoria`;
  - `page` y `limit` (8 por defecto, máximo 50).

  Solo lista productos con al menos una unidad activa.
- **Solicitud** `POST /prestamos` (estudiante): `productoId`, `fechaInicio`, `fechaDevolucion` (AAAA-MM-DD), `curso` y `motivo` (mínimo 20 caracteres). Responde:
  - 400 si hay fechas en el pasado o se supera `duracionMax`;
  - 409 si la cuenta no está activa, tiene deuda o no hay ninguna unidad libre en todo el rango.
- **Mis solicitudes** `GET /prestamos`: el estudiante ve solo las suyas, las más recientes primero. Con `page` y `limit` responde `{ data, meta, contadores }`; admite `estado`.
- **Retirar** `DELETE /prestamos/:id/retirar`: solo mientras la solicitud está pendiente.

## HU4 Aprobación y entrega

Flujo: `pendiente → aprobado → activo → devuelto`, o bien `pendiente → rechazado`. Al aprobar se reserva una unidad para las fechas pedidas; la unidad pasa a `prestado` recién al registrar la entrega, y vuelve a `disponible` con la devolución.

| Método | Ruta | Body o parámetros |
|---|---|---|
| GET | `/prestamos/bandeja` | `q`, `estado`, `productoId`, `equipoId`, `categoria`, `desde`, `hasta`, `page`, `limit` → `{ data, meta, contadores }` |
| GET | `/prestamos/:id/unidades-disponibles` | Unidades libres en el rango de una solicitud pendiente |
| PUT | `/prestamos/:id/aprobar` | `equipoId`, `motivoAprobacion?` y `autorizacionVerificada` si el equipo la requiere |
| PUT | `/prestamos/:id/rechazar` | `motivoRechazo` y `detalle` (obligatorio si el motivo es "Otro") |
| PUT | `/prestamos/:id/reprogramar` | `fechaInicio`, `fechaDevolucion` (solo pendientes) |
| PUT | `/prestamos/:id/entrega` | `fechaEntrega` (ISO con zona), `accesoriosEntregados: [{ nombre, entregado }]`, `observacionesEntrega?` |
| PUT | `/prestamos/:id/devolucion` | `fechaDevolucionReal?` (sin fecha usa la hora actual) |
| GET | `/prestamos/:id/constancia` | Encargado o estudiante dueño del préstamo (otro estudiante recibe 403) |
| GET | `/prestamos/vigentes` | Mismos filtros y `vencimiento=todos|hoy|vencidos|proximos` → `{ data, meta, resumen }` |

Todas requieren JWT. El rol de encargado se comprueba también contra la base, no solo contra el token. Al aprobar se asigna el código de préstamo `PRE-AAAA-NNNN`. Por compatibilidad se conserva `PUT /prestamos/:id/estado`, que aplica las mismas validaciones que las rutas específicas.

- **Entrega:**
  - `accesoriosEntregados` debe incluir cada accesorio del producto, exactamente una vez;
  - la fecha de entrega no puede ser futura ni quedar fuera de los días aprobados;
  - préstamo, unidad y constancia se guardan en una sola transacción.
- **Constancia:** es una copia de los datos de la entrega: código, estudiante, encargado, producto, unidad, fechas, accesorios, observaciones y penalidad diaria. Los cambios posteriores en perfiles o productos no la alteran.
- **Vigentes:** se clasifican como vencido, vence hoy, en curso o sin fecha, según la fecha pactada y el día actual en America/Lima.
- **Concurrencia:** las decisiones bloquean, en este orden, producto, unidades, préstamo y solicitante, y vuelven a comprobar estado, deuda y disponibilidad dentro de la transacción. Así, dos encargados no pueden asignar la misma unidad: el segundo recibe 409.

Fuera del alcance de esta entrega (HU5 en adelante): daños, faltantes, penalidades, renovación, gestión de deuda y reservas. La devolución solo registra `fechaDevolucionReal` y libera la unidad.

## Pruebas

```sh
npm test
```

Sin una base de prueba configurada se ejecutan las validaciones y se omiten las pruebas HTTP de integración. Para la batería completa se usa un PostgreSQL **local** con base de nombre terminado en `_test`; las pruebas rechazan destinos remotos, nunca se ejecutan contra Neon.

Ejemplo con Docker:

```sh
docker run -d --rm --name pw-test -p 127.0.0.1:55434:5432 -e POSTGRES_USER=pw -e POSTGRES_PASSWORD=pw_local_test -e POSTGRES_DB=hu4_test postgres:16
docker exec pw-test createdb -U pw hu2_test
HU2_TEST_DATABASE_URL=postgresql://pw:pw_local_test@127.0.0.1:55434/hu2_test HU4_TEST_DATABASE_URL=postgresql://pw:pw_local_test@127.0.0.1:55434/hu4_test npm test
docker stop pw-test
```

También existen los scripts `test:hu1`, `test:hu2`, `test:hu3` y `test:hu4`, que usan las variables `HU1_TEST_DATABASE_URL` a `HU4_TEST_DATABASE_URL`. Resultados verificados: `npm run test:hu4` da 30/30 y `npm test` (HU2 + HU4) da 51/51. Las pruebas llaman a Express por HTTP real con PostgreSQL y cubren:
- roles y permisos;
- CRUD y filtros;
- migraciones repetibles;
- entrega con rollback;
- constancia;
- operaciones simultáneas.

En `src/test/*.http` hay ejemplos manuales; antes de usarlos hay que reemplazar los tokens, ids y fechas.

## Uso de herramientas de IA

En el desarrollo del backend de HU2 y HU4 se utilizó Codex como asistente para implementar sobre el código existente y preparar las pruebas, con código sencillo y commits pequeños revisados por los responsables de cada historia. El detalle de todas las herramientas usadas en el proyecto está en la declaración de uso de IA de la entrega.
