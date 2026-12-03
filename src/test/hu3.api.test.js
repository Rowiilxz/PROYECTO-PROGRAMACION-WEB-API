import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'

if (!process.env.HU3_TEST_DATABASE_URL) {
  test('API HU3 con PostgreSQL aislado', { skip: 'Define HU3_TEST_DATABASE_URL hacia una base local terminada en _test.' }, () => {})
} else {
  const url = new URL(process.env.HU3_TEST_DATABASE_URL)
  if (!['localhost', '127.0.0.1'].includes(url.hostname) || !url.pathname.endsWith('_test')) throw new Error('HU3 solo se prueba en una base local terminada en _test.')
  process.env.DATABASE_URL = url.href
  process.env.DATABASE_SSL = 'false'
  process.env.JWT_SECRET = 'hu3-solo-pruebas-locales'
  const { default: sequelize } = await import('../config/database.js')
  const { default: app } = await import('../../app.js')
  const { Usuario, Producto, Equipo, Prestamo } = await import('../models/relaciones.js')
  const { migrarAprobaciones } = await import('../migrations/hu4.js')
  const { hoyEnLima } = await import('../utils/validarFechas.js')
  const { default: jwt } = await import('jsonwebtoken')
  const { Op } = await import('sequelize')
  const prefijo = `QA3-${randomUUID().slice(0, 8)}`
  let server, base, numero = 0
  const hoy = hoyEnLima()
  const sumar = (dia, n) => new Date(Date.parse(dia + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
  const SOL = { curso: 'IN305 Redes de Computadoras · Ing. Jorge Valdivia', motivo: 'Práctica de laboratorio de redes' }

  const pedir = async (method, path, body, usuario) => {
    const headers = { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }
    if (usuario) headers.Authorization = 'Bearer ' + jwt.sign({ id: usuario.id, rol: usuario.rol }, process.env.JWT_SECRET, { expiresIn: '5m' })
    const r = await fetch(base + path, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) })
    return { status: r.status, datos: await r.json() }
  }
  const usuario = (rol) => Usuario.create({ nombre: `${rol} HU3`, correo: `${prefijo}-${++numero}@test.local`, password: 'hash-local', rol })
  const producto = async (duracionMax, unidades = 1) => {
    const p = await Producto.create({ codigo: `${prefijo}-P${++numero}`, nombre: `Equipo ${prefijo}`, marca: prefijo, modelo: `M${numero}`, categoria: 'redes', duracionMax, accesorios: ['Cable'] })
    const lista = []
    for (let i = 0; i < unidades; i++) lista.push(await Equipo.create({ nombre: p.nombre, codigo: `${p.codigo}-${i}`, ubicacion: 'H-204', productoId: p.id }))
    return { p, unidades: lista }
  }

  before(async () => {
    await sequelize.sync()
    await migrarAprobaciones()
    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    base = `http://127.0.0.1:${server.address().port}`
  })
  after(async () => {
    const productos = (await Producto.findAll({ where: { marca: prefijo } })).map((p) => p.id)
    await Prestamo.destroy({ where: { productoId: { [Op.in]: productos } } })
    await Equipo.destroy({ where: { productoId: { [Op.in]: productos } } })
    await Producto.destroy({ where: { id: { [Op.in]: productos } } })
    await Usuario.destroy({ where: { correo: { [Op.like]: `${prefijo}-%` } } })
    server?.closeAllConnections()
    await new Promise((r) => server ? server.close(r) : r())
    await sequelize.close()
  })

  test('HU3 catálogo filtra por duración máxima como el front (7, 15, sin-limite)', async () => {
    const cinco = await producto(5), quince = await producto(15), veinte = await producto(20), libre = await producto(null)
    const ids = async (query) => {
      const r = await pedir('GET', `/productos?q=${prefijo}&limit=50${query}`)
      assert.equal(r.status, 200, JSON.stringify(r.datos))
      return r.datos.data.map((p) => p.id).sort((a, b) => a - b)
    }
    const orden = (...lista) => lista.map((x) => x.p.id).sort((a, b) => a - b)
    assert.deepEqual(await ids('&duracion=7'), orden(cinco))
    assert.deepEqual(await ids('&duracion=15'), orden(cinco, quince))
    assert.deepEqual(await ids('&duracion=sin-limite'), orden(cinco, quince, veinte, libre))
    assert.deepEqual(await ids(''), orden(cinco, quince, veinte, libre))
    const meta = (await pedir('GET', `/productos?q=${prefijo}&duracion=15&limit=1`)).datos.meta
    assert.deepEqual([meta.total, meta.totalPages], [2, 2])
    // Se combina con disponibilidad: sin unidades libres, el de 5 días sale de "libres".
    await cinco.unidades[0].update({ estado: 'mantenimiento' })
    assert.deepEqual(await ids('&duracion=7&disponibilidad=libres'), [])
    assert.deepEqual(await ids('&duracion=7&categoria=redes&orden=az'), orden(cinco))
    for (const valor of ['10', 'abc', '', '7,15']) assert.equal((await pedir('GET', `/productos?duracion=${encodeURIComponent(valor)}`)).status, 400, valor)
  })

  test('HU3 solicitar exige curso y motivo de al menos 20 caracteres y los guarda limpios', async () => {
    const est = await usuario('estudiante')
    const { p } = await producto(7)
    const base = { productoId: p.id, fechaInicio: hoy, fechaDevolucion: sumar(hoy, 2) }
    const casos = [[{}, ['curso', 'motivo']], [{ curso: SOL.curso }, ['motivo']], [{ motivo: SOL.motivo }, ['curso']],
      [{ curso: ' ', motivo: SOL.motivo }, ['curso']], [{ curso: SOL.curso, motivo: 'Muy corto' }, ['motivo']], [{ curso: SOL.curso, motivo: 'x'.repeat(19) + '     ' }, ['motivo']]]
    for (const [extra, campos] of casos) {
      const r = await pedir('POST', '/prestamos', { ...base, ...extra }, est)
      assert.equal(r.status, 400, JSON.stringify(extra))
      assert.deepEqual(Object.keys(r.datos.errores).sort(), campos)
    }
    assert.equal(await Prestamo.count({ where: { usuarioId: est.id } }), 0)
    // La validación del formulario va antes de buscar el producto.
    assert.equal((await pedir('POST', '/prestamos', { productoId: 2147483647, fechaInicio: hoy, fechaDevolucion: sumar(hoy, 2) }, est)).status, 400)
    assert.equal((await pedir('POST', '/prestamos', { ...SOL, productoId: 2147483647, fechaInicio: hoy, fechaDevolucion: sumar(hoy, 2) }, est)).status, 404)
    const ok = await pedir('POST', '/prestamos', { ...base, curso: `  ${SOL.curso} `, motivo: ` ${'x'.repeat(20)} ` }, est)
    assert.equal(ok.status, 201, JSON.stringify(ok.datos))
    assert.equal(ok.datos.curso, SOL.curso)
    assert.equal(ok.datos.motivo, 'x'.repeat(20))
    // La duración máxima del producto se sigue aplicando.
    assert.equal((await pedir('POST', '/prestamos', { ...SOL, productoId: p.id, fechaInicio: hoy, fechaDevolucion: sumar(hoy, 9) }, est)).status, 400)
  })

  test('HU3 Mis solicitudes: lista propia, filtro por estado, paginación con contadores y motivo visible', async () => {
    const est = await usuario('estudiante')
    const otro = await usuario('estudiante')
    const enc = await usuario('encargado')
    const { p, unidades } = await producto(7, 3)
    const solicitar = async (quien, dias) => {
      const r = await pedir('POST', '/prestamos', { ...SOL, productoId: p.id, fechaInicio: sumar(hoy, dias), fechaDevolucion: sumar(hoy, dias + 1) }, quien)
      assert.equal(r.status, 201, JSON.stringify(r.datos))
      return r.datos
    }
    const a = await solicitar(est, 0), b = await solicitar(est, 1), c = await solicitar(est, 2)
    await solicitar(otro, 3)
    assert.equal((await pedir('PUT', `/prestamos/${a.id}/rechazar`, { motivoRechazo: 'Equipo reservado para práctica calificada' }, enc)).status, 200)
    assert.equal((await pedir('PUT', `/prestamos/${b.id}/aprobar`, { equipoId: unidades[1].id }, enc)).status, 200)

    // Sin parámetros: forma original (lista) solo con lo propio, más reciente primero.
    const todas = await pedir('GET', '/prestamos', undefined, est)
    assert.equal(todas.status, 200)
    assert.ok(Array.isArray(todas.datos))
    assert.deepEqual(todas.datos.map((x) => x.id), [c.id, b.id, a.id])
    // Solo estado: sigue siendo una lista.
    const rechazadas = await pedir('GET', '/prestamos?estado=rechazado', undefined, est)
    assert.ok(Array.isArray(rechazadas.datos))
    assert.deepEqual(rechazadas.datos.map((x) => x.id), [a.id])
    assert.equal(rechazadas.datos[0].motivoRechazo, 'Equipo reservado para práctica calificada')
    const aprobadas = (await pedir('GET', '/prestamos?estado=aprobado', undefined, est)).datos
    assert.equal(aprobadas[0].equipoId, unidades[1].id)
    assert.ok(aprobadas[0].motivoAprobacion)
    // Paginado.
    const pagina = await pedir('GET', '/prestamos?page=2&limit=2', undefined, est)
    assert.equal(pagina.status, 200)
    assert.deepEqual(pagina.datos.data.map((x) => x.id), [a.id])
    assert.deepEqual(pagina.datos.meta, { total: 3, page: 2, limit: 2, totalPages: 2 })
    assert.deepEqual(pagina.datos.contadores, { pendiente: 1, aprobado: 1, activo: 0, rechazado: 1, devuelto: 0 })
    const pendientes = await pedir('GET', '/prestamos?estado=pendiente&page=1', undefined, est)
    assert.deepEqual(pendientes.datos.data.map((x) => x.id), [c.id])
    assert.equal(pendientes.datos.meta.total, 1)
    assert.equal(pendientes.datos.contadores.rechazado, 1)
    assert.equal(JSON.stringify(pagina.datos).includes('password'), false)
    for (const q of ['estado=Enviada', 'page=0', 'limit=51', 'orden=az']) assert.equal((await pedir('GET', `/prestamos?${q}`, undefined, est)).status, 400, q)
    // Retirar solo mientras está pendiente.
    assert.equal((await pedir('DELETE', `/prestamos/${a.id}/retirar`, undefined, est)).status, 409)
    assert.equal((await pedir('DELETE', `/prestamos/${c.id}/retirar`, undefined, est)).status, 200)
    assert.equal((await pedir('GET', '/prestamos?estado=pendiente', undefined, est)).datos.length, 0)
    // El encargado ve todas (también las de otros) con el mismo filtro.
    const delEncargado = (await pedir('GET', `/prestamos?estado=pendiente&limit=50`, undefined, enc)).datos
    assert.ok(delEncargado.data.some((x) => x.usuarioId === otro.id))
  })
}
