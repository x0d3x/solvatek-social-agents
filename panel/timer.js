// Texto del contador de la próxima publicación (encabezado del panel).
// Script clásico: en el navegador queda en window; en los tests, en globalThis.
// Con el sistema o el Publicador en pausa igual se muestra cuánto falta para el
// próximo turno, aclarando que no sale mientras siga la pausa.
globalThis.textoProximaPublicacion = function textoProximaPublicacion(p, ahoraMs = Date.now()) {
  if (!p) return { texto: "", pausa: false, ayuda: "" };
  const pausa = Boolean(p.pausa);
  const espera = p.esperando ? " · Esperando: " + p.esperando : "";
  const freno = pausa ? " · no sale mientras " + p.pausa : "";
  const ayuda = p.esperando ? "Esperando: " + p.esperando : "";
  const etiqueta = pausa ? "· Próximo turno" : "· Próxima publicación";
  if (!p.cuando) return { texto: etiqueta + ": sin turno en los próximos días" + freno + espera, pausa, ayuda };
  const falta = Date.parse(p.cuando) - ahoraMs;
  const hora = new Date(p.cuando).toLocaleString("es-CL", { timeZone: p.zona || "America/Santiago", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  if (falta <= 0) return { texto: etiqueta + ": ahora (" + hora + ")" + freno + espera, pausa, ayuda };
  const s = Math.floor(falta / 1000), d = Math.floor(s / 86400), hh = Math.floor((s % 86400) / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
  const dos = (n) => String(n).padStart(2, "0");
  return { texto: etiqueta + " en " + (d ? d + " d " : "") + dos(hh) + ":" + dos(mm) + ":" + dos(ss) + " (" + hora + ")" + freno + espera, pausa, ayuda };
};
