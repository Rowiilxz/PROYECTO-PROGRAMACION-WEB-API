import { test } from 'node:test'
import assert from 'node:assert/strict'
export function casosConstancia(ctx) {
  test('HU4 conserva la misma constancia para propietario y encargado tras la devolución', async () => {
    const e = await ctx.crear()
    const ajeno = await ctx.crear()
    const path = `/prestamos/${e.prestamo.id}/constancia`
    assert.equal((await ctx.request('GET', path, undefined, e.usuario)).status, 404)
    await ctx.aprobar(e)
    await ctx.entregar(e)
    const emitida = (await ctx.request('GET', path, undefined, e.usuario)).datos
    assert.equal((await ctx.request('GET', path, undefined, ajeno.usuario)).status, 403)
    assert.equal((await ctx.request('GET', path, undefined, null)).status, 401)
    assert.equal(JSON.stringify(emitida).includes('password'), false)
    await e.producto.update({ nombre: 'Cambio posterior', penalizacion: 99 })
    const devolucion = await ctx.request('PUT', `/prestamos/${e.prestamo.id}/estado`, { estado: 'devuelto' })
    assert.equal(devolucion.status, 200)
    assert.equal(devolucion.datos.fechaDevolucion.slice(0,10), ctx.sumar(ctx.hoy, 2))
    assert.ok(devolucion.datos.fechaDevolucionReal)
    assert.deepEqual((await ctx.request('GET', path)).datos, emitida)
    assert.deepEqual((await ctx.request('GET', path, undefined, e.usuario)).datos, emitida)
    assert.equal((await ctx.request('DELETE', `/prestamos/${e.prestamo.id}`)).status, 409)
    assert.equal((await ctx.request('PUT', `/prestamos/${e.prestamo.id}/entrega`, ctx.payloadEntrega(e))).status, 409)
    assert.deepEqual((await ctx.Prestamo.findByPk(e.prestamo.id)).constancia, emitida)
  })
  test('HU4 la ruta estado delega y no aprueba al intentar entregar un pendiente', async () => {
    const e = await ctx.crear()
    const path = `/prestamos/${e.prestamo.id}/estado`
    assert.equal((await ctx.request('PUT', path, { estado: 'activo', ...ctx.payloadEntrega(e) })).status, 409)
    assert.equal((await ctx.request('PUT', path, { estado: 'aprobado', equipoId: e.unidades[0].id })).status, 200)
    assert.equal((await ctx.request('PUT', path, { estado: 'activo', ...ctx.payloadEntrega(e) })).status, 200)
  })
}
