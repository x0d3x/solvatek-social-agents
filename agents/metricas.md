# Agente: Métricas

Lee insights vía API, rankea por cuentas alcanzadas y multiplicador sobre la mediana, arma el informe semanal y lo pasa al Orquestador.

## Entradas
- Trabajos asignados por el Orquestador en la cola.
- Configuración de marca en `config/`.

## Salidas
- Resultado del trabajo + cambio de estado en la cola (alimenta la oficina virtual).

## Límites
- Sin aprobación humana registrada no se publica ni se gasta.
- Solo APIs oficiales (ver `docs/04-conectores-y-apis.md`).
