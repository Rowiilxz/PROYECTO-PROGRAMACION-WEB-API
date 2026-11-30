import sequelize from '../config/database.js'
import { DataTypes } from 'sequelize'

const Prestamo = sequelize.define('prestamo', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  fechaInicio: { type: DataTypes.DATE, allowNull: false },
  fechaDevolucion: { type: DataTypes.DATE },
  estado: {
    type: DataTypes.ENUM('pendiente', 'activo', 'devuelto', 'rechazado'),
    defaultValue: 'pendiente',
  },
    curso: { type: DataTypes.STRING, allowNull: true },
  motivo: { type: DataTypes.TEXT, allowNull: true },
  motivoRechazo: { type: DataTypes.TEXT, allowNull: true },
})

export default Prestamo