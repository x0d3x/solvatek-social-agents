// Almacén de la cola de trabajos.
// En línea usa D1 (binding DB): la cola, las publicaciones (anti-duplicados)
// y el historial de aprobaciones sobreviven a reinicios del Worker y se ven
// igual en todos los nodos. Sin DB (servidor local, tests) usa memoria con
// la misma interfaz.

export function crearAlmacen(env) {
  return env && env.DB ? almacenD1(env.DB) : almacenMemoria;
}

const COLUMNAS = ["id", "semana", "agente", "tipo", "tema", "detalle", "estado", "hash", "imagen", "hashtags", "motivo_rechazo", "orden", "extra"];
// Datos de la publicación real que no tienen columna propia (JSON en `extra`).
export const CAMPOS_EXTRA = ["imagenUrl", "generaciones", "esperaIntervalo", "publicacionId", "link", "publicacionFacebookId", "linkFacebook", "publicadoEn", "motivoBloqueo"];
function extraDe(t) {
  const e = {};
  for (const k of CAMPOS_EXTRA) if (t[k] !== undefined && t[k] !== null) e[k] = t[k];
  return Object.keys(e).length ? JSON.stringify(e) : null;
}

function aFila(t, orden) {
  return [
    t.id, t.semana, t.agente, t.tipo, t.tema ?? null, t.detalle ?? null, t.estado, t.hash,
    t.imagen ?? null, t.hashtags ? JSON.stringify(t.hashtags) : null, t.motivoRechazo ?? null, t.orden ?? orden, extraDe(t),
  ];
}

function deFila(f) {
  const t = { id: f.id, semana: f.semana, agente: f.agente, tipo: f.tipo, tema: f.tema, detalle: f.detalle, estado: f.estado, hash: f.hash };
  if (f.imagen) t.imagen = f.imagen;
  if (f.hashtags) t.hashtags = JSON.parse(f.hashtags);
  if (f.motivo_rechazo) t.motivoRechazo = f.motivo_rechazo;
  if (f.extra) Object.assign(t, JSON.parse(f.extra));
  return t;
}

