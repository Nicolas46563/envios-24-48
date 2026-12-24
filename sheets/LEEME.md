# Copia de los envíos a Google Sheets

La web guarda todo en Firebase al instante. Esta planilla es una copia de control que se refresca cada 15 minutos, de 8 a 22 h, con los envíos de los últimos 7 días. Es gratis.

## Instalarla (una sola vez, 5 minutos)

1. Con el Gmail que es dueño del proyecto de Firebase, creá una planilla nueva en Google Sheets.
2. Menú **Extensiones > Apps Script**.
3. Borrá lo que haya en `Código.gs` y pegá el contenido de `copia-a-sheets.gs`.
4. Engranaje **Configuración del proyecto** > marcá **Mostrar el archivo de manifiesto "appsscript.json"**. Abrilo y reemplazalo por el de esta carpeta.
5. Arriba elegí la función **instalar** y tocá **Ejecutar**. Google te pide permisos: aceptalos con tu cuenta.
6. Volvé a la planilla: aparece la hoja **Envíos** con los datos.

## Por qué así

- Si la planilla fuera la base, cada escaneo tardaría 1 a 3 segundos y no habría tiempo real.
- Leer Firebase cuesta lecturas del plan gratis (50.000 por día). Con 100 envíos por semana, la copia usa unas 5.600 por día.
- Apps Script gratis permite 90 minutos de activadores por día; cada copia tarda unos segundos.

## Si algo falla

- **"Firebase respondió 403"**: la cuenta que instaló la copia no es dueña del proyecto de Firebase.
- Para frenarla: en Apps Script, **Activadores** (reloj) > borrar el activador.
