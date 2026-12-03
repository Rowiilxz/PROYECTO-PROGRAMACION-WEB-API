import { Usuario, Equipo, Prestamo, Producto } from '../models/relaciones.js'
import RepositoryBase from './RepositoryBase.js'

const repository = new RepositoryBase(Prestamo)

const incluir = [
  { model: Usuario, attributes: ['id', 'nombre', 'correo'] },
  { model: Equipo, attributes: ['id', 'nombre', 'codigo'] },
  { model: Producto, attributes: ['id', 'nombre', 'codigo'] },
]

repository.findAll = async () => {
  try {
    return await Prestamo.findAll({ include: incluir })
  } catch (error) {
    console.log(error)
    return null
  }
}

repository.findOne = async (id) => {
  try {
    return await Prestamo.findOne({ where: { id }, include: incluir })
  } catch (error) {
    console.log(error)
    return null
  }
}

repository.findByUsuario = async (usuarioId) => {
  try {
    return await Prestamo.findAll({ where: { usuarioId }, include: incluir })
  } catch (error) {
    console.log(error)
    return null
  }
}

const ORDEN = [['createdAt', 'DESC'], ['id', 'DESC']]
const ESTADOS_PRESTAMO = ['pendiente', 'aprobado', 'activo', 'rechazado', 'devuelto']
const condiciones = ({ usuarioId, estado }) => ({
  ...(usuarioId !== undefined ? { usuarioId } : {}),
  ...(estado && estado !== 'todos' ? { estado } : {}),
})

// Lista sin paginar (forma de respuesta original), opcionalmente filtrada por estado.
repository.listar = async ({ usuarioId, estado }) =>
  Prestamo.findAll({ where: condiciones({ usuarioId, estado }), include: incluir, order: ORDEN })

// Paginada con contadores por estado del mismo solicitante (pestañas de "Mis solicitudes").
repository.listarPaginado = async ({ usuarioId, estado, page, limit }) => {
  const { rows, count } = await Prestamo.findAndCountAll({ where: condiciones({ usuarioId, estado }), include: incluir,
    order: ORDEN, limit, offset: (page - 1) * limit, distinct: true })
  const contadores = {}
  for (const e of ESTADOS_PRESTAMO) contadores[e] = await Prestamo.count({ where: condiciones({ usuarioId, estado: e }) })
  return { data: rows, meta: { total: count, page, limit, totalPages: Math.max(1, Math.ceil(count / limit)) }, contadores }
}

export default repository
