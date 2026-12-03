import * as inventario from '../repositories/inventario.repository.js'
import { CATEGORIAS, ESTADOS, ErrorInventario, validarId, validarProducto, validarCondiciones } from '../utils/inventario.validation.js'
import { responderErrorInventario } from '../utils/inventario.response.js'
import repository, { ORDENES } from '../repositories/productos.repository.js'

// Convierte un valor a entero dentro de [min, max]; si no es número usa el valor por defecto
const aEntero = (valor, defecto, min, max) => {
  const numero = Number.parseInt(valor, 10)
  if (!Number.isInteger(numero)) return defecto
  return Math.min(Math.max(numero, min), max)
}

// HU3: valores del filtro "Duración máxima" del catálogo del front.
export const DURACIONES = ['7', '15', 'sin-limite']

// GET /productos?q=&categoria=robotica,redes&disponibilidad=libres&duracion=7&orden=az&page=1&limit=8
const findAll = async (req, res) => {
  try {
    const orden = req.query.orden ?? 'disponibles'
    if (!Object.hasOwn(ORDENES, orden)) {
      return res.status(400).json({
        success: false,
        message: `Orden inválido. Usa: ${Object.keys(ORDENES).join(', ')}.`,
      })
    }

    const disponibilidad = req.query.disponibilidad ?? 'todas'
    if (!['todas', 'libres'].includes(disponibilidad)) {
      return res
        .status(400)
        .json({ success: false, message: 'disponibilidad debe ser "todas" o "libres".' })
    }

    // duracion=7|15: solo productos con límite de hasta N días (los "sin límite" quedan fuera, como en el front).
    const duracion = req.query.duracion ?? 'sin-limite'
    if (!DURACIONES.includes(duracion)) throw new ErrorInventario(400, `duracion debe ser: ${DURACIONES.join(', ')}.`)

    const categorias = String(req.query.categoria ?? '').split(',').map((c) => c.trim()).filter(Boolean)
    if (categorias.some((c) => !CATEGORIAS.includes(c))) throw new ErrorInventario(400, 'Categoría inválida.')
    if (req.query.estado && !ESTADOS.includes(req.query.estado)) throw new ErrorInventario(400, 'Estado de unidad inválido.')
    const resultado = await repository.findAll({
      inventario: req.inventario === true,
      estado: req.inventario ? req.query.estado : undefined,
      q: String(req.query.q ?? '').trim().slice(0, 80),
      categorias: String(req.query.categoria ?? '')
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean),
      disponibilidad,
      duracionHasta: duracion === 'sin-limite' ? undefined : Number(duracion),
      orden,
      page: aEntero(req.query.page, 1, 1, 100000),
      limit: aEntero(req.query.limit, 8, 1, 50),
    })

    return res.status(200).json(resultado)
  } catch (error) {
    return responderErrorInventario(res, error)
  }
}

// GET /productos/:id
const findOne = async (req, res) => {
  if (!/^[1-9]\d*$/.test(req.params.id) || Number(req.params.id) > 2147483647) {
    return res.status(400).json({ success: false, message: 'El id debe ser un número.' })
  }

  try {
    const producto = await repository.findOne(Number(req.params.id))
    if (!producto) return res.status(404).json({ success: false, message: 'No se encontró.' })
    return res.status(200).json(producto)
  } catch (error) {
    return responderErrorInventario(res, error)
  }
}

const listarInventario = (req, res) => {
  req.inventario = true
  return findAll(req, res)
}

const create = async (req, res) => {
  try { return res.status(201).json(await inventario.crearProducto(validarProducto(req.body))) }
  catch (error) { return responderErrorInventario(res, error) }
}

const update = async (req, res) => {
  try { return res.json(await inventario.editarProducto(validarId(req.params.id), validarProducto(req.body, true))) }
  catch (error) { return responderErrorInventario(res, error) }
}

const remove = async (req, res) => {
  try { return res.json(await inventario.eliminarProducto(validarId(req.params.id))) }
  catch (error) { return responderErrorInventario(res, error) }
}

const condiciones = async (req, res) => {
  try { return res.json(await inventario.leerCondiciones(validarId(req.params.id))) }
  catch (error) { return responderErrorInventario(res, error) }
}

const guardarCondiciones = async (req, res) => {
  try { return res.json(await inventario.guardarCondiciones(validarId(req.params.id), validarCondiciones(req.body))) }
  catch (error) { return responderErrorInventario(res, error) }
}

export default { findAll, findOne, listarInventario, create, update, remove, condiciones, guardarCondiciones }
