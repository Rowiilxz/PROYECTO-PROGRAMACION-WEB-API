import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'

export async function prepararHu4() {
  const url = new URL(process.env.HU4_TEST_DATABASE_URL)
  if (!['localhost','127.0.0.1'].includes(url.hostname) || !url.pathname.endsWith('_test')) throw new Error('HU4 solo se prueba en una base local terminada en _test.')
  process.env.DATABASE_URL = url.href
  process.env.DATABASE_SSL = 'false'
  process.env.JWT_SECRET = 'hu4-solo-pruebas-locales'
  const { default: db } = await import('../../config/database.js')
  const { default: app } = await import('../../../app.js')
  const modelos = await import('../../models/relaciones.js')
  const { migrarAprobaciones } = await import('../../migrations/hu4.js')
  const { default: jwt } = await import('jsonwebtoken')
  const { hoyEnLima } = await import('../../utils/validarFechas.js')
  const prefijo = `H4-${randomUUID().slice(0,8)}`
  let numero = 0
  let server
  try {
    await db.query(`DO $$ BEGIN CREATE TYPE enum_usuarios_rol AS ENUM ('estudiante','profesor','encargado'); EXCEPTION WHEN duplicate_object THEN NULL; END $$`)
    await db.query(`DO $$ BEGIN CREATE TYPE enum_usuarios_estado AS ENUM ('pendiente','activo'); EXCEPTION WHEN duplicate_object THEN NULL; END $$`)
    await db.query(`DO $$ BEGIN CREATE TYPE enum_prestamos_estado AS ENUM ('pendiente','activo','devuelto','rechazado'); EXCEPTION WHEN duplicate_object THEN NULL; END $$`)
    await db.query(`CREATE TABLE IF NOT EXISTS usuarios (id SERIAL PRIMARY KEY, nombre VARCHAR(255) NOT NULL, correo VARCHAR(255) UNIQUE NOT NULL,
      password VARCHAR(255) NOT NULL, rol enum_usuarios_rol NOT NULL, estado enum_usuarios_estado DEFAULT 'activo',
      "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(), "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now())`)
    await db.query(`CREATE TABLE IF NOT EXISTS prestamos (id SERIAL PRIMARY KEY, "fechaInicio" TIMESTAMPTZ NOT NULL, "fechaDevolucion" TIMESTAMPTZ,
      estado enum_prestamos_estado DEFAULT 'pendiente', curso VARCHAR(255), motivo TEXT, "motivoRechazo" TEXT,
      "usuarioId" INTEGER REFERENCES usuarios(id), "productoId" INTEGER, "equipoId" INTEGER,
      "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(), "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now())`)
    const [usuarios] = await db.query(`INSERT INTO usuarios(nombre,correo,password,rol) VALUES ('Legado',:correo,'hash-local','estudiante') RETURNING id`, { replacements: { correo: `${prefijo}-legado@test.local` } })
    const [anteriores] = await db.query(`INSERT INTO prestamos ("fechaInicio","fechaDevolucion",estado,"usuarioId") VALUES ('2026-01-01','2026-01-02','devuelto',:id) RETURNING id`, { replacements: { id: usuarios[0].id } })
    await migrarAprobaciones()
    await migrarAprobaciones()
    const encargado = await modelos.Usuario.create({ nombre: 'Encargado HU4', correo: `${prefijo}-enc@test.local`, password: 'hash-local', rol: 'encargado' })
    server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const base = `http://127.0.0.1:${server.address().port}`
    const request = async (method, path, body, actor = encargado) => {
      const token = actor ? jwt.sign({ id: actor.id, rol: actor.rol }, process.env.JWT_SECRET, { expiresIn: '10m' }) : null
      const r = await fetch(base + path, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) })
      return { status: r.status, datos: await r.json() }
    }
    const sumar = (dia, cantidad) => { const fecha = new Date(`${dia}T00:00:00Z`); fecha.setUTCDate(fecha.getUTCDate() + cantidad); return fecha.toISOString().slice(0,10) }
    const hoy = hoyEnLima()
    const crear = async (opciones = {}) => {
      const marca = `${prefijo}-${++numero}`
      const usuario = await modelos.Usuario.create({ nombre: `Estudiante ${marca}`, correo: `${marca}@test.local`, password: 'hash-local', rol: 'estudiante' })
      const producto = await modelos.Producto.create({ codigo: marca, nombre: `Producto ${marca}`, marca, modelo: 'QA', categoria: 'redes',
        accesorios: opciones.accesorios || ['Cable','Sonda'], duracionMax: opciones.duracionMax ?? 7, requiereAutorizacion: opciones.autorizacion || false })
      const unidades = []
      for (let i = 0; i < (opciones.cantidad ?? 2); i++) unidades.push(await modelos.Equipo.create({ nombre: producto.nombre, codigo: `${marca}-${i}`, ubicacion: 'H-204', productoId: producto.id }))
      const desde = opciones.desde || hoy
      const hasta = opciones.hasta || sumar(desde, 2)
      const r = await request('POST', '/prestamos', { productoId: producto.id, fechaInicio: desde, fechaDevolucion: hasta, curso: 'Circuitos', motivo: `Práctica de laboratorio ${marca}` }, usuario)
      assert.equal(r.status, 201, JSON.stringify(r.datos))
      return { usuario, producto, unidades, prestamo: r.datos }
    }
    const aprobar = async (e, extra = {}) => {
      const r = await request('PUT', `/prestamos/${e.prestamo.id}/aprobar`, { equipoId: e.unidades[0].id, ...extra })
      assert.equal(r.status, 200, JSON.stringify(r.datos)); return r.datos
    }
    const payloadEntrega = (e) => ({ fechaEntrega: new Date().toISOString(), accesoriosEntregados: e.producto.accesorios.map((nombre) => ({ nombre, entregado: true })), observacionesEntrega: 'Sin daños iniciales' })
    const entregar = async (e) => {
      const r = await request('PUT', `/prestamos/${e.prestamo.id}/entrega`, payloadEntrega(e))
      assert.equal(r.status, 200, JSON.stringify(r.datos)); return r.datos
    }
    return { ...modelos, db, base, request, crear, aprobar, entregar, payloadEntrega, encargado, hoy, sumar,
      legadoId: anteriores[0].id, legadoUsuarioId: usuarios[0].id,
      cerrar: async () => { server.closeAllConnections(); await new Promise((r) => server.close(r)); await db.close() } }
  } catch (error) {
    if (server) server.close()
    await db.close()
    throw error
  }
}
