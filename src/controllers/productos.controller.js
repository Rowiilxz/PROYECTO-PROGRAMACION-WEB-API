import repository, { ORDENES } from '../repositories/productos.repository.js'

// Convierte un valor a entero dentro de [min, max]; si no es número usa el valor por defecto
const aEntero = (valor, defecto, min, max) => {
  const numero = Number.parseInt(valor, 10)
  if (!Number.isInteger(numero)) return defecto
  return Math.min(Math.max(numero, min), max)
}

// GET /productos?q=&categoria=robotica,redes&disponibilidad=libres&orden=az&page=1&limit=8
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

    const resultado = await repository.findAll({
      q: String(req.query.q ?? '').trim().slice(0, 80),
      categorias: String(req.query.categoria ?? '')
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean),
      disponibilidad,
      orden,
      page: aEntero(req.query.page, 1, 1, 100000),
      limit: aEntero(req.query.limit, 8, 1, 50),
    })

    return res.status(200).json(resultado)
  } catch (error) {
    console.log(error)
    return res.status(500).json({ success: false, message: 'Error al listar los productos.' })
  }
}

// GET /productos/:id
const findOne = async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) {
    return res.status(400).json({ success: false, message: 'El id debe ser un número.' })
  }

  try {
    const producto = await repository.findOne(Number(req.params.id))
    if (!producto) return res.status(404).json({ success: false, message: 'No se encontró.' })
    return res.status(200).json(producto)
  } catch (error) {
    console.log(error)
    return res.status(500).json({ success: false, message: 'Error al buscar el producto.' })
  }
}

export default { findAll, findOne }
