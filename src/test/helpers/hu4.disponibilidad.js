import { test } from 'node:test'
import assert from 'node:assert/strict'
export function casosDisponibilidad(ctx) {
  test('HU4 devuelve ubicación, detecta compromisos y no acepta unidades de otro modelo', async () => {
    const e = await ctx.crear()
    const ajeno = await ctx.crear()
    const path = `/prestamos/${e.prestamo.id}`
    const listado = await ctx.request('GET', path + '/unidades-disponibles')
    assert.equal(listado.status, 200)
    assert.equal(listado.datos[0].ubicacion, 'H-204')
    assert.equal((await ctx.request('PUT', path + '/aprobar', { equipoId: ajeno.unidades[0].id })).status, 409)
    await ctx.Equipo.update({ estado: 'mantenimiento' }, { where: { id: e.unidades[0].id } })
    assert.equal((await ctx.request('PUT', path + '/aprobar', { equipoId: e.unidades[0].id })).status, 409)
    await ctx.Equipo.update({ estado: 'de_baja' }, { where: { id: e.unidades[0].id } })
    assert.equal((await ctx.request('GET', path + '/unidades-disponibles')).datos.length, 1)
  })
  test('HU4 lee fechas actuales de compromisos, incluidas renovaciones, sin doble asignación', async () => {
    const e = await ctx.crear({ cantidad: 1 })
    const otro = await ctx.Prestamo.create({ usuarioId: e.usuario.id, productoId: e.producto.id, equipoId: e.unidades[0].id,
      estado: 'aprobado', fechaInicio: ctx.hoy, fechaDevolucion: ctx.sumar(ctx.hoy, 2) })
    assert.equal((await ctx.request('PUT', `/prestamos/${e.prestamo.id}/aprobar`, { equipoId: e.unidades[0].id })).status, 409)
    await otro.update({ fechaInicio: ctx.sumar(ctx.hoy, -2), fechaDevolucion: ctx.sumar(ctx.hoy, -1), estado: 'activo' })
    await e.unidades[0].update({ estado: 'prestado' })
    assert.equal((await ctx.request('GET', `/prestamos/${e.prestamo.id}/unidades-disponibles`)).datos.length, 0)
    await otro.update({ fechaDevolucion: ctx.sumar(ctx.hoy, 4) })
    assert.equal((await ctx.request('PUT', `/prestamos/${e.prestamo.id}/aprobar`, { equipoId: e.unidades[0].id })).status, 409)
  })
  test('HU2 respeta una unidad aprobada aunque todavía esté físicamente disponible', async () => {
    const e = await ctx.crear()
    await ctx.aprobar(e)
    assert.equal((await ctx.request('PUT', `/equipos/${e.unidades[0].id}/estado`, { estado: 'mantenimiento', motivo: 'Prueba' })).status, 409)
    assert.equal((await ctx.request('DELETE', `/productos/${e.producto.id}`)).status, 409)
  })
}
