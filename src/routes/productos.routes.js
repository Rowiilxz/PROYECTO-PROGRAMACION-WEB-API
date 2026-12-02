import express from 'express'
import controller from '../controllers/productos.controller.js'
import unidadesController from '../controllers/equipos.controller.js'
import { verificarToken, permitirRoles } from '../middlewares/auth.js'

const router = express.Router()

// El catálogo es público (el visitante también lo ve), por eso no lleva verificarToken
router.get('/', controller.findAll)
router.get('/inventario', verificarToken, permitirRoles('encargado'), controller.listarInventario)
router.get('/:id/condiciones', controller.condiciones)
router.get('/:id', controller.findOne)

router.post('/:id/unidades', verificarToken, permitirRoles('encargado'), unidadesController.create)
router.post('/', verificarToken, permitirRoles('encargado'), controller.create)
router.put('/:id', verificarToken, permitirRoles('encargado'), controller.update)
router.delete('/:id', verificarToken, permitirRoles('encargado'), controller.remove)
router.put('/:id/condiciones', verificarToken, permitirRoles('encargado'), controller.guardarCondiciones)

export default router
