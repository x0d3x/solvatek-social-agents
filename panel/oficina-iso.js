// Oficina isométrica: escena pixel art en canvas 2D, sin librerías.
// Los avatares se mueven por una grilla con A* esquivando muebles y su
// actividad sale del estado real de cada agente (ver ACTIVIDAD más abajo).
// Uso: OficinaIso.montar(canvas, { alElegir(id) })
//      OficinaIso.actualizar(agentes, { pausado, sinConexion })
(() => {
  "use strict";

  /* ---------- Geometría ---------- */
  const TW = 32, TH = 16;          // baldosa isométrica 2:1
  const W = 22, H = 16;            // grilla de la planta
  const MURO = 60;                 // alto de los muros
  const PAD = 12;
  const LW = (W + H) * TW / 2 + PAD * 2;
  const LH = (W + H) * TH / 2 + MURO + PAD * 2 + 8;
  const OX = H * TW / 2 + PAD, OY = MURO + PAD;
  const proy = (x, y, z = 0) => [OX + (x - y) * TW / 2, OY + (x + y) * TH / 2 - z];

  // Relleno de polígono por líneas de barrido: bordes nítidos tipo pixel art.
  function poli(g, pts, color) {
    g.fillStyle = color;
    let y0 = Infinity, y1 = -Infinity;
    for (const p of pts) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    for (let y = Math.floor(y0); y < Math.ceil(y1); y++) {
      const yc = y + 0.5;
      let a = Infinity, b = -Infinity;
      for (let i = 0; i < pts.length; i++) {
        const [xa, ya] = pts[i], [xb, yb] = pts[(i + 1) % pts.length];
        if ((ya <= yc && yb > yc) || (yb <= yc && ya > yc)) {
          const x = xa + (yc - ya) * (xb - xa) / (yb - ya);
          a = Math.min(a, x); b = Math.max(b, x);
        }
      }
      const xa = Math.round(a), xb = Math.round(b);
      if (xb > xa) g.fillRect(xa, y, xb - xa, 1);
    }
  }

  const oscurecer = (hex, f) => {
    const n = parseInt(hex.slice(1), 16);
    const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(v * f))));
    return "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
  };

  // Caja isométrica: x,y,w,d en baldosas; z,h en píxeles.
  function caja(g, x, y, z, w, d, h, color, colores) {
    const [sup, izq, der] = colores || [color, oscurecer(color, 0.82), oscurecer(color, 0.66)];
    poli(g, [proy(x, y + d, z), proy(x + w, y + d, z), proy(x + w, y + d, z + h), proy(x, y + d, z + h)], izq);
    poli(g, [proy(x + w, y, z), proy(x + w, y + d, z), proy(x + w, y + d, z + h), proy(x + w, y, z + h)], der);
    poli(g, [proy(x, y, z + h), proy(x + w, y, z + h), proy(x + w, y + d, z + h), proy(x, y + d, z + h)], sup);
  }

  /* ---------- Planta de la oficina ---------- */
  const bloqueado = new Set();   // muebles que no se pueden cruzar
  const asientos = new Set();    // se pisan solo como destino final
  const k = (x, y) => x + "," + y;
  const muebles = [];            // { tx, ty, alto, dibujar(g) }

  function mueble(tx, ty, alto, dibujar, { bloquea = true, asiento = false } = {}) {
    muebles.push({ tx, ty, alto, dibujar });
    if (bloquea) bloqueado.add(k(tx, ty));
    if (asiento) asientos.add(k(tx, ty));
  }

  // Muebles (cada uno ocupa una baldosa; los grandes se arman por piezas).
  const MADERA = ["#d8b48a", "#b58e64", "#977252"];
  const escritorio = (tx, ty, i) => mueble(tx, ty, 34, (g) => {
    caja(g, tx + 0.05, ty + 0.12, 0, 0.9, 0.72, 10, null, MADERA);
    caja(g, tx + 0.48, ty + 0.2, 10, 0.34, 0.08, 1, "#4a4a4a");            // teclado
    caja(g, tx + 0.12, ty + 0.5, 10, 0.08, 0.3, 9, "#2b2b2f");             // monitor
    poli(g, [proy(tx + 0.2, ty + 0.52, 11), proy(tx + 0.2, ty + 0.78, 11), proy(tx + 0.2, ty + 0.78, 18), proy(tx + 0.2, ty + 0.52, 18)], "#5fd0ff");
    if (i % 3 === 0) caja(g, tx + 0.72, ty + 0.55, 10, 0.1, 0.1, 3, "#FF5C00");   // taza
    if (i % 3 === 1) caja(g, tx + 0.68, ty + 0.5, 10, 0.18, 0.22, 2, "#f4f1ea");  // papeles
    if (i % 3 === 2) { caja(g, tx + 0.7, ty + 0.55, 10, 0.12, 0.12, 3, "#8b5a3c"); caja(g, tx + 0.69, ty + 0.54, 13, 0.14, 0.14, 4, "#3f9b4b"); }
  });
  const sillaEscritorio = (tx, ty) => mueble(tx, ty, 26, (g) => {
    caja(g, tx + 0.45, ty + 0.4, 0, 0.1, 0.1, 5, "#333");
    caja(g, tx + 0.28, ty + 0.28, 5, 0.44, 0.44, 2, "#2f2a26");
    caja(g, tx + 0.28, ty + 0.2, 5, 0.44, 0.08, 14, "#3a332e");
  }, { bloquea: false, asiento: true });
  const sillaReunion = (tx, ty, dir) => mueble(tx, ty, 24, (g) => {
    const C = ["#FF7A2E", "#E25200", "#B94400"];
    caja(g, tx + 0.25, ty + 0.25, 0, 0.5, 0.5, 6, null, C);
    if (dir === "+y") caja(g, tx + 0.25, ty + 0.17, 6, 0.5, 0.08, 10, null, C);
    if (dir === "+x") caja(g, tx + 0.17, ty + 0.25, 6, 0.08, 0.5, 10, null, C);
  }, { bloquea: false, asiento: true });
  const mesa = (tx, ty) => mueble(tx, ty, 20, (g) => caja(g, tx, ty, 0, 1, 1, 9, null, ["#6b4f3a", "#553e2d", "#463324"]));
  const sofa = (tx, ty, dir) => mueble(tx, ty, 26, (g) => {
    const C = ["#ef7b35", "#cf5f1f", "#ad4c17"];
    caja(g, tx + 0.05, ty + 0.05, 0, 0.9, 0.9, 6, null, C);
    if (dir === "+x") caja(g, tx + 0.02, ty + 0.05, 6, 0.22, 0.9, 9, null, C);
    if (dir === "-y") caja(g, tx + 0.05, ty + 0.76, 6, 0.9, 0.2, 9, null, C);
  }, { bloquea: false, asiento: true });
  const planta = (tx, ty) => mueble(tx, ty, 40, (g) => {
    caja(g, tx + 0.3, ty + 0.3, 0, 0.4, 0.4, 8, "#8b5a3c");
    for (const [dx, dy, z, s] of [[0.2, 0.25, 8, 0.6], [0.28, 0.3, 16, 0.44], [0.34, 0.36, 23, 0.3]])
      caja(g, tx + dx, ty + dy, z, s, s, 8, null, ["#57b663", "#3f9b4b", "#2f7d3a"]);
  });
  const cafetera = (tx, ty) => mueble(tx, ty, 40, (g) => {
    caja(g, tx + 0.05, ty + 0.1, 0, 0.9, 0.8, 14, null, ["#efe9e1", "#cfc6bb", "#b5aa9d"]);
    caja(g, tx + 0.3, ty + 0.3, 14, 0.45, 0.4, 16, "#3a3a3a");
    poli(g, [proy(tx + 0.4, ty + 0.7, 20), proy(tx + 0.5, ty + 0.7, 20), proy(tx + 0.5, ty + 0.7, 22), proy(tx + 0.4, ty + 0.7, 22)], "#ff3b30");
  });
  const meson = (tx, ty) => mueble(tx, ty, 26, (g) => {
    caja(g, tx + 0.05, ty + 0.1, 0, 0.9, 0.8, 14, null, ["#efe9e1", "#cfc6bb", "#b5aa9d"]);
    caja(g, tx + 0.25, ty + 0.35, 14, 0.12, 0.12, 4, "#FF5C00");
    caja(g, tx + 0.55, ty + 0.4, 14, 0.12, 0.12, 4, "#f4f1ea");
  });
  const dispensador = (tx, ty) => mueble(tx, ty, 44, (g) => {
    caja(g, tx + 0.25, ty + 0.25, 0, 0.5, 0.5, 18, null, ["#f2f2f2", "#d6d6d6", "#bdbdbd"]);
    caja(g, tx + 0.32, ty + 0.32, 18, 0.36, 0.36, 12, null, ["#9fd8ff", "#7cc4f5", "#5eaee6"]);
  });
  const mesaCentro = (tx, ty) => mueble(tx, ty, 16, (g) => caja(g, tx + 0.1, ty + 0.05, 0, 0.8, 0.9, 5, null, ["#3a3330", "#2c2623", "#211c1a"]));
  const vidrio = (tx, ty, eje) => mueble(tx, ty, 40, (g) => {
    const v = ["rgba(170,215,240,.45)", "rgba(140,190,220,.45)", "rgba(120,170,205,.45)"];
    if (eje === "x") { caja(g, tx, ty + 0.45, 0, 1, 0.1, 30, null, v); caja(g, tx, ty + 0.45, 30, 1, 0.1, 2, "#3b3b3b"); }
    else { caja(g, tx + 0.45, ty, 0, 0.1, 1, 30, null, v); caja(g, tx + 0.45, ty, 30, 0.1, 1, 2, "#3b3b3b"); }
  });
  const estante = (tx, ty) => mueble(tx, ty, 52, (g) => {
    caja(g, tx + 0.05, ty + 0.1, 0, 0.9, 0.6, 40, null, MADERA);
    const libros = ["#FF5C00", "#2563EB", "#0F766E", "#9D174D", "#f4f1ea", "#CA8A04"];
    for (let fila = 0; fila < 3; fila++)
      for (let i = 0; i < 6; i++) {
        const x0 = tx + 0.1 + i * 0.13, z0 = 4 + fila * 12;
        poli(g, [proy(x0, ty + 0.7, z0), proy(x0 + 0.1, ty + 0.7, z0), proy(x0 + 0.1, ty + 0.7, z0 + 8 - (i % 2)), proy(x0, ty + 0.7, z0 + 8 - (i % 2))], libros[(i + fila) % 6]);
      }
  });
  const impresora = (tx, ty) => mueble(tx, ty, 30, (g) => {
    caja(g, tx + 0.15, ty + 0.15, 0, 0.7, 0.7, 10, null, MADERA);
    caja(g, tx + 0.2, ty + 0.2, 10, 0.6, 0.6, 8, null, ["#e9e9e9", "#c9c9c9", "#a9a9a9"]);
    caja(g, tx + 0.3, ty + 0.3, 18, 0.4, 0.3, 1, "#ffffff");
  });
  const recepcion = (tx, ty) => mueble(tx, ty, 28, (g) => {
    caja(g, tx, ty + 0.15, 0, 1, 0.7, 14, null, ["#f6f3ee", "#FF5C00", "#d84e00"]);
    caja(g, tx - 0.02, ty + 0.12, 14, 1.04, 0.76, 2, "#171310");
  });

  // Escritorios: sillas en y-1 detrás de cada escritorio, el agente mira a cámara.
  const COL_ESCRITORIO = [9, 11, 13, 15, 17, 19];
  const FILA_ESCRITORIO = [3, 7, 11];
  const puestos = [];
  FILA_ESCRITORIO.forEach((fy, f) => COL_ESCRITORIO.forEach((fx, c) => {
    // 18 escritorios (3 filas de 6): uno por agente y uno libre.
    const i = puestos.length;
    escritorio(fx, fy, i);
    sillaEscritorio(fx, fy - 1);
    puestos.push({ x: fx, y: fy - 1, dir: "+y", dx: 0, dy: 0.22, alto: 6 });
  }));

  // Sala de reuniones (x 0..6, y 0..5), cerrada con vidrio y puerta en (7,3).
  for (let x = 2; x <= 4; x++) for (let y = 2; y <= 3; y++) mesa(x, y);
  const reunion = [];
  const silla = (x, y, dir) => { sillaReunion(x, y, dir); reunion.push({ x, y, dir, dx: 0, dy: 0, alto: 6 }); };
  silla(2, 1, "+y"); silla(3, 1, "+y"); silla(4, 1, "+y");
  silla(1, 2, "+x"); silla(1, 3, "+x");
  silla(5, 2, "-x"); silla(5, 3, "-x");
  silla(2, 4, "-y"); silla(3, 4, "-y"); silla(4, 4, "-y");
  for (let y = 0; y <= 5; y++) if (y !== 3) vidrio(7, y, "y");
  for (let x = 0; x <= 7; x++) vidrio(x, 6, "x");
  planta(6, 0); planta(0, 5);

  // Zona de descanso (x 0..7, y 9..15).
  const descanso = [];
  for (let y = 10; y <= 13; y++) { sofa(0, y, "+x"); descanso.push({ x: 0, y, dir: "+x", dx: 0.05, dy: 0, alto: 5 }); }
  for (let x = 2; x <= 4; x++) { sofa(x, 15, "-y"); descanso.push({ x, y: 15, dir: "-y", dx: 0, dy: -0.05, alto: 5 }); }
  mesaCentro(2, 11); mesaCentro(2, 12);
  dispensador(5, 9); cafetera(6, 9); meson(7, 9);
  planta(0, 9); planta(0, 15); planta(6, 15);
  for (const [x, y, dir] of [[5, 10, "-y"], [6, 10, "-y"], [7, 10, "-y"], [4, 11, "-x"], [4, 12, "-x"], [3, 13, "-y"], [6, 12, "-x"], [5, 14, "-y"], [7, 12, "-x"], [6, 14, "-y"], [7, 13, "-x"]])
    descanso.push({ x, y, dir, dx: 0, dy: 0, alto: 0 });

  // Recepción, entrada y decoración.
  recepcion(17, 13); recepcion(18, 13); recepcion(19, 13);
  planta(20, 13); planta(8, 0); planta(21, 9); planta(8, 15);
  estante(20, 0); estante(21, 0);
  impresora(21, 5);

  const libre = (x, y) => x >= 0 && y >= 0 && x < W && y < H && !bloqueado.has(k(x, y));

  /* ---------- Fondo estático: piso, muros y ventanas ---------- */
  function zonaPiso(x, y) {
    if (x <= 6 && y <= 5) return ((x + y) % 2) ? "#55657a" : "#4d5d72";      // alfombra sala
    if (x >= 1 && x <= 5 && y >= 10 && y <= 14) return (y % 2) ? "#ff8a45" : "#f57a32"; // alfombra descanso
    if (x <= 7 && y >= 9) return ((x + y) % 2) ? "#c99a68" : "#bf905f";      // madera descanso
    if (x >= 20 && y >= 15) return "#3a332e";                                // felpudo de entrada
    return ((x + y) % 2) ? "#ddd6cc" : "#d4ccc1";                             // piso oficina
  }

  function pintarFondo() {
    const c = document.createElement("canvas");
    c.width = LW; c.height = LH;
    const g = c.getContext("2d");
    // Muro derecho (plano y=0) y muro izquierdo (plano x=0).
    poli(g, [proy(0, 0, 0), proy(W, 0, 0), proy(W, 0, MURO), proy(0, 0, MURO)], "#e4dbd0");
    poli(g, [proy(0, 0, 0), proy(0, H, 0), proy(0, H, MURO), proy(0, 0, MURO)], "#efe8df");
    poli(g, [proy(0, 0, 0), proy(W, 0, 0), proy(W, 0, 5), proy(0, 0, 5)], "#9c8b7b");
    poli(g, [proy(0, 0, 0), proy(0, H, 0), proy(0, H, 5), proy(0, 0, 5)], "#a89787");
    poli(g, [proy(0, 0, 20), proy(W, 0, 20), proy(W, 0, 23), proy(0, 0, 23)], "#FF5C00");
    poli(g, [proy(0, 0, 20), proy(0, H, 20), proy(0, H, 23), proy(0, 0, 23)], "#FF5C00");
    poli(g, [proy(0, 0, MURO), proy(W, 0, MURO), proy(W, 0, MURO + 3), proy(0, 0, MURO + 3)], "#4a3f36");
    poli(g, [proy(0, 0, MURO), proy(0, H, MURO), proy(0, H, MURO + 3), proy(0, 0, MURO + 3)], "#5a4d42");
    // Ventanas.
    const ventanaY = (x0, x1) => {
      poli(g, [proy(x0, 0, 26), proy(x1, 0, 26), proy(x1, 0, 52), proy(x0, 0, 52)], "#3b3b3b");
      poli(g, [proy(x0 + 0.08, 0, 28), proy(x1 - 0.08, 0, 28), proy(x1 - 0.08, 0, 50), proy(x0 + 0.08, 0, 50)], "#9fd3f0");
      poli(g, [proy(x0 + 0.08, 0, 39), proy(x1 - 0.08, 0, 39), proy(x1 - 0.08, 0, 41), proy(x0 + 0.08, 0, 41)], "#3b3b3b");
      poli(g, [proy(x0 + 0.2, 0, 42), proy(x0 + 0.45, 0, 42), proy(x0 + 0.45, 0, 48), proy(x0 + 0.2, 0, 48)], "#d4efff");
    };
    const ventanaX = (y0, y1) => {
      poli(g, [proy(0, y0, 26), proy(0, y1, 26), proy(0, y1, 52), proy(0, y0, 52)], "#3b3b3b");
      poli(g, [proy(0, y0 + 0.08, 28), proy(0, y1 - 0.08, 28), proy(0, y1 - 0.08, 50), proy(0, y0 + 0.08, 50)], "#b5def5");
      poli(g, [proy(0, y0 + 0.08, 39), proy(0, y1 - 0.08, 39), proy(0, y1 - 0.08, 41), proy(0, y0 + 0.08, 41)], "#3b3b3b");
    };
    ventanaY(9.2, 10.8); ventanaY(18.4, 19.8);
    ventanaX(1.6, 4.2); ventanaX(9.4, 10.9); ventanaX(11.6, 13.1);
    // Pizarra de la sala de reuniones.
    poli(g, [proy(1.6, 0, 26), proy(5.4, 0, 26), proy(5.4, 0, 50), proy(1.6, 0, 50)], "#8a8f96");
    poli(g, [proy(1.7, 0, 27), proy(5.3, 0, 27), proy(5.3, 0, 49), proy(1.7, 0, 49)], "#fbfbf8");
    poli(g, [proy(2, 0, 43), proy(3.6, 0, 43), proy(3.6, 0, 45), proy(2, 0, 45)], "#2563EB");
    poli(g, [proy(2, 0, 37), proy(4.6, 0, 37), proy(4.6, 0, 38), proy(2, 0, 38)], "#7a7a7a");
    poli(g, [proy(2, 0, 33), proy(4.1, 0, 33), proy(4.1, 0, 34), proy(2, 0, 34)], "#FF5C00");
    // Letrero de marca sobre los escritorios.
    const [sx, sy] = proy(12.6, 0, 33);
    g.save();
    g.setTransform(1, 0.5, 0, 1, sx, sy);
    g.font = "bold 17px Impact, 'Arial Black', sans-serif";
    g.fillStyle = "#171310"; g.fillText("SOLVA", 0, 0);
    g.fillStyle = "#FF5C00"; g.fillText("TEK", g.measureText("SOLVA").width, 0);
    g.restore();
    // Piso y canto frontal.
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
      poli(g, [proy(x, y), proy(x + 1, y), proy(x + 1, y + 1), proy(x, y + 1)], zonaPiso(x, y));
    poli(g, [proy(0, H, 0), proy(W, H, 0), proy(W, H, -7), proy(0, H, -7)], "#8d7f72");
    poli(g, [proy(W, 0, 0), proy(W, H, 0), proy(W, H, -7), proy(W, 0, -7)], "#75685c");
    return c;
  }

  function prerenderMuebles() {
    for (const m of muebles) {
      const [bx, by] = proy(m.tx, m.ty, 0);
      const c = document.createElement("canvas");
      c.width = 40; c.height = m.alto + 24;
      const g = c.getContext("2d");
      m.ox = Math.round(bx - 20); m.oy = Math.round(by - m.alto - 4);
      g.translate(-m.ox, -m.oy);
      m.dibujar(g);
      m.sprite = c;
      m.prof = m.tx + m.ty + 1;
    }
  }

  /* ---------- Avatares pixel art ---------- */
  const CAMISAS = ["#3F3A36", "#FF5C00", "#2563EB", "#7C3AED", "#0F766E", "#B45309", "#DC2626", "#059669", "#DB2777", "#475569", "#CA8A04", "#0EA5E9", "#9D174D"];
  const PIELES = ["#F1C7A5", "#D9A47E", "#B9805A", "#8D5A3C", "#F5D3B8"];
  const PELOS = ["#2A1B12", "#6B3E1F", "#C9A15B", "#111111", "#8A4B2A", "#D9D4CF", "#A0522D"];
  const PANTALONES = ["#2B2F3A", "#3B3026", "#1F2937", "#4B5563"];

  function paleta(i) {
    const camisa = CAMISAS[i % CAMISAS.length];
    const pant = PANTALONES[i % PANTALONES.length];
    return {
      camisa, sombra: oscurecer(camisa, 0.75), piel: PIELES[(i * 3) % PIELES.length],
      pelo: PELOS[(i * 5 + 1) % PELOS.length], pant, pantS: oscurecer(pant, 0.8),
      estilo: i % 4, zapato: "#2a211b",
    };
  }

  // Contorno oscuro de 1 px alrededor de la figura, como en el pixel art clásico.
  function contorno(g, w, h) {
    const img = g.getImageData(0, 0, w, h), d = img.data, out = new Uint8ClampedArray(d);
    const op = (x, y) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (op(x, y)) continue;
      if (op(x - 1, y) || op(x + 1, y) || op(x, y - 1) || op(x, y + 1)) {
        const j = (y * w + x) * 4;
        out[j] = 30; out[j + 1] = 22; out[j + 2] = 16; out[j + 3] = 220;
      }
    }
    img.data.set(out); g.putImageData(img, 0, 0);
  }

  // vista: frente | espalda; pose: pie | camina | sentado | teclea.
  function spriteAvatar(p, vista, pose, frame) {
    const c = document.createElement("canvas");
    c.width = 18; c.height = 34;
    const g = c.getContext("2d");
    const r = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x + 3, y + 9, w, h); };
    const sentado = pose === "sentado" || pose === "teclea";
    const bob = pose === "camina" && frame % 2 === 1 ? -1 : 0;
    const R = (x, y, w, h, col) => r(x, y + bob, w, h, col);

    // Piernas.
    if (sentado) {
      if (vista === "frente") {
        r(3, 16, 6, 2, p.pant); r(3, 18, 2, 3, p.pant); r(7, 18, 2, 3, p.pantS);
        r(2, 21, 3, 1, p.zapato); r(7, 21, 3, 1, p.zapato);
      } else r(3, 16, 6, 2, p.pant);
    } else {
      const a = pose === "camina" ? frame : 0;
      const izq = a === 1 ? 5 : 6, der = a === 3 ? 5 : 6;
      r(3, 16, 3, izq, p.pant); r(6, 16, 3, der, p.pantS);
      r(2 + (a === 1 ? 0 : 0), 16 + izq, 4, 1, p.zapato); r(6, 16 + der, 4, 1, p.zapato);
    }
    // Torso.
    R(2, 9, 8, 7, p.camisa); R(8, 9, 2, 7, p.sombra); R(2, 15, 8, 1, oscurecer(p.pant, 0.7));
    if (vista === "frente") R(5, 9, 2, 1, p.piel);
    // Brazos.
    if (pose === "teclea" && vista === "frente") {
      R(1, 10, 1, 3, p.camisa); R(10, 10, 1, 3, p.sombra);
      R(1, 13, 3, 1, p.camisa); R(8, 13, 3, 1, p.sombra);
      R(3, 13 - (frame === 0 ? 1 : 0), 2, 1, p.piel); R(7, 13 - (frame === 1 ? 1 : 0), 2, 1, p.piel);
    } else {
      const sw = pose === "camina" ? (frame === 1 ? -1 : frame === 3 ? 1 : 0) : 0;
      R(1, 10 + sw, 1, 5, p.camisa); R(10, 10 - sw, 1, 5, p.sombra);
      R(1, 15 + sw, 1, 1, p.piel); R(10, 15 - sw, 1, 1, p.piel);
    }
    // Cuello y cabeza.
    R(5, 8, 2, 1, p.piel);
    R(2, 1, 8, 7, p.piel);
    if (vista === "frente") {
      R(2, 0, 8, 2, p.pelo); R(2, 2, 1, 3, p.pelo); R(9, 2, 1, 2, p.pelo); R(3, 2, 3, 1, p.pelo);
      R(3, 4, 1, 1, "#1b1410"); R(6, 4, 1, 1, "#1b1410"); R(4, 6, 2, 1, "#c0705a");
      R(2, 5, 1, 1, oscurecer(p.piel, 0.88));
    } else {
      R(2, 0, 8, 7, p.pelo); R(4, 7, 4, 1, p.piel);
    }
    if (p.estilo === 1) { R(1, 2, 1, 6, p.pelo); R(10, 2, 1, 6, p.pelo); if (vista !== "frente") R(2, 7, 8, 2, p.pelo); }
    if (p.estilo === 2) R(4, -2, 4, 2, p.pelo);
    if (p.estilo === 3) { R(2, -1, 8, 2, p.camisa); if (vista === "frente") R(0, 1, 5, 1, p.sombra); }
    contorno(g, c.width, c.height);
    // Ancla: pies en (9, 32) de pie; cadera en (9, 25) sentado.
    return { c, ax: 9, ay: sentado ? 25 : 32 };
  }

  const cacheSprites = new Map();
  function sprite(av, vista, pose, frame) {
    const clave = av.id + vista + pose + frame;
    if (!cacheSprites.has(clave)) cacheSprites.set(clave, spriteAvatar(av.pal, vista, pose, frame));
    return cacheSprites.get(clave);
  }
  // +y y +x miran a cámara; -y y -x de espaldas. Los espejos completan las 4 direcciones.
  const VISTA = { "+y": ["frente", false], "+x": ["frente", true], "-x": ["espalda", false], "-y": ["espalda", true] };

  /* ---------- Búsqueda de caminos (A* en grilla, 4 vecinos) ---------- */
  function camino(desde, hasta) {
    const meta = k(hasta.x, hasta.y);
    const pasable = (x, y) => libre(x, y) && (!asientos.has(k(x, y)) || k(x, y) === meta);
    const abiertos = [{ x: desde.x, y: desde.y, g: 0, f: 0 }];
    const previo = new Map([[k(desde.x, desde.y), null]]);
    const costo = new Map([[k(desde.x, desde.y), 0]]);
    while (abiertos.length) {
      abiertos.sort((a, b) => a.f - b.f);
      const n = abiertos.shift();
      if (n.x === hasta.x && n.y === hasta.y) {
        const ruta = [];
        for (let c = k(n.x, n.y); c; c = previo.get(c)) ruta.unshift(c.split(",").map(Number));
        return ruta.slice(1);
      }
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = n.x + dx, y = n.y + dy, c = k(x, y);
        if (!pasable(x, y)) continue;
        const gN = n.g + 1;
        if (costo.has(c) && costo.get(c) <= gN) continue;
        costo.set(c, gN); previo.set(c, k(n.x, n.y));
        abiertos.push({ x, y, g: gN, f: gN + Math.abs(x - hasta.x) + Math.abs(y - hasta.y) });
      }
    }
    return null;
  }

  /* ---------- Estado real → actividad ---------- */
  // trabajando → teclea en su escritorio; en_cola / bloqueado → sentado en su
  // puesto esperando turno; esperando_aprobacion → sala de reuniones;
  // listo / sin_tareas → zona de descanso. Pausa general → todos quietos en
  // su puesto. Sin conexión con la API → todos a descanso.
  function actividadDe(estadoAgente, opciones) {
    if (opciones.sinConexion) return "descanso";
    if (opciones.pausado) return "puesto";
    switch (estadoAgente) {
      case "trabajando": return "trabajar";
      case "en_cola": case "bloqueado": return "puesto";
      case "esperando_aprobacion": return "reunion";
      default: return "descanso";
    }
  }

  const avatares = new Map();
  let opcionesVista = { pausado: false, sinConexion: false };
  const ocupados = new Set();

  function tomarLugar(lista, av) {
    const disponibles = lista.filter((s) => !ocupados.has(k(s.x, s.y)));
    if (!disponibles.length) return null;
    const s = disponibles[Math.floor(Math.random() * Math.min(disponibles.length, 4))];
    ocupados.add(k(s.x, s.y));
    return s;
  }

  function destinoPara(av, actividad) {
    if (actividad === "trabajar" || actividad === "puesto") return av.puesto || tomarLugar(descanso, av);
    if (actividad === "reunion") return tomarLugar(reunion, av) || av.puesto;
    return tomarLugar(descanso, av) || av.puesto;
  }

  function irA(av, lugar, instantaneo) {
    if (av.lugar && av.lugar !== av.puesto) ocupados.delete(k(av.lugar.x, av.lugar.y));
    av.lugar = lugar;
    if (!lugar) return;
    if (instantaneo) { av.tx = lugar.x; av.ty = lugar.y; av.x = lugar.x + 0.5; av.y = lugar.y + 0.5; av.ruta = []; return; }
    const ruta = camino({ x: av.tx, y: av.ty }, lugar);
    if (ruta === null) { irA(av, lugar, true); return; }
    av.ruta = ruta;
  }

  function actualizar(agentes, opciones = {}) {
    opcionesVista = { pausado: !!opciones.pausado, sinConexion: !!opciones.sinConexion };
    (agentes || []).forEach((a, i) => {
      let av = avatares.get(a.id);
      const primera = !av;
      if (!av) {
        av = { id: a.id, pal: paleta(i), puesto: puestos[i] || null, ruta: [], dir: "+y", t: Math.random() * 10, proximoPaseo: 0 };
        avatares.set(a.id, av);
      }
      av.nombre = a.nombre; av.estado = a.estado;
      const act = actividadDe(a.estado, opcionesVista);
      if (act !== av.actividad) {
        av.actividad = act;
        if (primera) { av.tx = (av.puesto || descanso[0]).x; av.ty = (av.puesto || descanso[0]).y; }
        irA(av, destinoPara(av, act), primera);
        av.proximoPaseo = performance.now() + 8000 + Math.random() * 12000;
      }
    });
    const ids = new Set((agentes || []).map((a) => a.id));
    for (const [id, av] of avatares) if (!ids.has(id)) { irA(av, null); avatares.delete(id); }
  }

  /* ---------- Bucle de animación ---------- */
  const VELOCIDAD = 2.4; // baldosas por segundo
  function avanzar(av, dt, ahora) {
    av.t += dt;
    if (av.ruta.length) {
      const [nx, ny] = av.ruta[0];
      const cx = nx + 0.5, cy = ny + 0.5;
      const dx = cx - av.x, dy = cy - av.y;
      const dist = Math.hypot(dx, dy), paso = VELOCIDAD * dt;
      if (Math.abs(dx) > Math.abs(dy)) av.dir = dx > 0 ? "+x" : "-x"; else if (dy) av.dir = dy > 0 ? "+y" : "-y";
      if (dist <= paso) { av.x = cx; av.y = cy; av.tx = nx; av.ty = ny; av.ruta.shift(); }
      else { av.x += dx / dist * paso; av.y += dy / dist * paso; }
      return;
    }
    // En descanso, de vez en cuando cambia de lugar (café, sillón).
    if (av.actividad === "descanso" && ahora > av.proximoPaseo) {
      av.proximoPaseo = ahora + 10000 + Math.random() * 15000;
      if (Math.random() < 0.6) { const nuevo = tomarLugar(descanso, av); if (nuevo) irA(av, nuevo); }
    }
  }

  function poseDe(av) {
    if (av.ruta.length) return { pose: "camina", frame: Math.floor(av.t * 8) % 4, dir: av.dir };
    const l = av.lugar;
    const dir = l ? l.dir : av.dir;
    const sentado = l && l.alto > 0;
    if (av.actividad === "trabajar" && l === av.puesto) return { pose: "teclea", frame: Math.floor(av.t * 5 + (av.t % 1.7 > 1.4 ? 1 : 0)) % 2, dir };
    return { pose: sentado ? "sentado" : "pie", frame: 0, dir };
  }

  const COLOR_ESTADO = {
    trabajando: "#16a34a", esperando_aprobacion: "#f59e0b", en_cola: "#2563eb",
    bloqueado: "#dc2626", listo: "#16a34a", sin_tareas: "#9ca3af", pausado: "#6b7280",
  };
  const ICONO = { esperando_aprobacion: "⏳", bloqueado: "⛔", listo: "✓" };

  let lienzo, ctx, bajo, gBajo, fondo, escala = 2, dpr = 1, alElegir = null, ultimo = 0, sobre = null;
  const dibujados = [];

  function medir() {
    if (!lienzo) return;
    dpr = window.devicePixelRatio || 1;
    const ancho = lienzo.parentElement.clientWidth || LW;
    const maxAlto = Math.max(320, window.innerHeight * 0.78);
    let s = Math.min(ancho * dpr / LW, maxAlto * dpr / LH);
    if (s >= 2) s = Math.floor(s);
    escala = s;
    const w = Math.round(LW * s), h = Math.round(LH * s);
    if (lienzo.width === w && lienzo.height === h) return; // sin cambios: no tocar el layout
    lienzo.width = w; lienzo.height = h;
    lienzo.style.width = w / dpr + "px"; lienzo.style.height = h / dpr + "px";
  }
  // Medir en el siguiente cuadro y no dentro del aviso del ResizeObserver:
  // cambiar el tamaño ahí mismo dispara el aviso «ResizeObserver loop».
  let medidaPendiente = false;
  function medirLuego() {
    if (medidaPendiente) return;
    medidaPendiente = true;
    requestAnimationFrame(() => { medidaPendiente = false; medir(); });
  }

  function cuadro(ahora) {
    requestAnimationFrame(cuadro);
    const dt = Math.min(0.1, (ahora - (ultimo || ahora)) / 1000);
    ultimo = ahora;
    for (const av of avatares.values()) avanzar(av, dt, ahora);
    if (!lienzo || !lienzo.offsetParent || document.hidden) return;

    gBajo.clearRect(0, 0, LW, LH);
    gBajo.drawImage(fondo, 0, 0);
    const objetos = muebles.map((m) => ({ prof: m.prof, m }));
    dibujados.length = 0;
    for (const av of avatares.values()) {
      const p = poseDe(av);
      const l = !av.ruta.length && av.lugar;
      const px = av.x + (l ? l.dx : 0), py = av.y + (l ? l.dy : 0);
      const [sx, sy] = proy(px, py, l ? l.alto : 0);
      const respira = p.pose === "pie" && av.actividad === "descanso" && Math.floor(av.t * 1.2) % 2 ? 1 : 0;
      objetos.push({ prof: av.x + av.y + 0.01, av, p, sx: Math.round(sx), sy: Math.round(sy) + respira });
    }
    objetos.sort((a, b) => a.prof - b.prof);
    for (const o of objetos) {
      if (o.m) { gBajo.drawImage(o.m.sprite, o.m.ox, o.m.oy); continue; }
      const [vista, espejo] = VISTA[o.p.dir] || VISTA["+y"];
      const s = sprite(o.av, vista, o.p.pose, o.p.frame);
      const x = o.sx - s.ax, y = o.sy - s.ay;
      if (espejo) { gBajo.save(); gBajo.scale(-1, 1); gBajo.drawImage(s.c, -(o.sx + (s.c.width - s.ax)), y); gBajo.restore(); }
      else gBajo.drawImage(s.c, x, y);
      dibujados.push({ av: o.av, x0: o.sx - 8, x1: o.sx + 8, y0: y + 4, y1: o.sy + 1, prof: o.prof, cabeza: y + 5 });
    }

    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, lienzo.width, lienzo.height);
    ctx.drawImage(bajo, 0, 0, lienzo.width, lienzo.height);
    rotular();
  }

  // Las etiquetas flotantes no se pisan: si choca con otra ya puesta, sube.
  const puestas = [];
  const choca = (a) => puestas.some((b) => a.x0 < b.x0 + b.w && b.x0 < a.x0 + a.w && a.y0 < b.y0 + b.h && b.y0 < a.y0 + a.h);
  function etiqueta(texto, x, y, { fondo = "rgba(23,19,16,.86)", color = "#fff", tam = 11, punto = null, borde = null, evitar = false } = {}) {
    ctx.font = `700 ${tam * dpr}px Montserrat, "Segoe UI", Arial, sans-serif`;
    const pad = 5 * dpr, pw = punto ? 9 * dpr : 0;
    const w = ctx.measureText(texto).width + pad * 2 + pw + (evitar ? 16 * dpr : 0), h = (tam + 7) * dpr;
    const x0 = Math.round(x - w / 2);
    let y0 = Math.round(y - h);
    if (evitar) {
      for (let i = 0; i < 6 && choca({ x0, y0, w, h }); i++) y0 -= h + 2 * dpr;
      puestas.push({ x0, y0, w, h });
    }
    ctx.fillStyle = fondo;
    ctx.beginPath(); ctx.roundRect(x0, y0, w, h, 5 * dpr); ctx.fill();
    if (borde) { ctx.strokeStyle = borde; ctx.lineWidth = 2 * dpr; ctx.stroke(); }
    if (punto) { ctx.fillStyle = punto; ctx.beginPath(); ctx.arc(x0 + pad + 3 * dpr, y0 + h / 2, 3.5 * dpr, 0, 7); ctx.fill(); }
    ctx.fillStyle = color; ctx.textBaseline = "middle";
    ctx.fillText(texto, x0 + pad + pw, y0 + h / 2 + 0.5 * dpr);
    return { x0, y0, w, h };
  }

  function rotular() {
    const S = escala;
    // Rótulos de zonas en el piso.
    for (const [txt, x, y] of [["SALA DE REUNIONES", 3.5, 5.4], ["ZONA DE DESCANSO", 2.6, 8.4], ["ESCRITORIOS", 15, 0.9], ["RECEPCIÓN", 18.5, 14.8], ["ENTRADA", 21, 15.9]]) {
      const [sx, sy] = proy(x, y);
      ctx.font = `800 ${10 * dpr}px Montserrat, "Segoe UI", Arial, sans-serif`;
      ctx.fillStyle = "rgba(23,19,16,.45)"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(txt, sx * S, sy * S);
    }
    ctx.textAlign = "left";
    // Placas con el nombre en cada escritorio.
    for (const av of avatares.values()) {
      if (!av.puesto || !av.nombre) continue;
      const [sx, sy] = proy(av.puesto.x + 0.5, av.puesto.y + 1.86, 2);
      etiqueta(av.nombre, sx * S, sy * S, { fondo: "rgba(255,255,255,.88)", color: "#3b322b", tam: 8 });
    }
    // Nombre flotante e indicador de estado sobre cada avatar (de adelante hacia atrás).
    puestas.length = 0;
    const orden = [...dibujados].sort((a, b) => b.prof - a.prof);
    for (const d of orden) {
      const av = d.av;
      const pausa = opcionesVista.pausado, sin = opcionesVista.sinConexion;
      const color = sin ? "#9ca3af" : pausa ? "#6b7280" : COLOR_ESTADO[av.estado] || "#9ca3af";
      const x = (d.x0 + d.x1) / 2 * S, y = (d.cabeza - 2) * S;
      const r = etiqueta(av.nombre, x, y, { punto: color, borde: sobre === av ? "#FF5C00" : null, evitar: true });
      d.etq = r;
      if (r.y0 + r.h < y - 2 * dpr) { ctx.strokeStyle = "rgba(23,19,16,.6)"; ctx.lineWidth = dpr; ctx.beginPath(); ctx.moveTo(x, r.y0 + r.h); ctx.lineTo(x, y); ctx.stroke(); }
      const icono = sin || av.actividad === "descanso" ? "☕" : pausa ? "⏸" : ICONO[av.estado];
      if (icono) {
        ctx.font = `${12 * dpr}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
        ctx.textBaseline = "middle";
        ctx.fillText(icono, r.x0 + r.w - 15 * dpr, r.y0 + r.h / 2);
      }
    }
    if (opcionesVista.sinConexion) etiqueta("Sin conexión con el sistema: el equipo espera en descanso", lienzo.width / 2, 30 * dpr, { fondo: "rgba(255,255,255,.94)", color: "#7a1f1f", tam: 12 });
    else if (opcionesVista.pausado) etiqueta("Sistema en pausa: cada agente quieto en su puesto", lienzo.width / 2, 30 * dpr, { fondo: "rgba(255,255,255,.94)", color: "#7a1f1f", tam: 12 });
  }

  function avatarEn(evento) {
    const r = lienzo.getBoundingClientRect();
    const x = (evento.clientX - r.left) * LW / r.width, y = (evento.clientY - r.top) * LH / r.height;
    const cx = x * escala, cy = y * escala;
    let elegido = null;
    for (const d of dibujados) if (d.etq && cx >= d.etq.x0 && cx <= d.etq.x0 + d.etq.w && cy >= d.etq.y0 && cy <= d.etq.y0 + d.etq.h) return d.av;
    for (const d of dibujados) if (x >= d.x0 && x <= d.x1 && y >= d.y0 - 12 && y <= d.y1 && (!elegido || d.prof > elegido.prof)) elegido = d;
    return elegido && elegido.av;
  }

  function montar(canvas, opciones = {}) {
    lienzo = canvas; ctx = canvas.getContext("2d"); alElegir = opciones.alElegir;
    bajo = document.createElement("canvas"); bajo.width = LW; bajo.height = LH;
    gBajo = bajo.getContext("2d");
    fondo = pintarFondo();
    prerenderMuebles();
    medir();
    window.addEventListener("resize", medirLuego);
    new ResizeObserver(medirLuego).observe(canvas.parentElement);
    canvas.addEventListener("mousemove", (e) => {
      sobre = avatarEn(e);
      canvas.style.cursor = sobre ? "pointer" : "default";
      canvas.title = sobre ? sobre.nombre : "";
    });
    canvas.addEventListener("click", (e) => { const av = avatarEn(e); if (av && alElegir) alElegir(av.id); });
    requestAnimationFrame(cuadro);
  }

  // Expuesto para pruebas desde la consola del navegador.
  window.OficinaIso = {
    montar, actualizar,
    _estado: () => [...avatares.values()].map((a) => ({ id: a.id, actividad: a.actividad, caminando: a.ruta.length > 0, x: a.tx, y: a.ty })),
    _bloqueado: (x, y) => bloqueado.has(k(x, y)),
  };
})();
