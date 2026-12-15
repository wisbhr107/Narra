export type RolUsuario = 'admin' | 'lector';

export interface Usuario {
  id: string;
  nombre: string;
  email: string;
  rol: RolUsuario;
  avatar?: string;
}

export interface AutorHistoria {
  nombre: string;
  inicial: string;
  colorBg: string;
  colorTexto: string;
}

export interface Capitulo {
  id?: string;
  numero: number;
  titulo: string;
  subtitulo: string;
  cita?: string;
  texto: string[];
  html?: string;
}

export interface Historia {
  id: string;
  titulo: string;
  resumen: string;
  imagen: string;
  categoria: string;
  categoriaId?: string;
  etiquetas?: string[];
  temaTag?: string;
  estado?: 'Borrador' | 'Acabada' | string;
  visibilidad?: 'Privada' | 'Pública' | string;
  palabras?: number;
  fechaEdicion?: string;
  tiempoLectura?: string;
  fechaPublicacion?: string;
  autor?: AutorHistoria;
  marcador?: string | null;
  marcadorColor?: string;
  verificado?: boolean;
  capitulos?: Capitulo[];
}

export interface Categoria {
  id: string;
  nombre: string;
  descripcion: string;
  icono: string;
  fecha: string;
}

export interface PaginaManuscrito {
  id?: string;
  capitulo: string;
  html: string;
}

export interface AparienciaEditor {
  colorPapel: string;
  fuente: string;
}

export interface BorradorEditor {
  titulo?: string;
  paginas?: Record<number, PaginaManuscrito>;
  capitulosPendientes?: number[];
  historiaPendiente?: boolean;
  estado?: string;
  visibilidad?: string;
  categoriaId?: string;
  categoria?: string;
}

export interface ContextoAuth {
  usuario: Usuario | null;
  cargando: boolean;
  iniciarSesionGoogle: (credential: string) => Promise<Usuario>;
  cerrarSesion: () => Promise<void>;
}
