import repository from '../repositories/prestamos.repository.js'
import equiposRepository from '../repositories/equipos.repository.js'
import productosRepository from '../repositories/productos.repository.js'
import { validarFechasPrestamo } from '../utils/validarFechas.js'

const esId = (valor) => /^\d+$/.test(String(valor))
const textoOpcional = (valor) => (valor === undefined || valor === null ? null : String(valor).trim() || null)

// El encargado ve todos los préstamos; los demás, solo los suyos
const findAll = async (req, res) => {
  const lista =
    req.usuario.rol === 'encargado'
      ? await repository.findAll()
      : await repository.findByUsuario(req.usuario.id)

  if (!lista) return res.status(500).json({ success: false, message: 'Error al listar.' })
  return res.json(lista)
}

const findOne = async (req, res) => {
  const prestamo = await repository.findOne(req.params.id)
  if (!prestamo) return res.status(404).json({ success: false, message: 'No se encontró.' })

  if (req.usuario.rol !== 'encargado' && prestamo.usuarioId !== req.usuario.id) {
    return res.status(403).json({ success: false, message: 'No tienes permiso para ver este préstamo.' })
  }
  return res.json(prestamo)
}

// Estudiante o profesor solicita un equipo (una unidad con equipoId)
// o un producto (productoId): en ese caso el encargado elige la unidad al aprobar.
const create = async (req, res) => {
  const { equipoId, productoId, fechaInicio, fechaDevolucion, curso, motivo } = req.body

  if ((!equipoId && !productoId) || !fechaInicio) {
    return res
      .status(400)
      .json({ success: false, message: 'Faltan el equipo (o producto) o la fecha de inicio.' })
  }

  let equipo = null
  let producto = null

  if (equipoId) {
    equipo = await equiposRepository.findOne(equipoId)
    if (!equipo) return res.status(404).json({ success: false, message: 'El equipo no existe.' })
    if (equipo.estado !== 'disponible') {
      return res.status(409).json({ success: false, message: 'El equipo no está disponible.' })
    }
    if (equipo.productoId) producto = await productosRepository.findOne(equipo.productoId)
  } else {
    if (!esId(productoId)) {
      return res.status(400).json({ success: false, message: 'El productoId debe ser un número.' })
    }
    producto = await productosRepository.findOne(Number(productoId))
    if (!producto) return res.status(404).json({ success: false, message: 'El producto no existe.' })
    if (Number(producto.get('libres')) < 1) {
      return res
        .status(409)
        .json({ success: false, message: 'No hay unidades libres de este producto.' })
    }
  }

  // Fechas y duración (el límite sale del producto; null = sin límite)
  const errorFechas = validarFechasPrestamo(
    { fechaInicio, fechaDevolucion },
    producto ? producto.duracionMax : null
  )
  if (errorFechas) return res.status(400).json({ success: false, message: errorFechas })

  const prestamo = await repository.create({
    usuarioId: req.usuario.id, // sale del token, no del body
    equipoId: equipo ? equipo.id : null,
    productoId: producto ? producto.id : null,
    fechaInicio,
    fechaDevolucion,
    curso: textoOpcional(curso),
    motivo: textoOpcional(motivo),
  })

  if (!prestamo) return res.status(400).json({ success: false, message: 'No se pudo crear.' })
  return res.status(201).json(prestamo)
}

// El encargado aprueba, rechaza o marca como devuelto
const cambiarEstado = async (req, res) => {
  const { estado, equipoId, motivoRechazo } = req.body
  const permitidos = ['activo', 'rechazado', 'devuelto']

  if (!permitidos.includes(estado)) {
    return res.status(400).json({ success: false, message: 'Estado inválido.' })
  }

  const prestamo = await repository.findOne(req.params.id)
  if (!prestamo) return res.status(404).json({ success: false, message: 'No se encontró.' })

  const desdePendiente = estado === 'activo' || estado === 'rechazado'
  if (desdePendiente && prestamo.estado !== 'pendiente') {
    return res.status(409).json({ success: false, message: 'Solo se puede decidir un préstamo pendiente.' })
  }
  if (estado === 'devuelto' && prestamo.estado !== 'activo') {
    return res.status(409).json({ success: false, message: 'Solo se puede devolver un préstamo activo.' })
  }

  const cambios = { estado }

  if (estado === 'activo') {
    let unidadId = prestamo.equipoId

    // Solicitud hecha por producto: el encargado indica qué unidad entrega
    if (!unidadId) {
      if (!equipoId) {
        return res
          .status(400)
          .json({ success: false, message: 'Indica la unidad (equipoId) que se entrega.' })
      }
      const elegida = await equiposRepository.findOne(equipoId)
      if (!elegida || elegida.productoId !== prestamo.productoId) {
        return res
          .status(400)
          .json({ success: false, message: 'La unidad no pertenece al producto solicitado.' })
      }
      unidadId = elegida.id
      cambios.equipoId = unidadId
    }

    const equipo = await equiposRepository.findOne(unidadId)
    if (!equipo || equipo.estado !== 'disponible') {
      return res.status(409).json({ success: false, message: 'El equipo ya no está disponible.' })
    }
    await equiposRepository.update({ estado: 'prestado' }, unidadId)
  }

  if (estado === 'rechazado') {
    const motivo = textoOpcional(motivoRechazo)
    if (motivo) cambios.motivoRechazo = motivo
  }

  if (estado === 'devuelto') {
    cambios.fechaDevolucion = new Date()
    await equiposRepository.update({ estado: 'disponible' }, prestamo.equipoId)
  }

  const actualizado = await repository.update(cambios, req.params.id)
  if (!actualizado) return res.status(400).json({ success: false, message: 'No se pudo actualizar.' })
  return res.json(actualizado)
}

// El estudiante o profesor retira SU solicitud mientras siga pendiente
const retirar = async (req, res) => {
  const prestamo = await repository.findOne(req.params.id)
  if (!prestamo) return res.status(404).json({ success: false, message: 'No se encontró.' })

  if (prestamo.usuarioId !== req.usuario.id) {
    return res.status(403).json({ success: false, message: 'Solo puedes retirar tus propias solicitudes.' })
  }
  if (prestamo.estado !== 'pendiente') {
    return res
      .status(409)
      .json({ success: false, message: 'Solo se puede retirar una solicitud pendiente.' })
  }

  const resultado = await repository.remove(req.params.id)
  if (!resultado) return res.status(400).json({ success: false, message: 'No se pudo retirar.' })
  return res.json(resultado)
}

const remove = async (req, res) => {
  const resultado = await repository.remove(req.params.id)
  if (!resultado) return res.status(404).json({ success: false, message: 'No se encontró.' })
  return res.json(resultado)
}

export default { findAll, findOne, create, cambiarEstado, retirar, remove }