function almacenD1(db) {
  return {
    async listarTrabajos(semana) {
      const { results } = await db.prepare("SELECT * FROM trabajos WHERE semana = ? ORDER BY orden, id").bind(semana).all();
      return results.map(deFila);
    },

    async hashesPublicados() {
      const { results } = await db.prepare("SELECT hash FROM publicaciones").all();
      return results.map((r) => r.hash);
    },

    // reemplazar=false: no pisa trabajos que ya existen (sembrar el plan es
    // idempotente aunque dos nodos lo hagan a la vez).
    async guardarTrabajos(lista, { reemplazar = false } = {}) {
      if (!lista.length) return;
      const verbo = reemplazar ? "INSERT OR REPLACE" : "INSERT OR IGNORE";
      const sql = `${verbo} INTO trabajos (${COLUMNAS.join(", ")}) VALUES (${COLUMNAS.map(() => "?").join(", ")})`;
      await db.batch(lista.map((t, i) => db.prepare(sql).bind(...aFila(t, i))));
    },

    // Avance de la cola: cambia estado (y detalle/motivo) solo si el trabajo
    // sigue en el estado que se leyó; así dos nodos no se pisan.
    async actualizarEstados(cambios) {
      if (!cambios.length) return;
      await db.batch(cambios.map((t) => db.prepare(
        "UPDATE trabajos SET estado = ?, detalle = ?, motivo_rechazo = ?, actualizado_en = datetime('now') WHERE id = ? AND estado = ?"
      ).bind(t.estado, t.detalle ?? null, t.motivoRechazo ?? null, t.id, t.desde)));
    },

    // Resultado del Publicador: estado y datos de la publicación real. Al
    // quedar «publicado» entra al registro anti-duplicados en el mismo batch.
    async guardarPublicacion(t, desde) {
      const pasos = [db.prepare("UPDATE trabajos SET estado = ?, imagen = ?, motivo_rechazo = ?, extra = ?, actualizado_en = datetime('now') WHERE id = ? AND estado = ?")
        .bind(t.estado, t.imagen ?? null, t.motivoRechazo ?? null, extraDe(t), t.id, desde)];
      if (t.estado === "publicado") {
        pasos.push(db.prepare("INSERT OR IGNORE INTO publicaciones (trabajo_id, hash, plataforma, url_publicada) VALUES (?, ?, 'instagram', ?)").bind(t.id, t.hash, t.link ?? null));
        // Si el registro ya existía (se crea al aprobar), se le agrega el link.
        if (t.link) pasos.push(db.prepare("UPDATE publicaciones SET url_publicada = ? WHERE hash = ? AND url_publicada IS NULL").bind(t.link, t.hash));
      }
      await db.batch(pasos);
    },

    // Reescribe texto, estado, hash e imagen de trabajos que ya existen,
    // sin tocar su orden en la cola (revisión antes del diseño).
    async reescribirTrabajos(lista) {
      if (!lista.length) return;
      await db.batch(lista.map((t) => db.prepare(
        "UPDATE trabajos SET detalle = ?, estado = ?, hash = ?, imagen = ?, hashtags = ?, motivo_rechazo = ?, extra = ?, actualizado_en = datetime('now') WHERE id = ?"
      ).bind(t.detalle ?? null, t.estado, t.hash, t.imagen ?? null, t.hashtags ? JSON.stringify(t.hashtags) : null, t.motivoRechazo ?? null, extraDe(t), t.id)));
    },

    async ponerImagen(id, imagen) {
      await db.prepare("UPDATE trabajos SET imagen = ?, actualizado_en = datetime('now') WHERE id = ?").bind(imagen, id).run();
    },

    async quitarImagenes(ids) {
      if (!ids.length) return;
      await db.prepare(`UPDATE trabajos SET imagen = NULL, actualizado_en = datetime('now') WHERE id IN (${ids.map(() => "?").join(", ")})`).bind(...ids).run();
    },

    async borrarTrabajos(ids) {
      if (!ids.length) return;
      await db.prepare(`DELETE FROM trabajos WHERE id IN (${ids.map(() => "?").join(", ")})`).bind(...ids).run();
    },

    // Registra la decisión del dueño sobre un trabajo que esperaba
    // aprobación. Todo va en un solo batch (transacción de D1). Si el
    // contenido ya estaba publicado, el índice UNIQUE de publicaciones.hash
    // aborta el batch completo y no queda nada a medias.
    async decidir(t, motivo = "") {
      const decision = t.estado === "rechazado" ? "rechazado" : "aprobado";
      const pasos = [];
      if (t.estado === "publicado") {
        pasos.push(db.prepare(
          "INSERT INTO publicaciones (trabajo_id, hash, plataforma) SELECT ?, ?, 'instagram' WHERE EXISTS (SELECT 1 FROM trabajos WHERE id = ? AND estado = 'esperando_aprobacion')"
        ).bind(t.id, t.hash, t.id));
      }
      const iUpdate = pasos.length;
      pasos.push(db.prepare(
        "UPDATE trabajos SET estado = ?, motivo_rechazo = ?, actualizado_en = datetime('now') WHERE id = ? AND estado = 'esperando_aprobacion'"
      ).bind(t.estado, t.motivoRechazo ?? null, t.id));
      pasos.push(db.prepare("INSERT INTO aprobaciones (trabajo_id, decision, motivo) VALUES (?, ?, ?)").bind(t.id, decision, motivo || null));
      let res;
      try {
        res = await db.batch(pasos);
      } catch (err) {
        if (String(err && err.message).includes("UNIQUE")) return { ok: false, error: "duplicado: ese contenido ya fue publicado" };
        throw err;
      }
      if (res[iUpdate].meta.changes === 0) return { ok: false, error: "el trabajo ya no está esperando aprobación" };
      return { ok: true };
    },

    // Historial para Analíticas: últimas publicaciones y decisiones, con el
    // tema y agente del trabajo si todavía existe en la cola.
    async historial(limite = 50) {
      const [pubs, aprs] = await db.batch([
        db.prepare("SELECT p.trabajo_id, p.plataforma, p.url_publicada, p.publicada_en, t.tema, t.detalle, t.agente FROM publicaciones p LEFT JOIN trabajos t ON t.id = p.trabajo_id ORDER BY p.id DESC LIMIT ?").bind(limite),
        db.prepare("SELECT a.trabajo_id, a.decision, a.motivo, a.fecha, t.tema, t.tipo, t.agente FROM aprobaciones a LEFT JOIN trabajos t ON t.id = a.trabajo_id ORDER BY a.id DESC LIMIT ?").bind(limite),
      ]);
      return { publicaciones: pubs.results, aprobaciones: aprs.results };
    },

    // Inicio fresco: cola y registro de publicaciones en cero. El historial
    // de aprobaciones se conserva como auditoría.
    async vaciarCola() {
      await db.batch([db.prepare("DELETE FROM trabajos"), db.prepare("DELETE FROM publicaciones")]);
    },
  };
}

const memoria = { trabajos: [], publicaciones: [], aprobaciones: [] };

