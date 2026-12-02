import { Op } from 'sequelize'
import { TRANSICIONES, comprobarCapacidad } from '../utils/compromisosInventario.js'
import sequelize from '../config/database.js'
import { Equipo, Prestamo } from '../models/relaciones.js'
import RepositoryBase from './RepositoryBase.js'
import { ErrorInventario } from '../utils/inventario.validation.js'
import { productoVigente } from './inventario.repository.js'

const repository = new RepositoryBase(Equipo)

// Los nombres del modelo se obtienen del producto, no se duplican desde el body.
repository.create = async (datos) => sequelize.transaction(async (transaction) => {
  const producto = datos.productoId ? await productoVigente(datos.productoId, transaction) : null
  return Equipo.create({ ...datos, estado: 'disponible', ...(producto ? {
    productoId: producto.id, nombre: producto.nombre, categoria: producto.categoria, descripcion: producto.descripcion
  } : {}) }, { transaction })
})

repository.editar = async (id, datos) => sequelize.transaction(async (transaction) => {
  // Leer el vínculo y bloquear primero el producto mantiene el mismo orden de bloqueo.
  const referencia = await Equipo.findByPk(id, { transaction })
  if (!referencia) throw new ErrorInventario(404, 'La unidad no existe.')
  if (referencia.productoId) await productoVigente(referencia.productoId, transaction)
  const unidad = await Equipo.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE })
  if (datos.productoId !== undefined && datos.productoId !== unidad.productoId) throw new ErrorInventario(400, 'No puedes cambiar el producto de una unidad.')
  if (unidad.productoId && ['nombre', 'categoria', 'descripcion'].some((campo) => datos[campo] !== undefined)) {
    throw new ErrorInventario(400, 'Edita los datos del modelo desde productos.')
  }
  if (datos.codigo && datos.codigo !== unidad.codigo && await Prestamo.count({ where: { equipoId: id }, transaction })) {
    throw new ErrorInventario(409, 'No puedes cambiar el código de una unidad con historial de préstamos.')
  }
  const cambios = { ...datos }
  delete cambios.productoId
  return unidad.update(cambios, { transaction })
})

repository.cambiarEstado = async (id, { estado, motivo }) => sequelize.transaction(async (transaction) => {
  const referencia = await Equipo.findByPk(id, { transaction })
  if (!referencia) throw new ErrorInventario(404, 'La unidad no existe.')
  if (referencia.productoId) await productoVigente(referencia.productoId, transaction)
  const unidades = await Equipo.findAll({ where: referencia.productoId ? { productoId: referencia.productoId } : { id }, transaction, lock: transaction.LOCK.UPDATE, order: [['id', 'ASC']] })
  const unidad = unidades.find((u) => u.id === id)
  if (!TRANSICIONES[unidad.estado]?.includes(estado)) throw new ErrorInventario(409, 'La transición no está permitida. Una unidad prestada debe devolverse y una baja es definitiva.')
  const prestamos = await Prestamo.findAll({ where: { estado: { [Op.in]: ['pendiente', 'aprobado', 'activo'] },
    [Op.or]: [ ...(unidad.productoId ? [{ productoId: unidad.productoId }] : []), { equipoId: { [Op.in]: unidades.map((u) => u.id) } } ] }, transaction })
  if (prestamos.some((p) => p.equipoId === id)) throw new ErrorInventario(409, 'La unidad tiene un préstamo o solicitud asignados.')
  if (estado !== 'disponible') comprobarCapacidad(unidades, prestamos, id)
  const anterior = unidad.estado
  await unidad.update({ estado, motivoEstado: motivo,
    historialEstados: [...(unidad.historialEstados || []), { anterior, estado, motivo, fecha: new Date().toISOString() }] }, { transaction })
  return unidad
})

export default repository
