import Usuario from './usuario.js'
import Equipo from './equipo.js'
import Prestamo from './prestamo.js'
import Producto from './producto.js'

Usuario.hasMany(Prestamo, { foreignKey: 'usuarioId' })
Prestamo.belongsTo(Usuario, { foreignKey: 'usuarioId' })

Equipo.hasMany(Prestamo, { foreignKey: 'equipoId' })
Prestamo.belongsTo(Equipo, { foreignKey: 'equipoId' })

// Un producto tiene varias unidades físicas (Equipo). productoId acepta null,
// así que los equipos que ya existían siguen funcionando.
Producto.hasMany(Equipo, { foreignKey: 'productoId', as: 'unidades' })
Equipo.belongsTo(Producto, { foreignKey: 'productoId' })


Producto.hasMany(Prestamo, { foreignKey: 'productoId' })
Prestamo.belongsTo(Producto, { foreignKey: 'productoId' })

export { Usuario, Equipo, Prestamo, Producto }