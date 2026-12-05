import express from 'express'
import controller from '../controllers/catalogos.controller.js'

const router = express.Router()

// Público: el visitante también necesita las categorías y el lugar de recojo
router.get('/', controller.findAll)

export default router
