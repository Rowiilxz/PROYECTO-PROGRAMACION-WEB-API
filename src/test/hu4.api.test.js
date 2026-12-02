import { test, after } from 'node:test'
import assert from 'node:assert/strict'

if (!process.env.HU4_TEST_DATABASE_URL) {
  test('API HU4 con PostgreSQL aislado', { skip: 'Define HU4_TEST_DATABASE_URL hacia una base local terminada en _test.' }, () => {})
} else {
  const { prepararHu4 } = await import('./helpers/hu4.contexto.js')
  const ctx = await prepararHu4()
  after(ctx.cerrar)
  test('HU4 migra registros anteriores sin inventar constancias', async () => {
    const viejo = await ctx.Prestamo.findByPk(ctx.legadoId)
    assert.equal(viejo.estado, 'devuelto')
    assert.match(viejo.codigo, /^PRE-/)
    assert.equal(viejo.constancia, null)
    assert.equal(viejo.fechaDevolucionReal, null)
    const usuario = await ctx.Usuario.findByPk(ctx.legadoUsuarioId)
    assert.equal(Number(usuario.deudaPendiente), 0)
    assert.equal((await ctx.request('GET', `/prestamos/${viejo.id}/constancia`, undefined, usuario)).status, 404)
  })
  const { casosAprobacion } = await import('./helpers/hu4.aprobacion.js')
  casosAprobacion(ctx)

  const { casosRechazo } = await import('./helpers/hu4.rechazo.js')
  casosRechazo(ctx)

  const { casosDisponibilidad } = await import('./helpers/hu4.disponibilidad.js')
  casosDisponibilidad(ctx)

  const { casosEntrega } = await import('./helpers/hu4.entrega.js')
  casosEntrega(ctx)

  const { casosConstancia } = await import('./helpers/hu4.constancia.js')
  casosConstancia(ctx)

  const { casosConsultas } = await import('./helpers/hu4.consultas.js')
  casosConsultas(ctx)

  const { casosConcurrencia } = await import('./helpers/hu4.concurrencia.js')
  casosConcurrencia(ctx)

}
