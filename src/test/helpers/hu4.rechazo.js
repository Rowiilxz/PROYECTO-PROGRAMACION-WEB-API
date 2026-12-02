import { test } from 'node:test'
import assert from 'node:assert/strict'
export function casosRechazo(ctx) {
  test('HU4 exige detalle para Otro y deja el motivo visible al propietario', async () => {
    const e = await ctx.crear()
    const path = `/prestamos/${e.prestamo.id}/rechazar`
    assert.equal((await ctx.request('PUT', path, { motivoRechazo: 'Otro' })).status, 400)
    assert.equal((await ctx.Prestamo.findByPk(e.prestamo.id)).estado, 'pendiente')
    assert.equal((await ctx.request('PUT', path, { motivoRechazo: 'Otro', detalle: 'Falta especificar el curso' })).status, 200)
    const vista = await ctx.request('GET', `/prestamos/${e.prestamo.id}`, undefined, e.usuario)
    assert.equal(vista.datos.motivoRechazo, 'Otro: Falta especificar el curso')
    assert.equal((await ctx.request('PUT', path, { motivoRechazo: 'Otro motivo' })).status, 409)
    assert.equal((await ctx.request('DELETE', `/prestamos/${e.prestamo.id}`)).status, 409)
    assert.equal((await ctx.request('DELETE', `/prestamos/${e.prestamo.id}/retirar`, undefined, e.usuario)).status, 409)
  })
  test('HU4 reprograma solo pendientes, con fechas reales y duración máxima', async () => {
    const e = await ctx.crear()
    const path = `/prestamos/${e.prestamo.id}/reprogramar`
    assert.equal((await ctx.request('PUT', path, { fechaInicio: ctx.hoy, fechaDevolucion: ctx.sumar(ctx.hoy, 9) })).status, 409)
    assert.equal((await ctx.request('PUT', path, { fechaInicio: '2026-02-30', fechaDevolucion: ctx.hoy })).status, 400)
    const r = await ctx.request('PUT', path, { fechaInicio: ctx.sumar(ctx.hoy, 1), fechaDevolucion: ctx.sumar(ctx.hoy, 3) })
    assert.equal(r.status, 200)
    assert.equal(r.datos.estado, 'pendiente')
    assert.equal(r.datos.fechaInicio.slice(0,10), ctx.sumar(ctx.hoy, 1))
    await ctx.aprobar(e)
    assert.equal((await ctx.request('PUT', path, { fechaInicio: ctx.sumar(ctx.hoy, 1), fechaDevolucion: ctx.sumar(ctx.hoy, 2) })).status, 409)
  })
}
