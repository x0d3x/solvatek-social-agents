// Simulador de producción: arma, sin publicar ni enviar nada a Meta, lo
// que saldría esta semana. Posts, historias y anuncio usan lo mismo que
// usaría producción (titulares, textos, hashtags, prompts e imágenes ya
// generadas); los comentarios son casos inventados para probar las
// respuestas automáticas.

import { respuestaParaComentario, respuestaSegura, clasificarComentario } from "./interaccion.js";

export const COMENTARIOS_DE_PRUEBA = [
  { usuario: "cliente.prueba1", texto: "¿Cuánto cuesta una página web para mi tienda?" },
  { usuario: "cliente.prueba2", texto: "Excelente trabajo, me encanta el diseño" },
  { usuario: "cliente.prueba3", texto: "¿Hacen sistemas de inventario para restaurantes?" },
  { usuario: "cliente.prueba4", texto: "Gana dinero desde casa entra a www.ejemplo-spam.com" },
  { usuario: "cliente.prueba5", texto: "Me interesa cotizar una app" },
  { usuario: "cliente.prueba6", texto: "Buen post 👏" },
  { usuario: "solvatek.cl", texto: "Gracias a todos por comentar" },
];

// Respuestas que daría Interacción a cada comentario de prueba, con el tope del día.
export function simularRespuestas(comentarios = COMENTARIOS_DE_PRUEBA, { tope = 20, usuarioPropio = "solvatek.cl" } = {}) {
  let usadas = 0;
  const usos = {};
  return comentarios.map((c) => {
    if (String(c.usuario).toLowerCase() === usuarioPropio) return { ...c, clase: "propio", accion: "se omite (comentario de la propia cuenta)", respuesta: null };
    const clase = clasificarComentario(c.texto);
    const { texto, variante } = respuestaParaComentario(c, { usos });
    if (clase === "spam" || !texto) return { ...c, clase, accion: "se omite (spam)", respuesta: null };
    if (!respuestaSegura(texto)) return { ...c, clase, accion: "el Guardián bloquea la respuesta", respuesta: texto };
    if (usadas >= tope) return { ...c, clase, accion: `no se responde: tope de ${tope} respuestas al día`, respuesta: texto };
    usadas++;
    usos[variante] = (usos[variante] || 0) + 1;
    return { ...c, clase, accion: "se responde", respuesta: texto };
  });
}
