export function crearConstancia({ prestamo, usuario, producto, unidad, encargado, entrega }) {
  return {
    version: 1, prestamoId: prestamo.id, codigo: prestamo.codigo,
    estudiante: { id: usuario.id, nombre: usuario.nombre, correo: usuario.correo },
    encargado: { id: encargado.id, nombre: encargado.nombre },
    producto: { id: producto?.id || null, nombre: producto?.nombre || unidad.nombre, marca: producto?.marca || null, modelo: producto?.modelo || null },
    unidad: { id: unidad.id, codigo: unidad.codigo, ubicacion: unidad.ubicacion || null },
    fechaInicio: new Date(prestamo.fechaInicio).toISOString(),
    fechaDevolucionPactada: new Date(prestamo.fechaDevolucion).toISOString(),
    fechaEntrega: entrega.fechaEntrega.toISOString(),
    accesoriosEntregados: entrega.accesoriosEntregados.map((a) => ({ nombre: a.nombre, entregado: a.entregado })),
    observacionesEntrega: entrega.observacionesEntrega,
    penalizacionDiaria: Number(producto?.penalizacion ?? 0),
    motivoAprobacion: prestamo.motivoAprobacion || null
  }
}
