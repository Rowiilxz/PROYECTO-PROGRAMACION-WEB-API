import sequelize from '../config/database.js'
import { Producto, Equipo } from '../models/relaciones.js'
import { PRODUCTOS, codigoUnidad } from './productos.data.js'

// Se puede correr varias veces: lo que ya existe (por código) no se duplica ni se modifica.
async function seed() {
  await sequelize.sync({ alter: true })

  let productosNuevos = 0
  let unidadesNuevas = 0

  for (const { prefijo, inicio, estados, ...datos } of PRODUCTOS) {
    const [producto, creado] = await Producto.findOrCreate({
      where: { codigo: datos.codigo },
      defaults: datos,
    })
    if (creado) productosNuevos++

    for (const [posicion, estado] of estados.entries()) {
      const [, nueva] = await Equipo.findOrCreate({
        where: { codigo: codigoUnidad({ prefijo, inicio }, posicion) },
        defaults: {
          ubicacion: 'Almacén H-102',
          observaciones: '',
          nombre: datos.nombre,
          categoria: datos.categoria,
          descripcion: datos.descripcion,
          estado,
          productoId: producto.id,
        },
      })
      if (nueva) unidadesNuevas++
    }
  }

  console.log(`Seed listo: ${productosNuevos} productos y ${unidadesNuevas} unidades nuevas.`)
}

seed()
  .catch((error) => {
    console.log(error)
    process.exitCode = 1
  })
  .finally(() => sequelize.close())
