import express from 'express'
import controller from '../controllers/auth.controller.js'
import { verificarToken } from '../middlewares/auth.js'

const router = express.Router()

router.post('/registro', controller.registro)
router.post('/login', controller.login)
// HU1: recuperación con código temporal (el código solo se devuelve con NODE_ENV=development)
router.post('/recuperar', controller.solicitarRecuperacion)
router.post('/recuperar/confirmar', controller.confirmarRecuperacion)
router.get('/perfil', verificarToken, controller.perfil)
router.put('/perfil', verificarToken, controller.editarPerfil)
router.put('/password', verificarToken, controller.cambiarPassword)

export default router