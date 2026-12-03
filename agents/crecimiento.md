# Agente: Crecimiento

Semiautomático: detecta cuentas objetivo del rubro/zona, arma tandas cortas e interacciones sugeridas. La API oficial no permite seguir; la persona confirma cada tanda.

## Entradas
- Trabajos asignados por el Orquestador en la cola.
- Configuración de marca en `config/`.

## Salidas
- Resultado del trabajo + cambio de estado en la cola (alimenta la oficina virtual).

## Límites
- Sin aprobación humana registrada no se publica ni se gasta.
- Solo APIs oficiales (ver `docs/04-conectores-y-apis.md`).
