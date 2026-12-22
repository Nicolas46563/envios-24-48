# Casos de uso: riders, despacho, entregas y seguimiento

Lista de situaciones comunes de un servicio de envíos en el día y cómo las resuelve la web.
Estado: ✅ ya funciona · 🟡 funciona en parte · ⬜ falta.

## 1. Despacho y retiro en el vendedor

| # | Caso | Estado | Cómo se resuelve |
|---|------|--------|------------------|
| 1 | Retirar muchos paquetes de un vendedor | ✅ | Mi ruta > Empezar retiro, escanear seguido y Retiré todos. |
| 2 | QR roto o que no se lee | ✅ | Escribir el código dentro del escáner. |
| 3 | Reimprimir una etiqueta perdida | ✅ | Panel > Etiqueta. |
| 4 | El vendedor no tiene el paquete listo | ⬜ | Botón "No estaba listo" con motivo; queda para el próximo retiro y el vendedor lo ve. |
| 5 | El vendedor cancela antes del retiro | ⬜ | Estado **Cancelado** (no se borra, queda en el historial y no se cobra). |
| 6 | Un envío con varios bultos | ⬜ | Una etiqueta por bulto (1/3, 2/3, 3/3) y aviso si se retiraron o entregaron menos bultos que los cargados. |
| 7 | Escanear un paquete de otro vendedor por error | 🟡 | Se puede quitar de la lista antes de "Retiré todos"; falta mostrar el vendedor en la lista. |
| 7b | Que no quede ningún paquete en el local | ✅ | Con paquetes asignados, el retiro muestra "Escaneados 62 de 95" y cuáles faltan, y avisa antes de confirmar. |

## 2. Asignación y ruta

| # | Caso | Estado | Cómo se resuelve |
|---|------|--------|------------------|
| 8 | Repartir los paquetes del día entre choferes | ✅ | Panel > Repartir entre choferes: propone grupos parejos por zona del mapa y cada chofer ve los suyos en Mi ruta. |
| 9 | Ordenar la ruta | ✅ | Mi ruta > Ordenar recorrido: el camino más corto desde donde está el chofer, paradas con número fijo, la próxima arriba y "Navegar las próximas 4" en Google Maps (el celular acepta 3 paradas intermedias). |
| 9b | Paquete que falló hoy o cliente que pidió mañana | ✅ | Sale del recorrido del día y queda en "Para otro día", con botón "Reintentar hoy". |
| 9c | Reordenar a mitad del día (llegó un paquete nuevo) | ✅ | Avisa que hay paquetes fuera del orden y "Reordenar desde acá" arma de nuevo lo pendiente. |
| 9d | Dirección que no se pudo ubicar en el mapa | ✅ | Se entrega igual: va al final del recorrido y Google Maps la busca por la dirección escrita. El admin la corrige y se vuelve a ubicar. |
| 10 | Pasar un paquete a otro chofer | ✅ | El nuevo escanea y toca "Lo tomo yo". |
| 11 | Dejarlo en el depósito | ✅ | "Dejar en depósito"; el panel muestra "Lo tiene: Depósito". |
| 12 | CABA 24 h y GBA 48 h | 🟡 | Ya está la zona; falta la **fecha prometida** y marcar en rojo los atrasados. |

## 3. Entrega

| # | Caso | Estado | Cómo se resuelve |
|---|------|--------|------------------|
| 13 | Entrega normal | ✅ | Entregué, con hora y lugar. |
| 14 | El cliente no está | ✅ | Botón "No pude entregar" con motivo (ausente, dirección mal, no atiende, rechazado, otro) y nota. Suma un **intento**; vuelve a la ruta del día siguiente. |
| 15 | Segundo intento fallido | ✅ | Al segundo intento (configurable) pasa a **Para devolver**. |
| 16 | Dirección incorrecta | ✅ | Motivo "dirección mal"; el panel lo muestra para que el administrador o el vendedor la corrijan. |
| 17 | El cliente rechaza el paquete | ✅ | Motivo "rechazado" → va directo a **Para devolver**. |
| 18 | Lo recibe otra persona (portero, familiar) | ⬜ | Al tocar Entregué, campo opcional "¿Quién recibió?" (nombre y relación, sin DNI). |
| 19 | Prueba de entrega con foto | ⬜ | Foto chica (unos 60 KB) guardada en la base. Firebase Storage pide el plan pago, por eso se guarda comprimida en el mismo registro. |
| 20 | Entregó lejos de la dirección | ⬜ | Avisar en el panel si el lugar de "Entregué" queda a más de X cuadras de la dirección. |
| 21 | Tocó Entregué por error | ✅ | Deshacer durante 15 segundos; después, el administrador lo corrige. |
| 22 | Cobro contra entrega | ⬜ | Solo si lo usan: monto a cobrar en la etiqueta y "Cobré" al entregar. |

