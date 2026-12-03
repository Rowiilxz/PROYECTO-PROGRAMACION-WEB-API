import { Op } from 'sequelize'
import sequelize from '../config/database.js'
import { Producto, Equipo } from '../models/relaciones.js'

// Subconsultas que cuentan las unidades de cada producto.
// "producto" es el alias que Sequelize le pone a la tabla productos.
const TOTAL = `(SELECT COUNT(*) FROM "equipos" AS e WHERE e."productoId" = "producto"."id")`
const ACTIVAS = `(SELECT COUNT(*) FROM "equipos" AS e WHERE e."productoId" = "producto"."id" AND e."estado" <> 'de_baja')`
const LIBRES = `(SELECT COUNT(*) FROM "equipos" AS e WHERE e."productoId" = "producto"."id" AND e."estado" = 'disponible')`

const CALCULADOS = [
  [sequelize.literal(`${TOTAL}::int`), 'total'],
  [sequelize.literal(`${ACTIVAS}::int`), 'activas'],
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
async function findAll({ q, categorias, disponibilidad, duracionHasta, orden, page, limit, inventario = false, estado }) {
  const condiciones = [{ eliminado: false }]
  if (!inventario) condiciones.push(sequelize.literal(`${ACTIVAS} > 0`))
  if (estado) condiciones.push(sequelize.literal(`EXISTS (SELECT 1 FROM equipos AS u WHERE u."productoId" = "producto".id AND u.estado = ${sequelize.escape(estado)})`))

  if (disponibilidad === 'libres') condiciones.push(sequelize.literal(`${LIBRES} > 0`))
  if (categorias.length > 0) condiciones.push({ categoria: { [Op.in]: categorias } })
  if (duracionHasta !== undefined) condiciones.push({ duracionMax: { [Op.ne]: null, [Op.lte]: duracionHasta } })

  if (q) {
    // Se escapan % y _ para que se busquen como texto normal
    const patron = `%${q.replace(/[\\%_]/g, '\\$&')}%`
    condiciones.push({
      [Op.or]: [
        ...['nombre', 'marca', 'modelo', 'codigo'].map((campo) => ({ [campo]: { [Op.iLike]: patron } })),
        sequelize.literal(`EXISTS (SELECT 1 FROM equipos AS u WHERE u."productoId" = "producto".id AND u.codigo ILIKE ${sequelize.escape(patron)})`)
      ],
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
  return Producto.findOne({
    where: { id, eliminado: false },
    attributes: { include: CALCULADOS },
    include: [{ model: Equipo, as: 'unidades', attributes: ['id', 'codigo', 'estado', 'ubicacion', 'observaciones', 'motivoEstado', 'historialEstados'] }],
    order: [[{ model: Equipo, as: 'unidades' }, 'codigo', 'ASC']],
  })
}

export default { findAll, findOne }
