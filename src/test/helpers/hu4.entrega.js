import { test } from 'node:test'
import assert from 'node:assert/strict'
export function casosEntrega(ctx) {
  test('HU4 entrega solo aprobados, exige accesorios reales y registra estado físico', async () => {
    const e = await ctx.crear()
    const path = `/prestamos/${e.prestamo.id}/entrega`
    assert.equal((await ctx.request('PUT', path, ctx.payloadEntrega(e))).status, 409)
    await ctx.aprobar(e)
    assert.equal((await ctx.request('PUT', path, { ...ctx.payloadEntrega(e), accesoriosEntregados: [] })).status, 400)
    assert.equal((await ctx.request('PUT', path, { ...ctx.payloadEntrega(e), fechaEntrega: `${ctx.sumar(ctx.hoy, 1)}T15:00:00Z` })).status, 400)
    const payload = ctx.payloadEntrega(e); payload.accesoriosEntregados[1].entregado = false
    const r = await ctx.request('PUT', path, payload)
    assert.equal(r.status, 200)
    assert.equal(r.datos.estado, 'activo')
    assert.equal(r.datos.entregadoPor, ctx.encargado.id)
    assert.equal(r.datos.constancia.observacionesEntrega, payload.observacionesEntrega)
    assert.equal(r.datos.constancia.accesoriosEntregados[1].entregado, false)
    assert.equal((await ctx.Equipo.findByPk(e.unidades[0].id)).estado, 'prestado')
    assert.equal((await ctx.request('PUT', path, payload)).status, 409)
  })
  test('HU4 revalida unidad y compromisos después de aprobar', async () => {
    const e = await ctx.crear()
    await ctx.aprobar(e)
    await e.unidades[0].update({ estado: 'mantenimiento' })
    assert.equal((await ctx.request('PUT', `/prestamos/${e.prestamo.id}/entrega`, ctx.payloadEntrega(e))).status, 409)
    await e.unidades[0].update({ estado: 'disponible' })
    await ctx.Prestamo.create({ usuarioId: e.usuario.id, productoId: e.producto.id, equipoId: e.unidades[0].id,
      estado: 'aprobado', fechaInicio: ctx.hoy, fechaDevolucion: ctx.sumar(ctx.hoy, 3) })
    assert.equal((await ctx.request('PUT', `/prestamos/${e.prestamo.id}/entrega`, ctx.payloadEntrega(e))).status, 409)
    assert.equal((await ctx.Prestamo.findByPk(e.prestamo.id)).fechaEntrega, null)
  })
  test('HU4 revierte préstamo y unidad si una escritura de entrega falla', async () => {
    const e = await ctx.crear()
    await ctx.aprobar(e)
    const fallo = () => { throw new Error('Fallo simulado antes de persistir') }
    ctx.Prestamo.addHook('beforeUpdate', 'hu4_fallo_entrega', fallo)
    try {
      const r = await ctx.request('PUT', `/prestamos/${e.prestamo.id}/entrega`, ctx.payloadEntrega(e))
      assert.equal(r.status, 500)
      assert.equal(r.datos.message.includes('simulado'), false)
    } finally { ctx.Prestamo.removeHook('beforeUpdate', 'hu4_fallo_entrega') }
    assert.equal((await ctx.Equipo.findByPk(e.unidades[0].id)).estado, 'disponible')
    assert.equal((await ctx.Prestamo.findByPk(e.prestamo.id)).estado, 'aprobado')
    assert.equal((await ctx.Prestamo.findByPk(e.prestamo.id)).constancia, null)
  })
}
