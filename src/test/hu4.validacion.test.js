import test from 'node:test'
import assert from 'node:assert/strict'
import { validarFiltrosPrestamo, validarAprobacion, validarRechazo, validarEntrega, validarReprogramacion } from '../utils/prestamos.validation.js'
import { unidadesDisponibles, ocupaRango } from '../utils/disponibilidadPrestamos.js'
import { crearConstancia } from '../utils/constanciaPrestamo.js'
const error400 = (fn) => assert.throws(fn, (e) => e.status === 400)

test('HU4 valida filtros, paginación y fechas de calendario reales', () => {
  assert.equal(validarFiltrosPrestamo({ estado: 'aprobado', page: '2' }).page, 2)
  for (const query of [{ page: '1.5' }, { limit: '51' }, { estado: 'otro' }, { q: ['a'] }, { desde: '2026-02-30' }, { desde: '2030-02-02', hasta: '2030-01-01' }]) error400(() => validarFiltrosPrestamo(query))
})
test('HU4 valida el filtro de categoría de la bandeja', () => {
  assert.equal(validarFiltrosPrestamo({ categoria: 'redes' }).categoria, 'redes')
  assert.equal(validarFiltrosPrestamo({ categoria: ' Robotica ' }).categoria, 'robotica')
  for (const categoria of ['todas', '']) assert.equal(validarFiltrosPrestamo({ categoria }).categoria, undefined)
  for (const categoria of ['otra', '%', 'redes,robotica']) error400(() => validarFiltrosPrestamo({ categoria }))
})
test('HU4 toma actor del token y valida la unidad y autorización', () => {
  assert.equal(validarAprobacion({ equipoId: 3 }).equipoId, 3)
  error400(() => validarAprobacion({ equipoId: 0 }))
  error400(() => validarAprobacion({ equipoId: 3, aprobadoPor: 8 }))
  error400(() => validarAprobacion({ equipoId: 3, autorizacionVerificada: 'true' }))
})
test('HU4 exige un motivo y detalle cuando el rechazo es Otro', () => {
  for (const datos of [{}, { motivoRechazo: ' ' }, { motivoRechazo: 'Otro' }]) error400(() => validarRechazo(datos))
  assert.equal(validarRechazo({ motivoRechazo: 'Otro', detalle: 'Falta curso' }).motivoRechazo, 'Otro: Falta curso')
})
test('HU4 valida zona horaria y lista explícita de accesorios', () => {
  const entrega = { fechaEntrega: '2026-12-01T10:30:00-05:00', accesoriosEntregados: [{ nombre: 'Cable', entregado: false }] }
  assert.equal(validarEntrega(entrega).fechaEntrega.toISOString(), '2026-12-01T15:30:00.000Z')
  for (const datos of [{ ...entrega, fechaEntrega: '2026-12-01T10:30' }, { ...entrega, fechaEntrega: '2026-02-30T10:30Z' }, { ...entrega, accesoriosEntregados: null }, { ...entrega, accesoriosEntregados: [ ...entrega.accesoriosEntregados, ...entrega.accesoriosEntregados ] }]) error400(() => validarEntrega(datos))
  error400(() => validarReprogramacion({ fechaInicio: 'no', fechaDevolucion: '2030-01-01' }))
})
test('HU4 respeta bordes del rango, renovaciones y unidades en mantenimiento o baja', () => {
  const solicitud = { id: 1, fechaInicio: '2030-01-03', fechaDevolucion: '2030-01-04' }
  const unidades = [{ id: 1, estado: 'disponible' }, { id: 2, estado: 'mantenimiento' }, { id: 3, estado: 'de_baja' }]
  const ocupado = { id: 2, equipoId: 1, estado: 'aprobado', fechaInicio: '2030-01-01', fechaDevolucion: '2030-01-03' }
  assert.equal(unidadesDisponibles(solicitud, unidades, [ocupado], '2030-01-01').length, 0)
  assert.equal(unidadesDisponibles(solicitud, unidades, [{ ...ocupado, fechaDevolucion: '2030-01-02' }], '2030-01-01').length, 1)
})
test('HU4 un préstamo activo vencido sigue ocupando la unidad', () => {
  const vencido = { id: 2, equipoId: 1, estado: 'activo', fechaInicio: '2026-01-01', fechaDevolucion: '2026-01-02' }
  assert.equal(ocupaRango(vencido, '2030-01-01', '2030-01-02', '2026-12-01'), true)
  assert.equal(unidadesDisponibles({ id: 1, fechaInicio: '2030-01-01', fechaDevolucion: '2030-01-02' }, [{ id: 1, estado: 'prestado' }], [vencido], '2026-12-01').length, 0)
})
test('HU4 la constancia copia accesorios y no contiene contraseña ni deuda', () => {
  const entrega = { fechaEntrega: new Date(), accesoriosEntregados: [{ nombre: 'Cable', entregado: true }], observacionesEntrega: 'Sin daños' }
  const datos = crearConstancia({ prestamo: { id: 1, codigo: 'PRE-1', fechaInicio: '2026-01-01', fechaDevolucion: '2026-01-02' },
    usuario: { id: 1, nombre: 'Ana', correo: 'qa@test', password: 'no', deudaPendiente: 20 }, producto: null,
    unidad: { id: 1, codigo: 'INV-1', nombre: 'Equipo' }, encargado: { id: 2, nombre: 'Encargado' }, entrega })
  entrega.accesoriosEntregados[0].entregado = false
  assert.equal(datos.accesoriosEntregados[0].entregado, true)
  assert.equal(JSON.stringify(datos).includes('password'), false)
  assert.equal(JSON.stringify(datos).includes('deudaPendiente'), false)
})
