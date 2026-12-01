import sequelize from '../config/database.js'
import { Equipo } from '../models/relaciones.js'
import RepositoryBase from './RepositoryBase.js'
import { productoVigente } from './inventario.repository.js'

const repository = new RepositoryBase(Equipo)

// Los nombres del modelo se obtienen del producto, no se duplican desde el body.
repository.create = async (datos) => sequelize.transaction(async (transaction) => {
  const producto = datos.productoId ? await productoVigente(datos.productoId, transaction) : null
  return Equipo.create({ ...datos, estado: 'disponible', ...(producto ? {
    productoId: producto.id, nombre: producto.nombre, categoria: producto.categoria, descripcion: producto.descripcion
  } : {}) }, { transaction })
})

export default repository
