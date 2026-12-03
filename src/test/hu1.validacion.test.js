import test from 'node:test'
import assert from 'node:assert/strict'
import { validarRegistro, errorPassword, validarPerfil, validarCambioPassword, validarSolicitudRecuperacion, validarConfirmacionRecuperacion, usuarioPublico } from '../utils/usuarios.validation.js'

const estudiante = { nombres: 'Ana', apellidos: 'Pérez Díaz', correo: ' Ana.Perez@ALOE.ulima.edu.pe ', password: 'Clave1234', rol: 'estudiante', carrera: 'Ingeniería de Sistemas', ciclo: '5' }
const encargado = { nombres: 'Luis', apellidos: 'Rojas', correo: 'lrojas@ulima.edu.pe', password: 'Clave1234', rol: 'encargado', almacen: 'Almacén H-102', anexo: '2304' }
const errores = (datos) => {
  try { validarRegistro(datos) } catch (e) { assert.equal(e.status, 400); return e.errores }
  assert.fail('Se esperaba un 400')
}

test('HU1 registro de estudiante válido normaliza correo y ciclo', () => {
  const datos = validarRegistro(estudiante)
  assert.equal(datos.correo, 'ana.perez@aloe.ulima.edu.pe')
  assert.equal(datos.nombre, 'Ana')
  assert.equal(datos.ciclo, 5)
  assert.equal(datos.almacen, undefined)
  // También acepta los nombres de campo del front.
  assert.equal(validarRegistro({ ...estudiante, password: undefined, contrasena: 'Clave1234', confirmar: 'Clave1234', ciclo: 10 }).ciclo, 10)
})

test('HU1 exige dominio institucional según el rol', () => {
  assert.ok(errores({ ...estudiante, correo: 'ana@ulima.edu.pe' }).correo)
  assert.ok(errores({ ...estudiante, correo: 'ana@gmail.com' }).correo)
  assert.ok(errores({ ...estudiante, correo: '@aloe.ulima.edu.pe' }).correo)
  assert.ok(errores({ ...encargado, correo: 'luis@aloe.ulima.edu.pe' }).correo)
  assert.ok(errores({ ...encargado, correo: 'luis@ulima.edu.pe.com' }).correo)
  assert.equal(validarRegistro(encargado).correo, 'lrojas@ulima.edu.pe')
})

test('HU1 aplica las reglas de contraseña del front', () => {
  for (const clave of ['Corta1', 'sinmayuscula1', 'SinNumeroAqui', '', 'A1' + 'x'.repeat(80)]) assert.ok(errorPassword(clave), clave)
  assert.equal(errorPassword('Clave1234'), null)
  assert.ok(errores({ ...estudiante, password: 'clave' }).password)
  assert.ok(errores({ ...estudiante, confirmar: 'Otra1234' }).confirmar)
})

test('HU1 exige carrera y ciclo válidos al estudiante', () => {
  assert.ok(errores({ ...estudiante, carrera: undefined }).carrera)
  assert.ok(errores({ ...estudiante, carrera: 'Medicina' }).carrera)
  for (const ciclo of [undefined, '0', 11, '3.5', 'cinco']) assert.ok(errores({ ...estudiante, ciclo }).ciclo, String(ciclo))
})

test('HU1 exige almacén asignado y anexo al encargado', () => {
  assert.ok(errores({ ...encargado, almacen: undefined }).almacen)
  assert.ok(errores({ ...encargado, almacen: 'Almacén inventado' }).almacen)
  assert.ok(errores({ ...encargado, anexo: '12' }).anexo)
  const datos = validarRegistro(encargado)
  assert.equal(datos.almacen, 'Almacén H-102')
  assert.equal(datos.carrera, undefined)
})

test('HU1 exige nombres, apellidos y un rol registrable', () => {
  const e = errores({ ...estudiante, nombres: ' ', apellidos: undefined })
  assert.ok(e.nombres && e.apellidos)
  assert.ok(errores({ ...estudiante, rol: 'admin' }).rol)
  assert.throws(() => validarRegistro(null), (e) => e.status === 400)
})

