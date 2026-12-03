import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'

const url = process.env.HU2_TEST_DATABASE_URL
if (!url) {
  test('API HU2 con PostgreSQL aislado', { skip: 'Define HU2_TEST_DATABASE_URL hacia una base local cuyo nombre termine en _test.' }, () => {})
} else {
  const destino = new URL(url)
  if (!['localhost', '127.0.0.1'].includes(destino.hostname) || !destino.pathname.endsWith('_test')) {
    throw new Error('Las pruebas HU2 solo admiten una base local terminada en _test. Nunca uses Neon compartido.')
  }
  process.env.DATABASE_URL = url
  process.env.DATABASE_SSL = 'false'
  process.env.JWT_SECRET = 'hu2-aislado-solo-pruebas'
  const { default: sequelize } = await import('../config/database.js')
  const { default: app } = await import('../../app.js')
  const { Producto, Equipo, Prestamo, Usuario } = await import('../models/relaciones.js')
  const { migrarInventario } = await import('../migrations/hu2.js')
  const { default: jwt } = await import('jsonwebtoken')
  const prefijo = `QA-${randomUUID().slice(0, 8)}`
  let contador = 0
  let server, base, usuarioId
  const tokens = {}

  before(async () => {
    // Esquema anterior a HU2: comprueba que la migración es aditiva e idempotente.
    await sequelize.query(`DO $$ BEGIN CREATE TYPE enum_equipos_estado AS ENUM ('disponible','prestado','mantenimiento'); EXCEPTION WHEN duplicate_object THEN NULL; END $$`)
    await sequelize.query(`CREATE TABLE IF NOT EXISTS productos (id SERIAL PRIMARY KEY, codigo VARCHAR(255) UNIQUE NOT NULL,
      nombre VARCHAR(255) NOT NULL, marca VARCHAR(255), modelo VARCHAR(255), categoria VARCHAR(255), descripcion TEXT,
      imagen VARCHAR(255), "duracionMax" INTEGER, "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(), "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now())`)
    await sequelize.query(`CREATE TABLE IF NOT EXISTS equipos (id SERIAL PRIMARY KEY, nombre VARCHAR(255) NOT NULL,
      codigo VARCHAR(255) UNIQUE NOT NULL, categoria VARCHAR(255), descripcion TEXT, estado enum_equipos_estado DEFAULT 'disponible',
      "productoId" INTEGER REFERENCES productos(id), "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(), "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now())`)
    await sequelize.query(`INSERT INTO productos (codigo,nombre,marca,modelo,categoria) VALUES (:codigo,'Registro previo','Migración',:codigo,'redes')`, { replacements: { codigo: prefijo } })
    await migrarInventario()
    await migrarInventario()
    const previo = await Producto.findOne({ where: { codigo: prefijo } })
    assert.equal(previo.nombre, 'Registro previo')
    assert.deepEqual(previo.fotos, [])
    assert.equal(previo.eliminado, false)
    const usuario = await Usuario.create({ nombre: 'QA HU2', correo: `${prefijo}@test.local`, password: 'hash-no-real', rol: 'estudiante' })
    usuarioId = usuario.id
    for (const rol of ['estudiante', 'encargado']) tokens[rol] = jwt.sign({ id: usuarioId, rol }, process.env.JWT_SECRET, { expiresIn: '10m' })
    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    base = `http://127.0.0.1:${server.address().port}`
  })
  after(async () => {
    if (server) { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)) }
    await sequelize.close()
  })

  async function request(method, path, body, rol = 'encargado') {
    const respuesta = await fetch(base + path, { method, headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(rol ? { Authorization: `Bearer ${tokens[rol]}` } : {})
    }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) })
    const datos = await respuesta.json()
    return { status: respuesta.status, datos }
  }
  async function crear(unidades = 0, extras = {}) {
    const modelo = `${prefijo}-${++contador}`
    const r = await request('POST', '/productos', { nombre: 'Modelo HU2', marca: 'QA', modelo, categoria: 'medicion', fotos: ['/imagenes/qa.jpg'], accesorios: ['Cable'], ...extras })
    assert.equal(r.status, 201, JSON.stringify(r.datos))
    const producto = r.datos
    const lista = []
    for (let i = 0; i < unidades; i++) {
      const unidad = await request('POST', `/productos/${producto.id}/unidades`, { codigo: `${modelo}-${i}`, ubicacion: 'H-102', observaciones: 'Sin daño' })
      assert.equal(unidad.status, 201, JSON.stringify(unidad.datos))
      lista.push(unidad.datos)
    }
    return { producto, unidades: lista }
  }
  async function compromiso(producto, equipoId, estado = 'pendiente') {
    return Prestamo.create({ usuarioId, productoId: producto.id, equipoId, estado,
      fechaInicio: new Date('2030-01-01'), fechaDevolucion: new Date('2030-01-03') })
  }

  test('escrituras e inventario interno requieren JWT y rol encargado; ficha sigue pública', async () => {
    const p = await crear(1)
    assert.equal((await request('GET', `/productos/${p.producto.id}`, undefined, null)).status, 200)
    for (const [method, path, body] of [
      ['POST', '/productos', {}], ['PUT', `/productos/${p.producto.id}`, { nombre: 'No' }],
      ['DELETE', `/productos/${p.producto.id}`], ['PUT', `/productos/${p.producto.id}/condiciones`, { penalizacion: 0 }],
      ['POST', `/productos/${p.producto.id}/unidades`, {}], ['PUT', `/equipos/${p.unidades[0].id}/estado`, { estado: 'de_baja', motivo: 'No' }],
      ['GET', '/productos/inventario']
    ]) {
      assert.equal((await request(method, path, body, null)).status, 401)
      assert.equal((await request(method, path, body, 'estudiante')).status, 403)
    }
  })

  test('alta sin unidades aparece en inventario y no en catálogo; rechaza campos desconocidos e ids inválidos', async () => {
    const p = await crear()
    const interno = await request('GET', `/productos/inventario?q=${p.producto.modelo}`)
    assert.equal(interno.datos.data.length, 1)
    const publico = await request('GET', `/productos?q=${p.producto.modelo}`, undefined, null)
    assert.equal(publico.datos.meta.total, 0)
    assert.equal((await request('POST', '/productos', { nombre: 'Incompleto' })).status, 400)
    assert.equal((await request('PUT', `/productos/${p.producto.id}`, { eliminado: true })).status, 400)
    assert.equal((await request('GET', '/productos/abc', undefined, null)).status, 400)
    assert.equal((await request('PUT', '/productos/2147483648', { nombre: 'No' })).status, 400)
    assert.equal((await request('GET', '/productos/2147483647', undefined, null)).status, 404)
  })

  test('marca y modelo únicos incluso en carreras concurrentes y con distinto uso de mayúsculas', async () => {
    const modelo = `${prefijo}-UNICO`
    const datos = { nombre: 'Duplicado', marca: 'Marca Única', modelo, categoria: 'redes' }
    const respuestas = await Promise.all([request('POST', '/productos', datos), request('POST', '/productos', { ...datos, marca: ' marca única ', modelo: modelo.toLowerCase() })])
    assert.deepEqual(respuestas.map((r) => r.status).sort(), [201, 409])
    const p = await crear()
    assert.equal((await request('PUT', `/productos/${p.producto.id}`, { marca: datos.marca, modelo })).status, 409)
  })

  test('edita fotos y accesorios y mantiene coherente el nombre de las unidades', async () => {
    const p = await crear(1)
    const cambio = await request('PUT', `/productos/${p.producto.id}`, { nombre: 'Nombre corregido', fotos: ['https://ejemplo.test/foto.webp'], accesorios: ['Cable USB', 'Sonda'] })
    assert.equal(cambio.status, 200)
    const detalle = await request('GET', `/productos/${p.producto.id}`, undefined, null)
    assert.equal(detalle.datos.imagen, 'https://ejemplo.test/foto.webp')
    assert.deepEqual(detalle.datos.accesorios, ['Cable USB', 'Sonda'])
    assert.equal((await request('GET', `/equipos/${p.unidades[0].id}`)).datos.nombre, 'Nombre corregido')
  })

  test('condiciones persisten y HU3 aplica la duración del producto al solicitar', async () => {
    const p = await crear(1)
    assert.equal((await request('PUT', `/productos/${p.producto.id}/condiciones`, { duracionMax: 2, requiereAutorizacion: true, admiteRenovacion: false, penalizacion: 0 })).status, 200)
    const condiciones = await request('GET', `/productos/${p.producto.id}/condiciones`, undefined, null)
    assert.deepEqual(condiciones.datos, { duracionMax: 2, requiereAutorizacion: true, admiteRenovacion: false, penalizacion: 0 })
    assert.equal((await request('PUT', `/productos/${p.producto.id}/condiciones`, { duracionMax: -2 })).status, 400)
    const hoy = new Date(); hoy.setUTCHours(0,0,0,0)
    const inicio = new Date(hoy.getTime() + 86400000)
    const fin = new Date(inicio.getTime() + 5 * 86400000)
    assert.equal((await request('POST', '/prestamos', { productoId: p.producto.id, fechaInicio: inicio.toISOString().slice(0,10), fechaDevolucion: fin.toISOString().slice(0,10), curso: 'Circuitos', motivo: 'Práctica de laboratorio de mediciones' }, 'estudiante')).status, 400)
  })

  test('unidades: código único, ubicación editable y vínculo de producto inmutable', async () => {
    const p = await crear(1)
    assert.equal((await request('POST', `/productos/${p.producto.id}/unidades`, { codigo: p.unidades[0].codigo, ubicacion: 'H' })).status, 409)
    assert.equal((await request('PUT', `/equipos/${p.unidades[0].id}`, { ubicacion: 'H-204', observaciones: 'Revisada' })).status, 200)
    assert.equal((await request('PUT', `/equipos/${p.unidades[0].id}`, { productoId: p.producto.id + 1 })).status, 400)
    assert.equal((await request('PUT', `/equipos/${p.unidades[0].id}`, { estado: 'prestado' })).status, 400)
    assert.equal((await request('POST', '/productos/2147483647/unidades', { codigo: `${prefijo}-X`, ubicacion: 'H' })).status, 404)
  })

  test('transiciones exigen motivo, guardan historial y una baja no se reactiva', async () => {
    const p = await crear(1)
    const path = `/equipos/${p.unidades[0].id}/estado`
    assert.equal((await request('PUT', path, { estado: 'mantenimiento' })).status, 400)
    assert.equal((await request('PUT', path, { estado: 'mantenimiento', motivo: 'Sonda dañada' })).status, 200)
    let detalle = (await request('GET', `/productos/${p.producto.id}`)).datos
    assert.equal(detalle.libres, 0)
    assert.equal(detalle.activas, 1)
    assert.equal(detalle.unidades[0].motivoEstado, 'Sonda dañada')
    assert.equal(detalle.unidades[0].historialEstados[0].anterior, 'disponible')
    assert.equal((await request('PUT', path, { estado: 'disponible', motivo: 'Reparada' })).status, 200)
    assert.equal((await request('DELETE', `/equipos/${p.unidades[0].id}`, { motivo: 'Fin de vida útil' })).status, 200)
    detalle = (await request('GET', `/productos/${p.producto.id}`)).datos
    assert.equal(detalle.activas, 0)
    assert.equal(detalle.unidades[0].historialEstados.length, 3)
    assert.equal((await request('PUT', path, { estado: 'disponible', motivo: 'Volver' })).status, 409)
    assert.equal((await request('GET', `/productos?q=${p.producto.modelo}`)).datos.meta.total, 0)
  })

  test('no retira unidades con compromisos asignados ni capacidad necesaria por producto', async () => {
    const p = await crear(1)
    await compromiso(p.producto, null)
    assert.equal((await request('PUT', `/equipos/${p.unidades[0].id}/estado`, { estado: 'mantenimiento', motivo: 'Prueba' })).status, 409)
    assert.equal((await request('DELETE', `/productos/${p.producto.id}`)).status, 409)
    const q = await crear(1)
    await compromiso(q.producto, q.unidades[0].id, 'activo')
    assert.equal((await request('PUT', `/equipos/${q.unidades[0].id}/estado`, { estado: 'de_baja', motivo: 'Prueba' })).status, 409)
    assert.equal((await request('DELETE', `/productos/${q.producto.id}`)).status, 409)
  })

  test('dos retiros concurrentes no dejan sin capacidad una solicitud', async () => {
    const p = await crear(2)
    await compromiso(p.producto, null)
    const respuestas = await Promise.all(p.unidades.map((u) => request('PUT', `/equipos/${u.id}/estado`, { estado: 'mantenimiento', motivo: 'Prueba concurrente' })))
    assert.deepEqual(respuestas.map((r) => r.status).sort(), [200, 409])
  })

  test('eliminación lógica conserva historial y no admite nuevas unidades ni ediciones', async () => {
    const p = await crear(1)
    const historico = await compromiso(p.producto, p.unidades[0].id, 'devuelto')
    assert.equal((await request('DELETE', `/productos/${p.producto.id}`)).status, 200)
    assert.equal((await Producto.findByPk(p.producto.id)).eliminado, true)
    assert.ok(await Prestamo.findByPk(historico.id))
    assert.equal((await request('GET', `/productos/${p.producto.id}`, undefined, null)).status, 404)
    assert.equal((await request('POST', `/productos/${p.producto.id}/unidades`, { codigo: `${prefijo}-ELIM`, ubicacion: 'H' })).status, 404)
    assert.equal((await request('PUT', `/productos/${p.producto.id}`, { nombre: 'No' })).status, 404)
  })

  test('inventario busca por código de unidad, filtra categoría/estado y pagina sin duplicados', async () => {
    const p = await crear(2)
    const consulta = await request('GET', `/productos/inventario?q=${p.unidades[0].codigo}&estado=disponible&categoria=medicion&limit=1&page=1`)
    assert.equal(consulta.status, 200)
    assert.equal(consulta.datos.meta.total, 1)
    assert.equal(consulta.datos.data[0].libres, 2)
    assert.equal(consulta.datos.data[0].total, 2)
    assert.equal(consulta.datos.data[0].id, p.producto.id)
    assert.equal((await request('GET', '/productos/inventario?estado=incorrecto')).status, 400)
    assert.equal((await request('GET', '/productos/inventario?categoria=incorrecta')).status, 400)
    assert.equal((await request('GET', `/equipos?productoId=${p.producto.id}&estado=disponible`)).datos.length, 2)
  })
  test('rechaza JSON malformado y filtros inválidos sin filtrar errores SQL', async () => {
    const respuesta = await fetch(base + '/productos', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens.encargado}` }, body: '{' })
    assert.equal(respuesta.status, 400)
    assert.equal((await respuesta.json()).success, false)
    assert.equal((await request('GET', '/equipos?productoId=abc')).status, 400)
    const ataque = await request('GET', '/productos/inventario?q=' + encodeURIComponent("'; DROP TABLE productos; --"))
    assert.equal(ataque.status, 200)
    assert.ok(await Producto.count())
  })

  test('URLs largas y registros antiguos sin marca o modelo se pueden editar', async () => {
    const p = await crear(0, { imagen: 'https://ejemplo.test/' + 'a'.repeat(500) + '.jpg', fotos: [] })
    const cambio = await request('PUT', `/productos/${p.producto.id}`, { imagen: 'https://ejemplo.test/' + 'b'.repeat(500) + '.jpg' })
    assert.equal(cambio.status, 200)
    assert.ok(cambio.datos.imagen.length > 255)
    const viejo = await Producto.create({ codigo: `${prefijo}-SIN-MARCA`, nombre: 'Registro antiguo' })
    assert.equal((await request('PUT', `/productos/${viejo.id}`, { descripcion: 'Actualizada' })).status, 200)
  })

  // ---- Bloque 3 (alineación HU-2 con el front) ----
  const { ESTADOS } = await import('../utils/inventario.validation.js')
  const { hoyEnLima } = await import('../utils/validarFechas.js')
  // Encargado real en la base: las acciones de HU4 comprueban el rol guardado, no solo el del token.
  async function encargadoReal() {
    const enc = await Usuario.create({ nombre: 'Encargado HU2', correo: `${prefijo}-enc-${++contador}@test.local`, password: 'hash-no-real', rol: 'encargado' })
    return jwt.sign({ id: enc.id, rol: 'encargado' }, process.env.JWT_SECRET, { expiresIn: '10m' })
  }
  async function conToken(method, path, body, token) {
    const r = await fetch(base + path, { method, headers: { Authorization: `Bearer ${token}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) })
    return { status: r.status, datos: await r.json() }
  }
  const resumen = async (p) => {
    const d = (await request('GET', `/productos/${p.producto.id}`, undefined, null)).datos
    return { total: d.total, activas: d.activas, libres: d.libres, estados: d.unidades.map((u) => u.estado).sort() }
  }

  test('HU2 los estados del backend son exactamente los 4 del front (Disponible, Prestada, Mantenimiento, De baja)', async () => {
    // Correspondencia documentada en el README: Disponible=disponible, Prestada=prestado, Mantenimiento=mantenimiento, De baja=de_baja.
    assert.deepEqual([...ESTADOS].sort(), ['de_baja', 'disponible', 'mantenimiento', 'prestado'])
    // Las etiquetas del front no se aceptan tal cual: el front debe enviar el valor del backend.
    for (const etiqueta of ['Disponible', 'Prestada', 'De baja', 'de baja']) {
      assert.equal((await request('GET', `/productos/inventario?estado=${encodeURIComponent(etiqueta)}`)).status, 400, etiqueta)
    }
    const p = await crear(1)
    assert.equal((await request('PUT', `/equipos/${p.unidades[0].id}/estado`, { estado: 'Mantenimiento', motivo: 'Etiqueta' })).status, 400)
    // 'prestado' solo se alcanza registrando una entrega (HU4), nunca a mano.
    assert.equal((await request('PUT', `/equipos/${p.unidades[0].id}/estado`, { estado: 'prestado', motivo: 'A mano' })).status, 400)
  })

  test('HU2 contador: total, activas y disponibles con unidades en los 4 estados y tras entrega/devolución', async () => {
    const p = await crear(4)
    const [libre, taller, baja, prestar] = p.unidades
    assert.deepEqual(await resumen(p), { total: 4, activas: 4, libres: 4, estados: ['disponible', 'disponible', 'disponible', 'disponible'] })
    assert.equal((await request('PUT', `/equipos/${taller.id}/estado`, { estado: 'mantenimiento', motivo: 'Calibración' })).status, 200)
    assert.equal((await request('PUT', `/equipos/${baja.id}/estado`, { estado: 'de_baja', motivo: 'Pantalla rota' })).status, 200)

    // Préstamo real: solicitud (estudiante) -> aprobación con unidad -> entrega (encargado).
    const tokenEnc = await encargadoReal()
    const hoy = hoyEnLima()
    const manana = new Date(Date.parse(hoy + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10)
    const sol = await request('POST', '/prestamos', { productoId: p.producto.id, fechaInicio: hoy, fechaDevolucion: manana, curso: 'Circuitos', motivo: 'Práctica de laboratorio de mediciones' }, 'estudiante')
    assert.equal(sol.status, 201, JSON.stringify(sol.datos))
    // Aprobada pero sin entregar: la unidad sigue físicamente disponible (igual que en el front, que la marca Prestada al entregar).
    assert.equal((await conToken('PUT', `/prestamos/${sol.datos.id}/aprobar`, { equipoId: prestar.id }, tokenEnc)).status, 200)
    assert.equal((await resumen(p)).libres, 2)
    const entrega = await conToken('PUT', `/prestamos/${sol.datos.id}/entrega`, { fechaEntrega: new Date().toISOString(), accesoriosEntregados: [{ nombre: 'Cable', entregado: true }] }, tokenEnc)
    assert.equal(entrega.status, 200, JSON.stringify(entrega.datos))

    assert.deepEqual(await resumen(p), { total: 4, activas: 3, libres: 1, estados: ['de_baja', 'disponible', 'mantenimiento', 'prestado'] })
    for (const estado of ESTADOS) {
      const r = await request('GET', `/productos/inventario?q=${p.producto.modelo}&estado=${estado}`)
      assert.equal(r.datos.meta.total, 1, estado)
      assert.deepEqual([r.datos.data[0].total, r.datos.data[0].activas, r.datos.data[0].libres], [4, 3, 1], estado)
    }
    const catalogo = await request('GET', `/productos?q=${p.producto.modelo}&disponibilidad=libres`, undefined, null)
    assert.equal(catalogo.datos.meta.total, 1)
    assert.equal(catalogo.datos.data[0].libres, 1)

    // Devolución y fin de mantenimiento devuelven las unidades al contador; la baja no vuelve.
    assert.equal((await conToken('PUT', `/prestamos/${sol.datos.id}/devolucion`, undefined, tokenEnc)).status, 200)
    assert.equal((await resumen(p)).libres, 2)
    assert.equal((await request('PUT', `/equipos/${taller.id}/estado`, { estado: 'disponible', motivo: 'Calibrado' })).status, 200)
    assert.deepEqual(await resumen(p), { total: 4, activas: 3, libres: 3, estados: ['de_baja', 'disponible', 'disponible', 'disponible'] })
    // Sin unidades libres el catálogo lo sigue mostrando (tiene activas) pero no con disponibilidad=libres.
    for (const u of [libre, prestar, taller]) assert.equal((await request('PUT', `/equipos/${u.id}/estado`, { estado: 'mantenimiento', motivo: 'Revisión' })).status, 200)
    assert.equal((await request('GET', `/productos?q=${p.producto.modelo}`, undefined, null)).datos.meta.total, 1)
    assert.equal((await request('GET', `/productos?q=${p.producto.modelo}&disponibilidad=libres`, undefined, null)).datos.meta.total, 0)
  })

  test('HU2 un producto eliminado desaparece de ficha, catálogo, inventario, condiciones y solicitudes', async () => {
    const p = await crear(2)
    assert.equal((await request('GET', `/productos/${p.producto.id}/condiciones`, undefined, null)).status, 200)
    assert.equal((await request('DELETE', `/productos/${p.producto.id}`)).status, 200)
    assert.equal((await request('GET', `/productos/${p.producto.id}`, undefined, null)).status, 404)
    assert.equal((await request('GET', `/productos/${p.producto.id}/condiciones`, undefined, null)).status, 404)
    assert.equal((await request('GET', `/productos?q=${p.producto.modelo}`, undefined, null)).datos.meta.total, 0)
    assert.equal((await request('GET', `/productos/inventario?q=${p.producto.modelo}`)).datos.meta.total, 0)
    assert.equal((await request('GET', `/productos/inventario?q=${p.unidades[0].codigo}`)).datos.meta.total, 0)
    const hoy = hoyEnLima()
    const sol = await request('POST', '/prestamos', { productoId: p.producto.id, fechaInicio: hoy, fechaDevolucion: hoy, curso: 'Circuitos', motivo: 'Práctica de laboratorio de mediciones' }, 'estudiante')
    assert.equal(sol.status, 404, JSON.stringify(sol.datos))
    // La marca y modelo quedan libres para un producto nuevo.
    const nuevo = await request('POST', '/productos', { nombre: 'Reemplazo', marca: 'QA', modelo: p.producto.modelo, categoria: 'medicion' })
    assert.equal(nuevo.status, 201, JSON.stringify(nuevo.datos))
  })

}
