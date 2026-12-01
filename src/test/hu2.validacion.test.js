import test from 'node:test'
import assert from 'node:assert/strict'
import { validarId, validarProducto, validarCondiciones, validarUnidad, validarCambioEstado } from '../utils/inventario.validation.js'
import { comprobarCapacidad, TRANSICIONES } from '../utils/compromisosInventario.js'
import { responderErrorInventario } from '../utils/inventario.response.js'

const producto = { nombre: ' Osciloscopio ', marca: 'Tektronix', modelo: 'TBS', categoria: 'medicion' }
const invalido = (fn) => assert.throws(fn, (error) => error.status === 400)

test('valida id positivo sin fracciones ni texto', () => {
  assert.equal(validarId('42'), 42)
  for (const valor of ['0', '-1', '1.2', '12abc', '2147483648', null, {}]) invalido(() => validarId(valor))
})
test('valida y limpia el producto sin permitir campos de sistema', () => {
  assert.equal(validarProducto(producto).nombre, 'Osciloscopio')
  for (const datos of [{ ...producto, id: 1 }, { ...producto, eliminado: true }, { ...producto, categoria: 'otra' }, { ...producto, marca: '' }, null]) invalido(() => validarProducto(datos))
  assert.deepEqual(validarProducto({ descripcion: 'Cambio' }, true), { descripcion: 'Cambio' })
  invalido(() => validarProducto({}, true))
})
test('acepta fotografías por ruta, sin carga de archivos ni base64', () => {
  const datos = validarProducto({ ...producto, fotos: ['/imagenes/uno.jpg', 'https://ejemplo.test/dos.webp'], accesorios: ['Cable', 'Cable'] })
  assert.equal(datos.imagen, '/imagenes/uno.jpg')
  assert.deepEqual(datos.accesorios, ['Cable'])
  for (const foto of ['data:image/png;base64,a', 'javascript:alert(1)', '//otro.test/foto']) invalido(() => validarProducto({ ...producto, fotos: [foto] }))
  invalido(() => validarProducto({ ...producto, fotos: Array(9).fill('/foto.jpg') }))
})
test('condiciones admiten sin límite y penalidad cero; rechazan tipos ambiguos', () => {
  assert.deepEqual(validarCondiciones({ duracionMax: null, penalizacion: 0, requiereAutorizacion: false }), { duracionMax: null, penalizacion: 0, requiereAutorizacion: false })
  for (const duracionMax of [0, -1, 2.5, '7', 366]) invalido(() => validarCondiciones({ duracionMax }))
  for (const penalizacion of [-1, 0.001, Infinity, '15']) invalido(() => validarCondiciones({ penalizacion }))
  invalido(() => validarCondiciones({ admiteRenovacion: 'false' }))
})
test('una unidad nueva requiere código y ubicación y no puede nacer prestada', () => {
  const unidad = validarUnidad({ codigo: 'inv-qa-01', ubicacion: ' H-102 ' }, false, true)
  assert.equal(unidad.codigo, 'INV-QA-01')
  assert.equal(unidad.ubicacion, 'H-102')
  invalido(() => validarUnidad({ codigo: 'INV-1' }, false, true))
  invalido(() => validarUnidad({ codigo: 'INV-1', ubicacion: 'H', estado: 'prestado' }, false, true))
  invalido(() => validarUnidad({ estado: 'disponible' }, true))
})
test('los cambios manuales requieren motivo y respetan el flujo de préstamos', () => {
  assert.equal(validarCambioEstado({ estado: 'de_baja', motivo: 'Rotura' }).motivo, 'Rotura')
  invalido(() => validarCambioEstado({ estado: 'mantenimiento', motivo: ' ' }))
  invalido(() => validarCambioEstado({ estado: 'prestado', motivo: 'Entregar' }))
  assert.deepEqual(TRANSICIONES.prestado, [])
  assert.deepEqual(TRANSICIONES.de_baja, [])
})
test('protege capacidad con solicitudes simultáneas, pero permite rangos disjuntos', () => {
  const unidades = [{ id: 1, estado: 'disponible' }, { id: 2, estado: 'disponible' }]
  const uno = { estado: 'pendiente', fechaInicio: '2030-01-01', fechaDevolucion: '2030-01-03', equipoId: null }
  assert.throws(() => comprobarCapacidad(unidades, [uno, { ...uno }], 1), (e) => e.status === 409)
  assert.doesNotThrow(() => comprobarCapacidad(unidades, [uno, { ...uno, fechaInicio: '2030-01-04', fechaDevolucion: '2030-01-05' }], 1))
  assert.throws(() => comprobarCapacidad(unidades, [{ ...uno, fechaDevolucion: null }], 1), (e) => e.status === 409)
  assert.throws(() => comprobarCapacidad(unidades, [{ ...uno, estado: 'activo' }], 1), (e) => e.status === 409)
})
test('los errores de base de datos no exponen consultas ni credenciales', () => {
  const res = { status(code) { this.code = code; return this }, json(body) { this.body = body; return this } }
  responderErrorInventario(res, new Error('postgres://dato-privado'))
  assert.equal(res.code, 500)
  assert.ok(!JSON.stringify(res.body).includes('postgres'))
  responderErrorInventario(res, { name: 'SequelizeUniqueConstraintError', message: 'SQL privado' })
  assert.equal(res.code, 409)
})
