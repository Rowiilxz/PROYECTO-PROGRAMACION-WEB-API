# API de préstamo de equipos

Express y Sequelize con PostgreSQL. Este cambio implementa el backend de **HU2 Inventario**. Producto representa el modelo del catálogo; Equipo representa una unidad física. Las rutas de autenticación, catálogo y solicitudes existentes se conservan. No se modificó el frontend ni se desplegó esta rama.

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

El arranque y seed originales siguen utilizando `sync({ alter: true })`; no deben emplearse como sustituto de una revisión de esquema en producción. La migración HU2 no usa `force`, `DROP` ni `TRUNCATE`.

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

- Disponible pasa a mantenimiento o de_baja.
- Mantenimiento pasa a disponible o de_baja.
- Prestado se administra por el flujo de préstamos, no mediante cambio manual.
- De_baja es definitivo.

Cada transición manual registra motivo, estado anterior, estado nuevo y fecha en historialEstados. Se rechaza retirar una unidad con préstamos/solicitudes asignados o que sea necesaria para compromisos pendientes del modelo. Eliminar un producto exige que no haya préstamos activos o pendientes ni unidades prestadas; las unidades se dan de baja y los préstamos históricos permanecen.

Las escrituras HU2 usan transacciones, bloquean primero el producto y después sus unidades. **Para que esta garantía se extienda a operaciones concurrentes entre historias, HU4/HU5 deben seguir el mismo orden de bloqueo y verificar los resultados de actualización.** Sus controladores actuales no se reescribieron aquí. No existe tabla de reservas en este API: la protección de compromisos utiliza los registros `prestamos` pendientes/activos disponibles actualmente, no datos del localStorage del frontend.

Errores: 400 validación, 401 sin sesión, 403 rol incorrecto, 404 inexistente, 409 duplicado/compromiso/transición incompatible y 500 error interno. Las validaciones de formulario incluyen `errores` por campo cuando corresponde. No se devuelven consultas ni cadenas de conexión.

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

Resultado verificado localmente: **21 pruebas aprobadas, cero omitidas**, con PostgreSQL 16 temporal. También se revisó la sintaxis JavaScript. Quedan pendientes la migración/despliegue del entorno del grupo, la conexión del frontend y la integración concurrente completa con HU4/HU5. No hay script de build: es JavaScript ejecutado directamente con Node.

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