## 4. Devoluciones e incidentes

| # | Caso | Estado | Cómo se resuelve |
|---|------|--------|------------------|
| 23 | Devolver al vendedor | ✅ | Estados **Para devolver → Devuelto**, con escaneo al entregarlo al vendedor. |
| 24 | Paquete dañado o perdido | ⬜ | Botón "Reportar problema" con tipo, nota y foto; queda marcado en el panel hasta que se cierre. |

## 5. Seguimiento

| # | Caso | Estado | Cómo se resuelve |
|---|------|--------|------------------|
| 25 | El cliente pregunta por su envío | ✅ | Link de seguimiento en el WhatsApp del chofer y en la planilla para el vendedor: estado, cuántas entregas faltan, horario estimado y mapa cuando es de las próximas 3. Sin cuenta. |
| 25b | El cliente quiere avisar algo al chofer | ✅ | Mensajes en la página de seguimiento (botones rápidos: "Lo recibo hoy", "Mejor mañana", "Llamame al llegar"…); el chofer los ve en Mi ruta y puede responder. "Hoy" y "Mañana" se anotan solos. |
| 25c | Privacidad del cliente y del chofer | ✅ | El link es secreto y no se puede listar. La ubicación del chofer solo llega a sus próximas 3 paradas, y al entregar la página deja de mostrar el mapa y la casa. Tope de 30 mensajes por envío. |
| 26 | Aviso "estoy llegando" | ✅ | Botón de WhatsApp desde el paquete. |
| 27 | El vendedor ve sus envíos | ✅ | Vista de vendedor por Gmail, con su link de seguimiento para cada uno. |

## 5b. Carga de pedidos del vendedor

| # | Caso | Estado | Cómo se resuelve |
|---|------|--------|------------------|
| 36 | Cargar un pedido suelto | ✅ | Cargar > Un pedido: crea, ubica en el mapa y abre la etiqueta. |
| 37 | Cargar de 1 a 500 pedidos de la tienda | ✅ | Cargar > subir el CSV de Tiendanube, Shopify o WooCommerce, o pegar filas de Excel o Google Sheets. Reconoce las columnas, junta las filas de un mismo pedido, muestra errores y avisos antes de crear, y ubica todo con una sola consulta al servicio oficial de direcciones. |
| 38 | Subir dos veces la misma planilla | ✅ | Cada pedido queda anotado para siempre: no se duplica aunque pase tiempo. Sin número de pedido, avisa si hay uno igual (mismo nombre y dirección). |
| 39 | Teléfonos con 15, 011 o +54 9 | ✅ | Se normalizan para WhatsApp; avisa si Excel los convirtió en 5,49E+12. |
| 40 | Imprimir muchas etiquetas | ✅ | Imprimir la carga entera, en impresora de etiquetas 10×15 o en A4 de a 4 por hoja. |
| 41 | Avisar a los clientes | ✅ | "Bajar links de seguimiento": planilla con el link de cada pedido para mandarlo por mail o WhatsApp. |
| 42 | Integración automática con la tienda | ⬜ | Necesita un servidor que reciba los pedidos (Cloud Functions de Firebase pide el plan Blaze, gratis hasta un límite pero con tarjeta). Mientras tanto, la planilla. |
| 43 | Filtrar pedidos cancelados, sin pagar o con otro envío | ⬜ | Cuando la planilla trae esas columnas, elegir cuáles cargar. |

## 6. Tablero (dashboard) para el administrador

