import { randomUUID } from 'node:crypto'
import { Op } from 'sequelize'
import sequelize from '../config/database.js'
import { Producto, Equipo, Prestamo } from '../models/relaciones.js'
import { ErrorInventario } from '../utils/inventario.validation.js'

export async function productoVigente(id, transaction) {
  const producto = await Producto.findOne({ where: { id, eliminado: false }, transaction,
    ...(transaction ? { lock: transaction.LOCK.UPDATE } : {}) })
  if (!producto) throw new ErrorInventario(404, 'El producto no existe.')
  return producto
}

async function comprobarModelo(datos, ignorarId, transaction) {
  if (!datos.marca?.trim() || !datos.modelo?.trim()) return
  const where = { eliminado: false, [Op.and]: [
    sequelize.where(sequelize.fn('lower', sequelize.fn('btrim', sequelize.col('marca'))), datos.marca.trim().toLowerCase()),
    sequelize.where(sequelize.fn('lower', sequelize.fn('btrim', sequelize.col('modelo'))), datos.modelo.trim().toLowerCase())
  ] }
  if (ignorarId) where.id = { [Op.ne]: ignorarId }
  if (await Producto.findOne({ where, transaction })) throw new ErrorInventario(409, 'Ya existe un producto con esa marca y modelo.')
}

export async function crearProducto(datos) {
  return sequelize.transaction(async (transaction) => {
    await comprobarModelo(datos, null, transaction)
    return Producto.create({ ...datos, codigo: datos.codigo || `INV-${randomUUID().slice(0, 8).toUpperCase()}` }, { transaction })
  })
}

export async function editarProducto(id, datos) {
  return sequelize.transaction(async (transaction) => {
    const producto = await productoVigente(id, transaction)
    await comprobarModelo({ marca: datos.marca ?? producto.marca, modelo: datos.modelo ?? producto.modelo }, id, transaction)
    await producto.update(datos, { transaction })
    await Equipo.update({ nombre: producto.nombre, categoria: producto.categoria, descripcion: producto.descripcion }, { where: { productoId: id }, transaction })
    return producto
  })
}

export async function eliminarProducto(id) {
  return sequelize.transaction(async (transaction) => {
    const producto = await productoVigente(id, transaction)
    const unidades = await Equipo.findAll({ where: { productoId: id }, transaction, lock: transaction.LOCK.UPDATE })
    const compromisos = await Prestamo.count({ where: { estado: { [Op.in]: ['pendiente', 'aprobado', 'activo'] },
      [Op.or]: [{ productoId: id }, { equipoId: { [Op.in]: unidades.map((u) => u.id) } }] }, transaction })
    if (compromisos || unidades.some((u) => u.estado === 'prestado')) throw new ErrorInventario(409, 'El producto tiene préstamos o solicitudes pendientes.')
    for (const unidad of unidades) {
      if (unidad.estado === 'de_baja') continue
      const motivo = 'Baja por eliminación del producto'
      await unidad.update({ estado: 'de_baja', motivoEstado: motivo,
        historialEstados: [...(unidad.historialEstados || []), { anterior: unidad.estado, estado: 'de_baja', motivo, fecha: new Date().toISOString() }] }, { transaction })
    }
    await producto.update({ eliminado: true }, { transaction })
    return { eliminado: true, id }
  })
}

export function condicionesDe(producto) {
  return { duracionMax: producto.duracionMax, requiereAutorizacion: producto.requiereAutorizacion,
    admiteRenovacion: producto.admiteRenovacion, penalizacion: Number(producto.penalizacion) }
}

export async function leerCondiciones(id) {
  return condicionesDe(await productoVigente(id))
}

export async function guardarCondiciones(id, datos) {
  return sequelize.transaction(async (transaction) => {
    const producto = await productoVigente(id, transaction)
    await producto.update(datos, { transaction })
    return condicionesDe(producto)
  })
}
