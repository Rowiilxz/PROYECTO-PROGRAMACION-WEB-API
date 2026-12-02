import { test } from 'node:test'
import assert from 'node:assert/strict'
export function casosConcurrencia(ctx) {
  test('HU4 dos aprobaciones simultáneas no asignan la misma unidad en el mismo rango', async () => {
    const e = await ctx.crear({ cantidad: 1 })
    const otro = await ctx.Prestamo.create({ usuarioId: e.usuario.id, productoId: e.producto.id, fechaInicio: ctx.hoy, fechaDevolucion: ctx.sumar(ctx.hoy,2) })
    const respuestas = await Promise.all([e.prestamo.id,otro.id].map((id) => ctx.request('PUT', `/prestamos/${id}/aprobar`, { equipoId:e.unidades[0].id })))
    assert.deepEqual(respuestas.map((r) => r.status).sort(),[200,409])
  })
  test('HU4 doble entrega simultánea produce una sola constancia y un solo cambio físico', async () => {
    const e = await ctx.crear()
    await ctx.aprobar(e)
    const datos = ctx.payloadEntrega(e)
    const respuestas = await Promise.all([1,2].map(() => ctx.request('PUT', `/prestamos/${e.prestamo.id}/entrega`,datos)))
    assert.deepEqual(respuestas.map((r) => r.status).sort(),[200,409])
    const unidad = await ctx.Equipo.findByPk(e.unidades[0].id)
    assert.equal(unidad.historialEstados.filter((h) => h.estado === 'prestado').length,1)
  })
  test('HU4 aprobar y retirar simultáneamente deja un único resultado válido', async () => {
    const e = await ctx.crear()
    const [aprobacion,retiro] = await Promise.all([
      ctx.request('PUT', `/prestamos/${e.prestamo.id}/aprobar`,{equipoId:e.unidades[0].id}),
      ctx.request('DELETE', `/prestamos/${e.prestamo.id}/retirar`,undefined,e.usuario)
    ])
    const guardado = await ctx.Prestamo.findByPk(e.prestamo.id)
    if (aprobacion.status === 200) { assert.ok([404,409].includes(retiro.status)); assert.equal(guardado.estado,'aprobado') }
    else { assert.equal(retiro.status,200); assert.equal(guardado,null) }
  })
  test('HU4 aprobar y enviar una unidad a mantenimiento no se pisan con HU2', async () => {
    const e = await ctx.crear({ cantidad: 2 })
    const [aprobacion,mantenimiento] = await Promise.all([
      ctx.request('PUT', `/prestamos/${e.prestamo.id}/aprobar`,{equipoId:e.unidades[0].id}),
      ctx.request('PUT', `/equipos/${e.unidades[0].id}/estado`,{estado:'mantenimiento',motivo:'Prueba de carrera'})
    ])
    assert.deepEqual([aprobacion.status,mantenimiento.status].sort(),[200,409])
  })
}
