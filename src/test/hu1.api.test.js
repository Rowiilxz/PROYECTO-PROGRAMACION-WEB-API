import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'

if (!process.env.HU1_TEST_DATABASE_URL) {
  test('API HU1 con PostgreSQL aislado', { skip: 'Define HU1_TEST_DATABASE_URL hacia una base local terminada en _test.' }, () => {})
} else {
  const url = new URL(process.env.HU1_TEST_DATABASE_URL)
  if (!['localhost', '127.0.0.1'].includes(url.hostname) || !url.pathname.endsWith('_test')) throw new Error('HU1 solo se prueba en una base local terminada en _test.')
  process.env.DATABASE_URL = url.href
  process.env.DATABASE_SSL = 'false'
  process.env.JWT_SECRET = 'hu1-solo-pruebas-locales'
  const { default: sequelize } = await import('../config/database.js')
  const { default: app } = await import('../../app.js')
  const { Usuario } = await import('../models/relaciones.js')
  const { migrarUsuarios } = await import('../migrations/hu1.js')
  const { default: bcrypt } = await import('bcrypt')
  const { Op } = await import('sequelize')
  const prefijo = `qa-h1-${randomUUID().slice(0, 8)}`
  let server, base

  const post = async (path, body) => {
    const r = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    return { status: r.status, datos: await r.json() }
  }
  const estudiante = (n) => ({ nombres: 'Ana', apellidos: 'Pérez', correo: `${prefijo}-${n}@aloe.ulima.edu.pe`, password: 'Clave1234', rol: 'estudiante', carrera: 'Ingeniería Civil', ciclo: 3 })
  const encargado = (n) => ({ nombres: 'Luis', apellidos: 'Rojas', correo: `${prefijo}-${n}@ulima.edu.pe`, password: 'Clave1234', rol: 'encargado', almacen: 'Almacén N-005', anexo: '1234' })

  before(async () => {
    await sequelize.sync()
    await migrarUsuarios()
    await migrarUsuarios() // idempotente
    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    base = `http://127.0.0.1:${server.address().port}`
  })
  after(async () => {
    await Usuario.destroy({ where: { correo: { [Op.like]: `${prefijo}-%` } } })
    server?.close()
    await sequelize.close()
  })

  test('HU1 registra estudiante activo con sus datos y puede iniciar sesión', async () => {
    const r = await post('/auth/registro', { ...estudiante('e1'), correo: `${prefijo}-E1@ALOE.ulima.edu.pe` })
    assert.equal(r.status, 201, JSON.stringify(r.datos))
    assert.equal(r.datos.estado, 'activo')
    assert.equal(r.datos.correo, `${prefijo}-e1@aloe.ulima.edu.pe`)
    assert.deepEqual([r.datos.apellidos, r.datos.carrera, r.datos.ciclo, r.datos.almacen], ['Pérez', 'Ingeniería Civil', 3, null])
    assert.equal(JSON.stringify(r.datos).includes('Clave1234'), false)
    assert.equal('password' in r.datos, false)
    const guardado = await Usuario.findByPk(r.datos.id)
    assert.notEqual(guardado.password, 'Clave1234')
    const login = await post('/auth/login', { correo: `${prefijo}-e1@aloe.ulima.edu.pe`, password: 'Clave1234' })
    assert.equal(login.status, 200, JSON.stringify(login.datos))
    assert.ok(login.datos.token)
    assert.equal(login.datos.usuario.ciclo, 3)
  })

  test('HU1 registra encargado pendiente con almacén; no entra hasta ser aprobado', async () => {
    const r = await post('/auth/registro', encargado('n1'))
    assert.equal(r.status, 201, JSON.stringify(r.datos))
    assert.equal(r.datos.estado, 'pendiente')
    assert.equal(r.datos.almacen, 'Almacén N-005')
    assert.equal(r.datos.anexo, '1234')
    assert.equal(r.datos.carrera, null)
    assert.equal((await post('/auth/login', { correo: encargado('n1').correo, password: 'Clave1234' })).status, 403)
  })

  test('HU1 rechaza dominio, contraseña, almacén y datos de estudiante inválidos con 400 y errores por campo', async () => {
    const casos = [
      [{ ...estudiante('x1'), correo: `${prefijo}-x1@ulima.edu.pe` }, 'correo'],
      [{ ...encargado('x2'), correo: `${prefijo}-x2@aloe.ulima.edu.pe` }, 'correo'],
      [{ ...estudiante('x3'), password: 'clave123' }, 'password'],
      [{ ...estudiante('x4'), password: 'Corta1' }, 'password'],
      [{ ...encargado('x5'), almacen: undefined }, 'almacen'],
      [{ ...estudiante('x6'), ciclo: 11 }, 'ciclo'],
      [{ ...estudiante('x7'), carrera: 'Arte' }, 'carrera'],
      [{ ...estudiante('x8'), rol: 'admin' }, 'rol'],
    ]
    for (const [body, campo] of casos) {
      const r = await post('/auth/registro', body)
      assert.equal(r.status, 400, campo)
      assert.equal(r.datos.success, false)
      assert.ok(r.datos.errores[campo], `${campo}: ${JSON.stringify(r.datos)}`)
    }
    assert.equal(await Usuario.count({ where: { correo: { [Op.like]: `${prefijo}-x%` } } }), 0)
  })

  test('HU1 no permite registrar dos veces el mismo correo aunque cambien mayúsculas', async () => {
    assert.equal((await post('/auth/registro', estudiante('d1'))).status, 201)
    const r = await post('/auth/registro', { ...estudiante('d1'), correo: estudiante('d1').correo.toUpperCase() })
    assert.equal(r.status, 409)
    assert.ok(r.datos.errores.correo)
  })

  test('HU1 cuentas previas sin los campos nuevos siguen iniciando sesión', async () => {
    await Usuario.create({ nombre: 'Legado', correo: `${prefijo}-legado@test.local`, password: await bcrypt.hash('abc', 10), rol: 'estudiante' })
    const r = await post('/auth/login', { correo: `${prefijo}-legado@test.local`, password: 'abc' })
    assert.equal(r.status, 200, JSON.stringify(r.datos))
    assert.equal(r.datos.usuario.apellidos, null)
    assert.equal((await post('/auth/login', { correo: `${prefijo}-legado@test.local`, password: 'mala' })).status, 401)
    assert.equal((await post('/auth/login', { correo: ['x'], password: 'abc' })).status, 401)
  })

  // ---- Bloque 2: cuenta ----
  const { default: jwt } = await import('jsonwebtoken')
  const pedir = async (method, path, body, usuario) => {
    const headers = { 'Content-Type': 'application/json' }
    if (usuario) headers.Authorization = 'Bearer ' + jwt.sign({ id: usuario.id, rol: usuario.rol }, process.env.JWT_SECRET, { expiresIn: '5m' })
    const r = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
    return { status: r.status, datos: await r.json() }
  }
  const registrar = async (body) => {
    const r = await post('/auth/registro', body)
    assert.equal(r.status, 201, JSON.stringify(r.datos))
    return r.datos
  }

  test('HU1 perfil: consulta y edita solo los campos del rol', async () => {
    const est = await registrar(estudiante('p1'))
    const visto = await pedir('GET', '/auth/perfil', undefined, est)
    assert.equal(visto.status, 200)
    assert.equal(visto.datos.carrera, 'Ingeniería Civil')
    assert.equal(JSON.stringify(visto.datos).match(/password|recuperacion|deuda/), null)
    const r = await pedir('PUT', '/auth/perfil', { nombres: 'Ana María', ciclo: 6, celular: '987654321' }, est)
    assert.equal(r.status, 200, JSON.stringify(r.datos))
    assert.deepEqual([r.datos.nombre, r.datos.ciclo, r.datos.celular, r.datos.apellidos], ['Ana María', 6, '987654321', 'Pérez'])
    for (const body of [{ almacen: 'Almacén H-102' }, { rol: 'encargado' }, { estado: 'activo' }, { ciclo: 12 }, { celular: '12345' }, {}, { correo: `${prefijo}-p1@ulima.edu.pe` }]) {
      assert.equal((await pedir('PUT', '/auth/perfil', body, est)).status, 400, JSON.stringify(body))
    }
    assert.equal((await Usuario.findByPk(est.id)).rol, 'estudiante')
    const enc = await registrar(encargado('p2'))
    const e = await pedir('PUT', '/auth/perfil', { almacen: 'Laboratorio de Electrónica H-210', anexo: '5555' }, enc)
    assert.equal(e.status, 200, JSON.stringify(e.datos))
    assert.equal(e.datos.almacen, 'Laboratorio de Electrónica H-210')
    assert.equal((await pedir('PUT', '/auth/perfil', { carrera: 'Ingeniería Civil' }, enc)).status, 400)
    assert.equal((await pedir('GET', '/auth/perfil')).status, 401)
  })

  test('HU1 perfil: correo duplicado da 409 y el propio correo se puede reenviar', async () => {
    const a = await registrar(estudiante('c1'))
    const b = await registrar(estudiante('c2'))
    const r = await pedir('PUT', '/auth/perfil', { correo: b.correo.toUpperCase() }, a)
    assert.equal(r.status, 409)
    assert.ok(r.datos.errores.correo)
    assert.equal((await pedir('PUT', '/auth/perfil', { correo: a.correo }, a)).status, 200)
    const nuevo = await pedir('PUT', '/auth/perfil', { correo: `${prefijo}-c3@aloe.ulima.edu.pe` }, a)
    assert.equal(nuevo.status, 200)
    assert.equal(nuevo.datos.correo, `${prefijo}-c3@aloe.ulima.edu.pe`)
  })

  test('HU1 cambio de contraseña exige la actual y las reglas de fortaleza', async () => {
    const est = await registrar(estudiante('w1'))
    assert.equal((await pedir('PUT', '/auth/password', { actual: 'Mala1234', nueva: 'Nueva1234' }, est)).datos.errores.actual !== undefined, true)
    assert.equal((await pedir('PUT', '/auth/password', { actual: 'Clave1234', nueva: 'debil' }, est)).status, 400)
    assert.equal((await pedir('PUT', '/auth/password', { actual: 'Clave1234', nueva: 'Clave1234' }, est)).status, 400)
    const ok = await pedir('PUT', '/auth/password', { actual: 'Clave1234', nueva: 'Nueva1234', confirmar: 'Nueva1234' }, est)
    assert.equal(ok.status, 200, JSON.stringify(ok.datos))
    assert.equal((await post('/auth/login', { correo: est.correo, password: 'Clave1234' })).status, 401)
    assert.equal((await post('/auth/login', { correo: est.correo, password: 'Nueva1234' })).status, 200)
  })

  test('HU1 aprobar encargado valida id, rol y estado pendiente', async () => {
    const admin = await Usuario.create({ nombre: 'Admin', correo: `${prefijo}-admin@ulima.edu.pe`, password: 'x', rol: 'encargado', estado: 'activo' })
    const pendiente = await registrar(encargado('a1'))
    const est = await registrar(estudiante('a2'))
    for (const id of ['abc', '0', '-1', '1.5', '99999999999']) assert.equal((await pedir('PUT', `/usuarios/${id}/aprobar`, undefined, admin)).status, 400, id)
    assert.equal((await pedir('PUT', '/usuarios/2147483647/aprobar', undefined, admin)).status, 404)
    assert.equal((await pedir('PUT', `/usuarios/${est.id}/aprobar`, undefined, admin)).status, 409)
    assert.equal((await pedir('PUT', `/usuarios/${pendiente.id}/aprobar`, undefined, est)).status, 403)
    const r = await pedir('PUT', `/usuarios/${pendiente.id}/aprobar`, undefined, admin)
    assert.equal(r.status, 200, JSON.stringify(r.datos))
    assert.equal(r.datos.estado, 'activo')
    assert.equal((await pedir('PUT', `/usuarios/${pendiente.id}/aprobar`, undefined, admin)).status, 409)
    assert.equal((await post('/auth/login', { correo: pendiente.correo, password: 'Clave1234' })).status, 200)
    const lista = await pedir('GET', '/usuarios', undefined, admin)
    assert.equal(JSON.stringify(lista.datos).match(/password|recuperacion/), null)
  })

  test('HU1 recuperación: el código solo se devuelve en desarrollo, vence y se anula tras 5 intentos', async () => {
    const anterior = process.env.NODE_ENV
    try {
      const est = await registrar(estudiante('r1'))
      process.env.NODE_ENV = 'production'
      const prod = await post('/auth/recuperar', { correo: est.correo })
      assert.equal(prod.status, 200)
      assert.equal('codigoDesarrollo' in prod.datos, false)
      process.env.NODE_ENV = 'development'
      // Correo inexistente: misma respuesta y sin código.
      const nadie = await post('/auth/recuperar', { correo: `${prefijo}-nadie@aloe.ulima.edu.pe` })
      assert.equal(nadie.status, 200)
      assert.equal(nadie.datos.message, prod.datos.message)
      assert.equal('codigoDesarrollo' in nadie.datos, false)
      assert.equal((await post('/auth/recuperar', { correo: 'x@gmail.com' })).status, 400)

      const { codigoDesarrollo: codigo } = (await post('/auth/recuperar', { correo: est.correo.toUpperCase() })).datos
      assert.match(codigo, /^\d{6}$/)
      const guardado = await Usuario.findByPk(est.id)
      assert.notEqual(guardado.recuperacionHash, codigo)
      const malo = codigo === '000000' ? '111111' : '000000'
      assert.equal((await post('/auth/recuperar/confirmar', { correo: est.correo, codigo: malo, nueva: 'Otra12345' })).status, 400)
      assert.equal((await post('/auth/recuperar/confirmar', { correo: est.correo, codigo, nueva: 'debil' })).status, 400)
      const ok = await post('/auth/recuperar/confirmar', { correo: est.correo, codigo, nueva: 'Otra12345', confirmar: 'Otra12345' })
      assert.equal(ok.status, 200, JSON.stringify(ok.datos))
      assert.equal((await post('/auth/login', { correo: est.correo, password: 'Otra12345' })).status, 200)
      // Un código ya usado no sirve de nuevo.
      assert.equal((await post('/auth/recuperar/confirmar', { correo: est.correo, codigo, nueva: 'Otra99999' })).status, 400)

      // 5 intentos fallidos anulan el código aunque luego se envíe el correcto.
      const { codigoDesarrollo: c2 } = (await post('/auth/recuperar', { correo: est.correo })).datos
      const otro = c2 === '000000' ? '111111' : '000000'
      for (let i = 0; i < 5; i++) await post('/auth/recuperar/confirmar', { correo: est.correo, codigo: otro, nueva: 'Otra99999' })
      assert.equal((await post('/auth/recuperar/confirmar', { correo: est.correo, codigo: c2, nueva: 'Otra99999' })).status, 400)

      // Código vencido.
      const { codigoDesarrollo: c3 } = (await post('/auth/recuperar', { correo: est.correo })).datos
      await Usuario.update({ recuperacionExpira: new Date(Date.now() - 1000) }, { where: { id: est.id } })
      assert.equal((await post('/auth/recuperar/confirmar', { correo: est.correo, codigo: c3, nueva: 'Otra99999' })).status, 400)
      assert.equal((await post('/auth/login', { correo: est.correo, password: 'Otra12345' })).status, 200)
    } finally {
      if (anterior === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = anterior
    }
  })

  test('/health con base conectada no expone tablas ni detalles', async () => {
    const r = await fetch(base + '/health')
    assert.equal(r.status, 200)
    assert.deepEqual(await r.json(), { db: 'conectada' })
  })
}
