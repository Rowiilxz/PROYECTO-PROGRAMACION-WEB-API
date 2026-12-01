import sequelize from '../config/database.js'
import { DataTypes } from 'sequelize'

const Equipo = sequelize.define('equipo', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  nombre: { type: DataTypes.STRING, allowNull: false },
  codigo: { type: DataTypes.STRING, allowNull: false, unique: true },
  categoria: { type: DataTypes.STRING },
  descripcion: { type: DataTypes.TEXT },
  ubicacion: { type: DataTypes.STRING },
  observaciones: { type: DataTypes.TEXT },
  motivoEstado: { type: DataTypes.TEXT },
  historialEstados: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
  estado: {
    allowNull: false,
    type: DataTypes.ENUM('disponible', 'prestado', 'mantenimiento', 'de_baja'),
    defaultValue: 'disponible',
  },
})

export default Equipo