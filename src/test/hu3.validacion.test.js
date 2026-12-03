import test from 'node:test'
import assert from 'node:assert/strict'
import { validarDatosSolicitud, validarFiltrosMisSolicitudes } from '../utils/prestamos.validation.js'

const error400 = (fn) => { try { fn() } catch (e) { assert.equal(e.status, 400); return e.errores } assert.fail('Se esperaba un 400') }

test('HU3 la solicitud exige curso y un motivo de al menos 20 caracteres', () => {
  assert.deepEqual(validarDatosSolicitud({ curso: ' IN305 Redes ', motivo: '  Práctica de redes del curso  ' }), { curso: 'IN305 Redes', motivo: 'Práctica de redes del curso' })
  assert.equal(validarDatosSolicitud({ curso: 'C', motivo: 'x'.repeat(20) }).motivo.length, 20)
  assert.ok(error400(() => validarDatosSolicitud({ motivo: 'x'.repeat(20) })).curso)
  assert.ok(error400(() => validarDatosSolicitud({ curso: '   ', motivo: 'x'.repeat(20) })).curso)
  assert.ok(error400(() => validarDatosSolicitud({ curso: 5, motivo: 'x'.repeat(20) })).curso)
  assert.ok(error400(() => validarDatosSolicitud({ curso: 'C', motivo: 'x'.repeat(19) })).motivo)
  // Los espacios no cuentan para el mínimo.
  assert.ok(error400(() => validarDatosSolicitud({ curso: 'C', motivo: ` ${'x'.repeat(19)}     ` })).motivo)
  const ambos = error400(() => validarDatosSolicitud({}))
  assert.ok(ambos.curso && ambos.motivo)
})

test('HU3 Mis solicitudes: filtro por estado y paginación opcionales', () => {
  assert.deepEqual(validarFiltrosMisSolicitudes({}), { estado: 'todos', paginado: false, page: 1, limit: 10 })
  assert.deepEqual(validarFiltrosMisSolicitudes({ estado: 'rechazado' }), { estado: 'rechazado', paginado: false, page: 1, limit: 10 })
  assert.deepEqual(validarFiltrosMisSolicitudes({ page: '2', limit: '5' }), { estado: 'todos', paginado: true, page: 2, limit: 5 })
  assert.equal(validarFiltrosMisSolicitudes({ limit: '3' }).paginado, true)
  for (const query of [{ estado: 'Enviada' }, { page: '0' }, { limit: '51' }, { page: '1.5' }, { otro: '1' }, { estado: ['pendiente'] }]) error400(() => validarFiltrosMisSolicitudes(query))
})
