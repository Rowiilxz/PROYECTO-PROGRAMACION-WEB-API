import sequelize from '../config/database.js'
import { DataTypes } from 'sequelize'

const Prestamo = sequelize.define('prestamo', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  codigo: { type: DataTypes.STRING, unique: true, allowNull: true },
  motivoAprobacion: { type: DataTypes.TEXT },
  aprobadoEn: { type: DataTypes.DATE },
  aprobadoPor: { type: DataTypes.INTEGER, references: { model: 'usuarios', key: 'id' } },
  fechaEntrega: { type: DataTypes.DATE },
  entregadoPor: { type: DataTypes.INTEGER, references: { model: 'usuarios', key: 'id' } },
  accesoriosEntregados: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
  observacionesEntrega: { type: DataTypes.TEXT },
  constancia: { type: DataTypes.JSONB },
  fechaDevolucionReal: { type: DataTypes.DATE },
  fechaInicio: { type: DataTypes.DATE, allowNull: false },
  fechaDevolucion: { type: DataTypes.DATE },
  estado: {
    type: DataTypes.ENUM('pendiente', 'aprobado', 'activo', 'devuelto', 'rechazado'),
    defaultValue: 'pendiente',
  },
    curso: { type: DataTypes.STRING, allowNull: true },
  motivo: { type: DataTypes.TEXT, allowNull: true },
  motivoRechazo: { type: DataTypes.TEXT, allowNull: true },
})

export default Prestamo