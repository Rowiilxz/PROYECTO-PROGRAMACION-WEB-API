import express from 'express'
import * as hu4 from '../controllers/aprobaciones.controller.js'
import controller from '../controllers/prestamos.controller.js'
import { permitirRoles } from '../middlewares/auth.js'

const router = express.Router()

router.get('/', controller.findAll)
router.get('/bandeja', permitirRoles('encargado'), hu4.bandeja)
router.get('/vigentes', permitirRoles('encargado'), hu4.vigentes)
router.get('/:id/constancia', hu4.constancia)
router.get('/:id/unidades-disponibles', permitirRoles('encargado'), hu4.unidades)
router.get('/:id', controller.findOne)

router.put('/:id/aprobar', permitirRoles('encargado'), hu4.aprobar)
router.put('/:id/rechazar', permitirRoles('encargado'), hu4.rechazar)
router.put('/:id/entrega', permitirRoles('encargado'), hu4.entregar)
router.put('/:id/reprogramar', permitirRoles('encargado'), hu4.reprogramar)
// Devolución básica (H4): misma lógica que PUT /:id/estado con estado 'devuelto'
router.put('/:id/devolucion', permitirRoles('encargado'), hu4.devolver)

// Estudiantes y profesores solicitan
router.post('/', permitirRoles('estudiante', 'profesor'), controller.create)
router.delete('/:id/retirar', permitirRoles('estudiante', 'profesor'), controller.retirar)


// El encargado aprueba, rechaza, marca devolución o elimina
router.put('/:id/estado', permitirRoles('encargado'), controller.cambiarEstado)
router.delete('/:id', permitirRoles('encargado'), controller.remove)

export default router