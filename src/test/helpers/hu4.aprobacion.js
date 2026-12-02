import { test } from 'node:test'
import assert from 'node:assert/strict'
export function casosAprobacion(ctx) {
  test('HU4 aprueba, asigna código y unidad, sin registrar entrega implícita', async () => {
    const e = await ctx.crear()
    const p = await ctx.aprobar(e, { motivoAprobacion: 'Práctica verificada' })
    assert.equal(p.estado, 'aprobado')
    assert.equal(p.aprobadoPor, ctx.encargado.id)
    assert.equal(p.equipoId, e.unidades[0].id)
    assert.equal(p.motivoAprobacion, 'Práctica verificada')
    assert.match(p.codigo, /^PRE-\d{4}-\d+$/)
    assert.equal(p.fechaEntrega, null)
    assert.equal((await ctx.Equipo.findByPk(p.equipoId)).estado, 'disponible')
    assert.equal((await ctx.request('PUT', `/prestamos/${p.id}/aprobar`, { equipoId: e.unidades[1].id })).status, 409)
  })
  test('HU4 revalida deuda, cuenta y condiciones al confirmar', async () => {
    const e = await ctx.crear({ autorizacion: true })
    const path = `/prestamos/${e.prestamo.id}/aprobar`
    assert.equal((await ctx.request('PUT', path, { equipoId: e.unidades[0].id })).status, 400)
    await e.usuario.update({ deudaPendiente: 15 })
    assert.equal((await ctx.request('PUT', path, { equipoId: e.unidades[0].id, autorizacionVerificada: true })).status, 409)
    await e.usuario.update({ deudaPendiente: 0, estado: 'pendiente' })
    assert.equal((await ctx.request('PUT', path, { equipoId: e.unidades[0].id, autorizacionVerificada: true })).status, 409)
    await e.usuario.update({ estado: 'activo' })
    await e.producto.update({ duracionMax: 1 })
    assert.equal((await ctx.request('PUT', path, { equipoId: e.unidades[0].id, autorizacionVerificada: true })).status, 409)
    assert.equal((await ctx.Prestamo.findByPk(e.prestamo.id)).estado, 'pendiente')
  })
  test('HU4 exige token, rol y encargado actual habilitado', async () => {
    const e = await ctx.crear()
    for (const [method,path,body] of [
      ['GET','/prestamos/bandeja'], ['GET','/prestamos/vigentes'], ['GET',`/prestamos/${e.prestamo.id}/unidades-disponibles`],
      ['PUT',`/prestamos/${e.prestamo.id}/aprobar`,{equipoId:e.unidades[0].id}], ['PUT',`/prestamos/${e.prestamo.id}/entrega`,ctx.payloadEntrega(e)]
    ]) {
      assert.equal((await ctx.request(method,path,body,null)).status,401)
      assert.equal((await ctx.request(method,path,body,e.usuario)).status,403)
    }
    await ctx.encargado.update({ estado: 'pendiente' })
    try { assert.equal((await ctx.request('PUT', `/prestamos/${e.prestamo.id}/aprobar`, { equipoId: e.unidades[0].id })).status, 403) }
    finally { await ctx.encargado.update({ estado: 'activo' }) }
  })
}
