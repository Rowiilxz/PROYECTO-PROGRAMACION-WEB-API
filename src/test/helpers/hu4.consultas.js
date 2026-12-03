import { test } from 'node:test'
import assert from 'node:assert/strict'
export function casosConsultas(ctx) {
  test('HU4 bandeja busca códigos, filtra fechas y pagina con contadores', async () => {
    const e = await ctx.crear()
    await ctx.aprobar(e)
    const codigo = (await ctx.Prestamo.findByPk(e.prestamo.id)).codigo
    for (const q of [codigo, e.usuario.correo, e.unidades[0].codigo, e.producto.codigo]) {
      const r = await ctx.request('GET', `/prestamos/bandeja?q=${encodeURIComponent(q)}&limit=1&estado=aprobado`)
      assert.equal(r.status, 200, JSON.stringify(r.datos))
      assert.equal(r.datos.meta.total, 1)
      assert.equal(r.datos.data[0].id, e.prestamo.id)
      assert.equal(r.datos.contadores.aprobado, 1)
      assert.equal(JSON.stringify(r.datos).includes('password'), false)
    }
    const vacio = await ctx.request('GET', `/prestamos/bandeja?productoId=${e.producto.id}&desde=${ctx.sumar(ctx.hoy, 4)}`)
    assert.equal(vacio.datos.meta.total, 0)
    for (const query of ['page=0','limit=999','desde=2026-02-30','estado=otro']) assert.equal((await ctx.request('GET','/prestamos/bandeja?' + query)).status,400)
    assert.equal((await ctx.request('GET', '/prestamos/bandeja?q=' + encodeURIComponent("'; DROP TABLE prestamos; --"))).status, 200)
  })
  test('HU4 bandeja, contadores y vigentes filtran por categoría del producto', async () => {
    const e = await ctx.crear() // el contexto crea productos de categoría 'redes'
    const base = `productoId=${e.producto.id}`
    const coincide = await ctx.request('GET', `/prestamos/bandeja?${base}&categoria=redes`)
    assert.equal(coincide.status, 200, JSON.stringify(coincide.datos))
    assert.equal(coincide.datos.meta.total, 1)
    assert.equal(coincide.datos.data[0].producto.categoria, 'redes')
    assert.equal(coincide.datos.contadores.pendiente, 1)
    const otra = await ctx.request('GET', `/prestamos/bandeja?${base}&categoria=robotica`)
    assert.equal(otra.datos.meta.total, 0)
    assert.equal(otra.datos.contadores.pendiente, 0)
    assert.equal((await ctx.request('GET', `/prestamos/bandeja?${base}&categoria=todas`)).datos.meta.total, 1)
    assert.equal((await ctx.request('GET', '/prestamos/bandeja?categoria=inventada')).status, 400)
    await ctx.aprobar(e)
    await ctx.entregar(e)
    const vigentes = await ctx.request('GET', `/prestamos/vigentes?${base}&categoria=redes`)
    assert.equal(vigentes.datos.meta.total, 1)
    assert.equal(vigentes.datos.resumen.total, 1)
    assert.equal(vigentes.datos.data[0].producto.categoria, 'redes')
    const vigentesOtra = await ctx.request('GET', `/prestamos/vigentes?${base}&categoria=medicion`)
    assert.equal(vigentesOtra.datos.meta.total, 0)
    assert.equal(vigentesOtra.datos.resumen.total, 0)
  })
  test('HU4 vigentes clasifica por fecha pactada en Lima y permite buscar una unidad', async () => {
    const e = await ctx.crear()
    await ctx.aprobar(e)
    await ctx.entregar(e)
    for (const [dias,tipo] of [[-1,'vencido'],[0,'vence_hoy'],[2,'en_curso']]) {
      await ctx.Prestamo.update({ fechaDevolucion: ctx.sumar(ctx.hoy,dias) }, { where: { id: e.prestamo.id } })
      const r = await ctx.request('GET', `/prestamos/vigentes?equipoId=${e.unidades[0].id}`)
      assert.equal(r.status,200,JSON.stringify(r.datos))
      assert.equal(r.datos.data[0].vencimiento,tipo)
      assert.equal(r.datos.resumen.total,1)
    }
    const hoy = await ctx.request('GET', `/prestamos/vigentes?equipoId=${e.unidades[0].id}&vencimiento=hoy`)
    assert.equal(hoy.datos.meta.total,0)
    assert.equal((await ctx.request('GET','/prestamos/vigentes?q=NO-EXISTE-ESTE-CODIGO')).datos.meta.total,0)
    assert.equal((await ctx.request('GET','/prestamos/vigentes?estado=pendiente')).status,400)
  })
  test('HU4 devuelve errores JSON ante cuerpos inválidos y no acepta fechas imposibles', async () => {
    const e = await ctx.crear()
    const r = await fetch(ctx.base + `/prestamos/${e.prestamo.id}/aprobar`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{' })
    assert.equal(r.status, 400)
    assert.equal((await r.json()).success, false)
    await ctx.aprobar(e)
    assert.equal((await ctx.request('PUT', `/prestamos/${e.prestamo.id}/entrega`, { ...ctx.payloadEntrega(e), fechaEntrega: '2026-02-30T12:00:00Z' })).status,400)
    assert.equal((await ctx.request('PUT', `/prestamos/${e.prestamo.id}/entrega`, { ...ctx.payloadEntrega(e), fechaEntrega: `${ctx.hoy}T24:00:00Z` })).status,400)
  })

}
