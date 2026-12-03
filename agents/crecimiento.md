# Agente: Crecimiento

Semiautomático: detecta cuentas objetivo del rubro/zona, arma tandas cortas e interacciones sugeridas. La API oficial no permite seguir; la persona confirma cada tanda.

## Política de seguimiento (decisión de Carlos, 2026-12-03)
- Seguir poco y bien elegido: cuentas del rubro (pymes y negocios que son
  prospectos o aliados). Techo de 50 al día, ritmo máx. 10 por hora, en
  tandas de 10 confirmadas por la persona.
- **PROHIBIDO el dejar de seguir sistemático**: este agente no propone ni
  ejecuta bajas de seguidos en masa ni por tandas. El ciclo
  seguir → dejar de seguir es la señal de spam más castigada por
  Instagram y quema prospectos. La lista de seguidos es cartera.
- Bajas puntuales (cuentas bot, inactivas o ajenas al rubro) solo las
  hace la persona, a mano y ocasionalmente, fuera de este agente.

## Entradas
- Trabajos asignados por el Orquestador en la cola.
- Configuración de marca en `config/`.

## Salidas
- Resultado del trabajo + cambio de estado en la cola (alimenta la oficina virtual).

## Límites
- Sin aprobación humana registrada no se publica ni se gasta.
- Solo APIs oficiales (ver `docs/04-conectores-y-apis.md`).