| # | Caso | Estado | Cómo se resuelve |
|---|------|--------|------------------|
| 28 | Cómo viene el día | 🟡 | Hoy: sin retirar, en camino, entregados. Falta: fallidos, para devolver, atrasados. |
| 29 | Rendimiento por chofer | ⬜ | Por chofer: retirados, entregados, fallidos, % entregado al primer intento y tiempo promedio de retiro a entrega. |
| 30 | Dónde está cada chofer | ⬜ | Mapa con el último lugar que guardó cada chofer (no es en vivo: es el último botón que tocó). |
| 31 | Liquidación | ⬜ | Por rango de fechas: envíos por vendedor (para cobrar) y por chofer (para pagar), con descarga en CSV para Excel. |
| 32 | Buscar envíos viejos | 🟡 | Hoy se ven 14 días; falta buscar por código o fecha más atrás. |

## 7. Operación

| # | Caso | Estado | Cómo se resuelve |
|---|------|--------|------------------|
| 33 | Chofer deja de trabajar | ✅ | Usuarios > Quitar. |
| 34 | Sin señal en la calle | 🟡 | La web guarda los botones en el celular y los sube cuando vuelve la señal (falta probarlo en la calle). |
| 35 | Ubicación o cámara sin permiso | ✅ | La web avisa cómo darlo en Chrome. |

## Cambios en la base de datos para cubrir lo que falta

En cada **paquete** (colección `paquetes`):

- `estado`: sin_retirar, en_camino, entregado, fallido, para_devolver, devuelto, cancelado. Hoy el estado se deduce de los campos; con esto se filtra más rápido.
- `asignado`: { chofer, email } para repartir el día.
- `fechaPrometida`: día en que tiene que estar entregado (según la zona).
- `intentos`: lista de { t, chofer, motivo, nota, pos } por cada "No pude entregar".
- `recibio`: { nombre, relacion } al entregar.
- `foto`: imagen comprimida de la entrega (opcional).
- `bultos` con etiqueta por bulto y `bultosEscaneados` al retirar y entregar.
- `cobro`: { monto, cobrado } solo si hay cobro contra entrega.
- `incidente`: { tipo, nota, t, cerrado }.
- `devolucion`: { t, chofer, pos }.

Colección nueva `seguimiento/{código secreto}`: copia mínima para el link público del cliente (estado, horas, barrio), sin nombre, dirección ni teléfono.

Las reglas de Firestore se amplían para que el chofer pueda escribir `intentos`, `recibio`, `foto`, `devolucion` e `incidente`, y nada más.

## Qué sigue

1. Tablero del día con atrasados y liquidación en CSV (28, 29 y 31).
2. Quién recibió y foto de entrega (18 y 19).
3. Filtro de pedidos cancelados o con otro envío al cargar (43).
4. Integración automática con la tienda (42), si el volumen lo justifica.

## Orden sugerido (original)

1. Entregas fallidas, intentos y devoluciones (casos 14 a 17 y 23): son los que más pasan en la calle.
2. Tablero del día con atrasados y fallidos, y liquidación en CSV (28, 29 y 31).
3. Asignación por chofer y ruta en Google Maps (8 y 9).
4. Link público de seguimiento (25).
5. Quién recibió y foto de entrega (18 y 19).

## Datos nuevos (diciembre)

- En cada **paquete**: `seg` (token del link de seguimiento), `lat`, `lng` y `geo` (de dónde salió la ubicación: servicio oficial, mapa libre o aproximada), `pedido`, `notas`, `carga` (tanda de importación) y `asignado`.
- `seguimiento/{token}`: lo que ve el cliente (primer nombre, barrio, vendedor, hitos, nombre del chofer y, solo para las próximas 3 paradas, la ubicación del chofer). Subcolección `mensajes` con números fijos (c0–c29 del cliente, r0–r99 del chofer).
- `recorridos/{id}`: orden del día de cada chofer, guardado como resúmenes de los tokens para que un cliente no vea los de otros.
- `pedidos/{vendedor__pedido}`: un documento por pedido cargado, para no duplicar.
- Las reglas están probadas con el emulador oficial de Firestore (47 casos: quién puede leer, escribir y qué no).
