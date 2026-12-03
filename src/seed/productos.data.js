// Datos de ejemplo del catálogo (16 productos y sus unidades físicas).
// Salen de src/data/Producto.js del front. Cada producto genera una unidad
// por cada elemento de "estados"; el código de la unidad es
// INV-<prefijo>-<inicio + posición, con 4 dígitos>.
// Las unidades solo se siembran como 'disponible' o 'mantenimiento': 'prestado' exige un préstamo
// entregado (HU4); sin él la unidad quedaría bloqueada (no admite cambio manual ni devolución).
// duracionMax: días máximos de préstamo (null = sin límite).

export const PRODUCTOS = [
  {
    codigo: 'INV-0001',
    nombre: 'Kit de robótica Arduino Mega',
    marca: 'Arduino',
    modelo: 'Mega 2560',
    categoria: 'robotica',
    descripcion: 'Kit con placa Arduino Mega 2560, protoboard, sensores y cables para prácticas de robótica y automatización.',
    imagen: '/imagenes/equipos/arduino-kit.webp',
    duracionMax: 7,
    // Unidades físicas: códigos INV-ARD-0010 en adelante
    prefijo: 'ARD',
    inicio: 10,
    estados: ['disponible', 'disponible', 'disponible', 'disponible', 'disponible', 'disponible']
  },
  {
    codigo: 'INV-0002',
    nombre: 'Brazo robótico Dobot',
    marca: 'Dobot',
    modelo: 'Magician Lite',
    categoria: 'robotica',
    descripcion: 'Brazo robótico de escritorio de 4 ejes para prácticas de manipulación, dibujo y control de movimiento.',
    imagen: '/imagenes/equipos/brazo-robotico-dobot.jpg',
    duracionMax: 7,
    // Unidades físicas: códigos INV-DOB-0020 en adelante
    prefijo: 'DOB',
    inicio: 20,
    estados: ['disponible', 'disponible', 'disponible']
  },
  {
    codigo: 'INV-0003',
    nombre: 'Kit de sensores Raspberry Pi',
    marca: 'Raspberry',
    modelo: 'Pi 4 Model B',
    categoria: 'robotica',
    descripcion: 'Raspberry Pi 4 con módulo de sensores para proyectos de IoT, visión y adquisición de datos.',
    imagen: '/imagenes/equipos/kit-sensores-raspberry.jpg',
    duracionMax: 7,
    // Unidades físicas: códigos INV-RPI-0030 en adelante
    prefijo: 'RPI',
    inicio: 30,
    estados: ['disponible', 'disponible', 'disponible', 'disponible', 'disponible']
  },
  {
    codigo: 'INV-0004',
    nombre: 'Osciloscopio TBS1052B',
    marca: 'Tektronix',
    modelo: 'TBS1052B',
    categoria: 'medicion',
    descripcion: 'Osciloscopio digital de 2 canales y 50 MHz con pantalla a color. Para las prácticas de circuitos electrónicos y el laboratorio de señales.',
    imagen: '/imagenes/equipos/osciloscopio.jpg',
    duracionMax: 7,
    // Unidades físicas: códigos INV-OSC-0042 en adelante
    prefijo: 'OSC',
    inicio: 42,
    estados: ['disponible', 'disponible', 'disponible', 'mantenimiento', 'disponible']
  },
  {
    codigo: 'INV-0005',
    nombre: 'Cámara Canon EOS 90D',
    marca: 'Canon',
    modelo: 'EOS 90D',
    categoria: 'audiovisual',
    descripcion: 'Cámara réflex de 32.5 MP con grabación 4K para los cursos de producción audiovisual.',
    imagen: '/imagenes/equipos/camara-canon.jpg',
    duracionMax: 7,
    // Unidades físicas: códigos INV-CAM-0050 en adelante
    prefijo: 'CAM',
    inicio: 50,
    estados: ['disponible', 'disponible', 'disponible', 'mantenimiento']
  },
  {
    codigo: 'INV-0006',
    nombre: 'Tableta gráfica Wacom Intuos',
    marca: 'Wacom',
    modelo: 'CTL-4100',
    categoria: 'computo',
    descripcion: 'Tableta gráfica para diseño, bocetado y edición digital.',
    imagen: '/imagenes/equipos/tableta-wacom.jpg',
    duracionMax: 7,
    // Unidades físicas: códigos INV-TAB-0060 en adelante
    prefijo: 'TAB',
    inicio: 60,
    estados: ['disponible', 'disponible', 'mantenimiento']
  },
  {
    codigo: 'INV-0007',
    nombre: 'Trípode Manfrotto MT055',
    marca: 'Manfrotto',
    modelo: 'MT055',
    categoria: 'audiovisual',
    descripcion: 'Trípode de aluminio con cabezal de 3 vías para cámaras y filmación en exteriores.',
    imagen: '/imagenes/equipos/tripode-manfrotto.jpg',
    duracionMax: 7,
    // Unidades físicas: códigos INV-TRI-0070 en adelante
    prefijo: 'TRI',
    inicio: 70,
    estados: ['disponible', 'disponible', 'disponible', 'disponible', 'disponible']
  },
  {
    codigo: 'INV-0008',
    nombre: 'Fuente de poder regulable',
    marca: 'Korad',
    modelo: 'KA3005P',
    categoria: 'fisica',
    descripcion: 'Fuente de poder DC regulable de 0-30 V y 0-5 A para prácticas de electrónica y física.',
    imagen: '/imagenes/equipos/fuente-poder-regulable.jpg',
    duracionMax: 7,
    // Unidades físicas: códigos INV-FUE-0080 en adelante
    prefijo: 'FUE',
    inicio: 80,
    estados: ['disponible', 'disponible', 'disponible', 'disponible']
  },
  {
    codigo: 'INV-0009',
    nombre: 'Multímetro digital Fluke 115',
    marca: 'Fluke',
    modelo: '115',
    categoria: 'medicion',
    descripcion: 'Multímetro digital True RMS para medición de voltaje, corriente y resistencia.',
    imagen: '/imagenes/equipos/multimetro.jpg',
    duracionMax: 15,
    // Unidades físicas: códigos INV-MUL-0090 en adelante
    prefijo: 'MUL',
    inicio: 90,
    estados: ['disponible', 'disponible', 'disponible', 'disponible', 'disponible', 'disponible', 'disponible', 'disponible', 'disponible', 'mantenimiento']
  },
  {
    codigo: 'INV-0010',
    nombre: 'Laptop Dell Latitude 5420',
    marca: 'Dell',
    modelo: 'Latitude 5420',
    categoria: 'computo',
    descripcion: 'Laptop para simulación, programación y trabajo de laboratorio fuera del campus.',
    imagen: '/imagenes/equipos/laptop-dell.webp',
    duracionMax: 15,
    // Unidades físicas: códigos INV-LAP-0100 en adelante
    prefijo: 'LAP',
    inicio: 100,
    estados: ['disponible', 'mantenimiento', 'disponible', 'mantenimiento', 'disponible', 'mantenimiento']
  },
  {
    codigo: 'INV-0011',
    nombre: 'Switch Cisco Catalyst 2960',
    marca: 'Cisco',
    modelo: 'Catalyst 2960',
    categoria: 'redes',
    descripcion: 'Switch administrable de 24 puertos para prácticas de configuración de redes.',
    imagen: '/imagenes/equipos/switch-cisco.jpg',
    duracionMax: 15,
    // Unidades físicas: códigos INV-SWI-0110 en adelante
    prefijo: 'SWI',
    inicio: 110,
    estados: ['disponible', 'disponible', 'disponible', 'mantenimiento']
  },
  {
    codigo: 'INV-0012',
    nombre: 'Router MikroTik hAP ac²',
    marca: 'MikroTik',
    modelo: 'hAP ac2',
    categoria: 'redes',
    descripcion: 'Router inalámbrico de doble banda para laboratorios de redes y enrutamiento.',
    imagen: '/imagenes/equipos/router-mikrotik.webp',
    duracionMax: 15,
    // Unidades físicas: códigos INV-ROU-0120 en adelante
    prefijo: 'ROU',
    inicio: 120,
    estados: ['disponible', 'disponible', 'disponible', 'disponible', 'mantenimiento']
  },
  {
    codigo: 'INV-0013',
    nombre: 'Micrófono Shure SM58',
    marca: 'Shure',
    modelo: 'SM58',
    categoria: 'audiovisual',
    descripcion: 'Micrófono dinámico cardioide para grabación de voz y presentaciones.',
    imagen: '/imagenes/equipos/microfono-shure.webp',
    duracionMax: 7,
    // Unidades físicas: códigos INV-MIC-0130 en adelante
    prefijo: 'MIC',
    inicio: 130,
    estados: ['disponible', 'disponible', 'disponible', 'disponible', 'disponible', 'disponible']
  },
  {
    codigo: 'INV-0014',
    nombre: 'Kit de óptica Pasco',
    marca: 'Pasco',
    modelo: 'OS-8515C',
    categoria: 'fisica',
    descripcion: 'Kit de óptica con banco, lentes, espejos y fuentes de luz para el laboratorio de física.',
    imagen: '/imagenes/equipos/kit-optica.jpg',
    duracionMax: null,
    // Unidades físicas: códigos INV-OPT-0140 en adelante
    prefijo: 'OPT',
    inicio: 140,
    estados: ['disponible', 'disponible']
  },
  {
    codigo: 'INV-0015',
    nombre: 'Analizador lógico Saleae',
    marca: 'Saleae',
    modelo: 'Logic Pro 8',
    categoria: 'medicion',
    descripcion: 'Analizador lógico de 8 canales para depurar buses digitales y protocolos de comunicación.',
    imagen: '/imagenes/equipos/analizador-logico.jpg',
    duracionMax: 15,
    // Unidades físicas: códigos INV-ANA-0150 en adelante
    prefijo: 'ANA',
    inicio: 150,
    estados: ['disponible', 'mantenimiento']
  },
  {
    codigo: 'INV-0016',
    nombre: 'Mini PC Intel NUC 11',
    marca: 'Intel',
    modelo: 'NUC 11 Pro',
    categoria: 'computo',
    descripcion: 'Mini PC compacta para desarrollo, servidores de prueba y proyectos embebidos.',
    imagen: '/imagenes/equipos/mini-pc-intel-nuc.jpg',
    duracionMax: null,
    // Unidades físicas: códigos INV-NUC-0160 en adelante
    prefijo: 'NUC',
    inicio: 160,
    estados: ['disponible', 'disponible', 'disponible', 'disponible']
  }
]

export const codigoUnidad = (producto, posicion) =>
  `INV-${producto.prefijo}-${String(producto.inicio + posicion).padStart(4, '0')}`
