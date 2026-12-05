import { CATEGORIAS, CARRERAS, CICLOS, ALMACENES, UBICACIONES, CURSOS, MOTIVOS_RECHAZO, RECOJO } from '../data/catalogos.js'

// GET /catalogos: listas que usan los formularios y filtros del front.
const findAll = (req, resp) => {
  return resp.status(200).json({
    categorias: CATEGORIAS,
    carreras: CARRERAS,
    ciclos: CICLOS,
    almacenes: ALMACENES,
    ubicaciones: UBICACIONES,
    cursos: CURSOS,
    motivosRechazo: MOTIVOS_RECHAZO,
    recojo: RECOJO
  })
}

const controller = { findAll }

export default controller
