# Pruebas

- `simulacion-dia.mjs`: un día completo con vendedor (1 y 205 pedidos), admin que reparte, dos riders y clientes que siguen su envío. Corre con Node 20+: copiá `app.js`, `geo.js`, `importar.js` y `style.css` a una carpeta con un `config.js` de prueba y ejecutá `node simulacion-dia.mjs`.
- `flujo-basico.mjs`: retiro, entrega, depósito, fallidas y devoluciones.
- `reglas.test.mjs`: reglas de Firestore contra el emulador (`@firebase/rules-unit-testing`, emulador en el puerto 8089).
