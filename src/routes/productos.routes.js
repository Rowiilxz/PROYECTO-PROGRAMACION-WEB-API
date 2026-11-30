import express from 'express'
import controller from '../controllers/productos.controller.js'

const router = express.Router()

// El catálogo es público (el visitante también lo ve), por eso no lleva verificarToken
router.get('/', controller.findAll)
router.get('/:id', controller.findOne)

export default router