export const almacenMemoria = {
  async listarTrabajos(semana) {
    return memoria.trabajos.filter((t) => t.semana === semana).map((t) => structuredClone(t));
  },
  async hashesPublicados() {
    return memoria.publicaciones.map((p) => p.hash);
  },
  async guardarTrabajos(lista, { reemplazar = false } = {}) {
    for (const t of lista) {
      const i = memoria.trabajos.findIndex((x) => x.id === t.id);
      if (i === -1) memoria.trabajos.push(structuredClone(t));
      else if (reemplazar) memoria.trabajos[i] = structuredClone(t);
    }
  },
  async actualizarEstados(cambios) {
    for (const t of cambios) {
      const g = memoria.trabajos.find((x) => x.id === t.id);
      if (!g || g.estado !== t.desde) continue;
      g.estado = t.estado;
      if (t.detalle !== undefined) g.detalle = t.detalle;
      if (t.motivoRechazo) g.motivoRechazo = t.motivoRechazo; else delete g.motivoRechazo;
    }
  },
  async guardarPublicacion(t, desde) {
    const i = memoria.trabajos.findIndex((x) => x.id === t.id);
    if (i === -1 || memoria.trabajos[i].estado !== desde) return;
    memoria.trabajos[i] = structuredClone(t);
    const previa = memoria.publicaciones.find((p) => p.hash === t.hash);
    if (t.estado === "publicado" && !previa)
      memoria.publicaciones.push({ trabajo_id: t.id, hash: t.hash, plataforma: "instagram", url_publicada: t.link ?? null, publicada_en: new Date().toISOString() });
    else if (t.estado === "publicado" && t.link && !previa.url_publicada) previa.url_publicada = t.link;
  },
  async reescribirTrabajos(lista) {
    for (const t of lista) {
      const i = memoria.trabajos.findIndex((x) => x.id === t.id);
      if (i === -1) continue;
      const nuevo = structuredClone(t);
      for (const k of Object.keys(nuevo)) if (nuevo[k] === undefined || nuevo[k] === null) delete nuevo[k];
      memoria.trabajos[i] = nuevo;
    }
  },
  async ponerImagen(id, imagen) {
    const g = memoria.trabajos.find((x) => x.id === id);
    if (g) g.imagen = imagen;
  },
  async quitarImagenes(ids) {
    for (const t of memoria.trabajos) if (ids.includes(t.id)) delete t.imagen;
  },
  async borrarTrabajos(ids) {
    memoria.trabajos = memoria.trabajos.filter((t) => !ids.includes(t.id));
  },
  async decidir(t, motivo = "") {
    const guardado = memoria.trabajos.find((x) => x.id === t.id);
    if (!guardado || guardado.estado !== "esperando_aprobacion") return { ok: false, error: "el trabajo ya no está esperando aprobación" };
    if (t.estado === "publicado") {
      if (memoria.publicaciones.some((p) => p.hash === t.hash)) return { ok: false, error: "duplicado: ese contenido ya fue publicado" };
      memoria.publicaciones.push({ trabajo_id: t.id, hash: t.hash, plataforma: "instagram", publicada_en: new Date().toISOString() });
    }
    guardado.estado = t.estado;
    if (t.motivoRechazo) guardado.motivoRechazo = t.motivoRechazo;
    memoria.aprobaciones.push({ trabajo_id: t.id, decision: t.estado === "rechazado" ? "rechazado" : "aprobado", motivo: motivo || null, fecha: new Date().toISOString() });
    return { ok: true };
  },
  async historial(limite = 50) {
    const de = (id) => memoria.trabajos.find((t) => t.id === id) || {};
    return {
      publicaciones: memoria.publicaciones.slice(-limite).reverse().map((p) => ({ trabajo_id: p.trabajo_id, plataforma: p.plataforma, url_publicada: p.url_publicada ?? null, publicada_en: p.publicada_en, tema: de(p.trabajo_id).tema ?? null, detalle: de(p.trabajo_id).detalle ?? null, agente: de(p.trabajo_id).agente ?? null })),
      aprobaciones: memoria.aprobaciones.slice(-limite).reverse().map((a) => ({ ...a, tema: de(a.trabajo_id).tema ?? null, tipo: de(a.trabajo_id).tipo ?? null, agente: de(a.trabajo_id).agente ?? null })),
    };
  },
  async vaciarCola() {
    memoria.trabajos = [];
    memoria.publicaciones = [];
  },
};

// Solo para tests: deja la memoria en cero.
export function _vaciarMemoria() {
  memoria.trabajos = [];
  memoria.publicaciones = [];
  memoria.aprobaciones = [];
}