// ---- Bloque 2: cuenta ----
const status = (fn) => { try { fn() } catch (e) { return e } assert.fail('Se esperaba un error') }

test('HU1 perfil: solo campos del rol, parciales y validados', () => {
  assert.deepEqual(validarPerfil({ nombres: ' Ana ', ciclo: '7', celular: '987654321' }, 'estudiante'), { nombre: 'Ana', ciclo: 7, celular: '987654321' })
  assert.deepEqual(validarPerfil({ celular: '' }, 'estudiante'), { celular: null })
  assert.deepEqual(validarPerfil({ almacen: 'Almacén N-005', anexo: '9999' }, 'encargado'), { almacen: 'Almacén N-005', anexo: '9999' })
  assert.ok(status(() => validarPerfil({ almacen: 'Almacén N-005' }, 'estudiante')).errores.almacen)
  assert.ok(status(() => validarPerfil({ carrera: 'Ingeniería Civil' }, 'encargado')).errores.carrera)
  for (const campo of ['rol', 'estado', 'password', 'deudaPendiente']) assert.equal(status(() => validarPerfil({ [campo]: 'x' }, 'estudiante')).status, 400)
  assert.equal(status(() => validarPerfil({}, 'estudiante')).status, 400)
  const e = status(() => validarPerfil({ celular: '12345', ciclo: 0, apellidos: ' ' }, 'estudiante')).errores
  assert.ok(e.celular && e.ciclo && e.apellidos)
  assert.ok(status(() => validarPerfil({ correo: 'ana@ulima.edu.pe' }, 'estudiante')).errores.correo)
  assert.equal(validarPerfil({ correo: 'ANA@aloe.ulima.edu.pe' }, 'estudiante').correo, 'ana@aloe.ulima.edu.pe')
})

test('HU1 cambio de contraseña usa las reglas de fortaleza y exige una distinta', () => {
  assert.deepEqual(validarCambioPassword({ actual: 'Vieja1234', nueva: 'Nueva1234', confirmar: 'Nueva1234' }), { actual: 'Vieja1234', nueva: 'Nueva1234' })
  assert.ok(status(() => validarCambioPassword({ actual: 'Vieja1234', nueva: 'debil' })).errores.nueva)
  assert.ok(status(() => validarCambioPassword({ actual: 'Vieja1234', nueva: 'Vieja1234' })).errores.nueva)
  assert.ok(status(() => validarCambioPassword({ actual: 'Vieja1234', nueva: 'Nueva1234', confirmar: 'Otra1234' })).errores.confirmar)
  assert.ok(status(() => validarCambioPassword({ nueva: 'Nueva1234' })).errores.actual)
})

test('HU1 recuperación valida correo institucional, código de 6 dígitos y contraseña', () => {
  for (const correo of ['ana@aloe.ulima.edu.pe', 'luis@ulima.edu.pe']) assert.equal(validarSolicitudRecuperacion({ correo }).correo, correo)
  assert.ok(status(() => validarSolicitudRecuperacion({ correo: 'ana@gmail.com' })).errores.correo)
  const ok = { correo: 'ana@aloe.ulima.edu.pe', codigo: '012345', nueva: 'Nueva1234' }
  assert.equal(validarConfirmacionRecuperacion(ok).codigo, '012345')
  assert.ok(status(() => validarConfirmacionRecuperacion({ ...ok, codigo: '123' })).errores.codigo)
  assert.ok(status(() => validarConfirmacionRecuperacion({ ...ok, nueva: 'debil' })).errores.nueva)
})

test('HU1 la vista pública del usuario no expone contraseña, deuda ni recuperación', () => {
  const visto = JSON.stringify(usuarioPublico({ id: 1, nombre: 'A', correo: 'a@aloe.ulima.edu.pe', rol: 'estudiante', estado: 'activo', password: 'x', deudaPendiente: 5, recuperacionHash: 'h', recuperacionExpira: new Date(), recuperacionIntentos: 2 }))
  for (const clave of ['password', 'deudaPendiente', 'recuperacion']) assert.equal(visto.includes(clave), false, clave)
})
