import { Op } from 'sequelize'
import sequelize from '../config/database.js'
import { Producto, Equipo } from '../models/relaciones.js'

// Subconsultas que cuentan las unidades de cada producto.
// "producto" es el alias que Sequelize le pone a la tabla productos.
const TOTAL = `(SELECT COUNT(*) FROM "equipos" AS e WHERE e."productoId" = "producto"."id")`
const LIBRES = `(SELECT COUNT(*) FROM "equipos" AS e WHERE e."productoId" = "producto"."id" AND e."estado" = 'disponible')`

const CALCULADOS = [
  [sequelize.literal(`${TOTAL}::int`), 'total'],
  [sequelize.literal(`${LIBRES}::int`), 'libres'],
]

export const ORDENES = {
  disponibles: [[sequelize.literal(LIBRES), 'DESC'], ['nombre', 'ASC']],
  az: [['nombre', 'ASC']],
  za: [['nombre', 'DESC']],
  categoria: [['categoria', 'ASC'], ['nombre', 'ASC']],
}

// Lista con búsqueda, filtros, orden y paginación.
// Igual que el catálogo del front, solo muestra productos que tienen unidades.
async function findAll({ q, categorias, disponibilidad, orden, page, limit }) {
  const condiciones = [sequelize.literal(`${TOTAL} > 0`)]

  if (disponibilidad === 'libres') condiciones.push(sequelize.literal(`${LIBRES} > 0`))
  if (categorias.length > 0) condiciones.push({ categoria: { [Op.in]: categorias } })

  if (q) {
    // Se escapan % y _ para que se busquen como texto normal
    const patron = `%${q.replace(/[\\%_]/g, '\\$&')}%`
    condiciones.push({
      [Op.or]: ['nombre', 'marca', 'modelo', 'codigo'].map((campo) => ({
        [campo]: { [Op.iLike]: patron },
      })),
    })
  }

  const { rows, count } = await Producto.findAndCountAll({
    attributes: { include: CALCULADOS },
    where: { [Op.and]: condiciones },
    order: ORDENES[orden],
    limit,
    offset: (page - 1) * limit,
  })

  return {
    data: rows,
    meta: { total: count, page, limit, totalPages: Math.max(1, Math.ceil(count / limit)) },
  }
}

// Un producto con sus unidades y los totales
async function findOne(id) {
  return Producto.findByPk(id, {
    attributes: { include: CALCULADOS },
    include: [{ model: Equipo, as: 'unidades', attributes: ['id', 'codigo', 'estado'] }],
    order: [[{ model: Equipo, as: 'unidades' }, 'codigo', 'ASC']],
  })
}

export default { findAll, findOne }
