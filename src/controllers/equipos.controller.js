import repository from '../repositories/equipos.repository.js'
import { validarId, validarUnidad, validarCambioEstado, ErrorInventario, ESTADOS, CATEGORIAS } from '../utils/inventario.validation.js'
import { responderErrorInventario } from '../utils/inventario.response.js'

const findAll = async (req, res) => {
  try {
    if (req.query.estado && !ESTADOS.includes(req.query.estado)) throw new ErrorInventario(400, 'Estado inválido.')
    if (req.query.categoria && !CATEGORIAS.includes(req.query.categoria)) throw new ErrorInventario(400, 'Categoría inválida.')
    const productoId = req.query.productoId === undefined ? undefined : validarId(req.query.productoId)
    const unidades = await repository.findAll()
    if (!unidades) throw new ErrorInventario(500, 'No se pudo leer el inventario.')
    const q = String(req.query.q || '').trim().toLowerCase()
    return res.json(unidades.filter((u) => (!req.query.estado || u.estado === req.query.estado) &&
      (!req.query.categoria || u.categoria === req.query.categoria) &&
      (productoId === undefined || u.productoId === productoId) &&
      (!q || `${u.codigo} ${u.nombre}`.toLowerCase().includes(q))))
  } catch (error) { return responderErrorInventario(res, error) }
}

const findOne = async (req, res) => {
  try {
    const unidad = await repository.findOne(validarId(req.params.id))
    if (!unidad) throw new ErrorInventario(404, 'La unidad no existe.')
    return res.json(unidad)
  } catch (error) { return responderErrorInventario(res, error) }
}

const create = async (req, res) => {
  try {
    const productoId = req.params.id ? validarId(req.params.id) : undefined
    const datos = validarUnidad(req.body, false, Boolean(productoId))
    if (productoId && datos.productoId && productoId !== datos.productoId) throw new ErrorInventario(400, 'El productoId no coincide con la ruta.')
    return res.status(201).json(await repository.create({ ...datos, ...(productoId ? { productoId } : {}) }))
  } catch (error) { return responderErrorInventario(res, error) }
}

const update = async (req, res) => {
  try { return res.json(await repository.editar(validarId(req.params.id), validarUnidad(req.body, true))) }
  catch (error) { return responderErrorInventario(res, error) }
}

const cambiarEstado = async (req, res) => {
  try { return res.json(await repository.cambiarEstado(validarId(req.params.id), validarCambioEstado(req.body))) }
  catch (error) { return responderErrorInventario(res, error) }
}

// Se conserva la ruta antigua, pero una unidad se da de baja, no se borra físicamente.
const remove = async (req, res) => {
  try {
    const datos = validarCambioEstado({ ...req.body, estado: 'de_baja' })
    return res.json(await repository.cambiarEstado(validarId(req.params.id), datos))
  } catch (error) { return responderErrorInventario(res, error) }
}

export default { findAll, findOne, create, update, cambiarEstado, remove }
