# Guía para poner online Envíos 24/48 h

Todo es gratis y no pide tarjeta. Se hace desde el navegador de la compu, sin instalar nada.
Usá siempre el mismo Gmail: el del dueño del negocio.

## 1. Crear el proyecto de Firebase

1. Entrá a https://console.firebase.google.com y tocá **Crear un proyecto**.
2. Nombre: `envios-24-48`. Cuando pregunte por Google Analytics, desactivalo. Tocá **Crear proyecto**.

## 2. Activar el ingreso con Google

1. En el menú de la izquierda: **Compilación > Authentication > Comenzar**.
2. En **Método de acceso**, elegí **Google**, activalo, elegí tu mail de asistencia y tocá **Guardar**.
3. En la pestaña **Configuración > Dominios autorizados**, tocá **Agregar dominio** y poné:
   `nicolas46563.github.io`

## 3. Crear la base de datos

1. En el menú: **Compilación > Firestore Database > Crear base de datos**.
2. Edición **Standard** si pregunta. Ubicación: `southamerica-east1 (São Paulo)`. Modo **producción**.
3. Cuando esté creada, abrí la pestaña **Reglas**.
4. Borrá todo y pegá el contenido del archivo `firestore.rules` de este repositorio.
5. En la línea que dice `TU_GMAIL@gmail.com`, poné tu Gmail en minúsculas. Tocá **Publicar**.

Tu mail queda solo en las reglas de Firebase, no en el código público.

## 4. Conectar la web con Firebase

1. Tocá el engranaje junto a **Descripción general del proyecto > Configuración del proyecto**.
2. Abajo, en **Tus apps**, tocá el ícono **</>** (web). Apodo: `envios-web`. No marques Hosting. Tocá **Registrar app**.
3. Te muestra un bloque `const firebaseConfig = { ... }`. Copiá esos seis valores.
4. En GitHub, abrí el archivo `config.js` del repositorio, tocá el lápiz (Edit) y reemplazá cada `PEGAR_ACA` por su valor. Tocá **Commit changes**.

Estos valores no son secretos: identifican el proyecto. Lo que protege los datos son las reglas del paso 3.

## 5. Publicar la web con GitHub Pages

1. En el repositorio: **Settings > Pages**.
2. En **Build and deployment**, Source: **Deploy from a branch**. Branch: `main`, carpeta `/ (root)`. **Save**.
3. A los uno o dos minutos la web queda en:
   https://nicolas46563.github.io/envios-24-48/

## 6. Primer ingreso

1. Abrí la web y tocá **Entrar con Google** con tu Gmail.
2. Va a decir "Falta tu acceso". Abrí **Soy el dueño y es la primera vez** y tocá **Crear mi acceso de administrador**.
3. En **Usuarios**, agregá a cada persona con su Gmail:
   - **Chofer**: escanea, retira, entrega, pasa paquetes.
   - **Vendedor**: ve solo sus envíos. El nombre del vendedor tiene que ser igual al que ponés en los paquetes.
   - **Administrador**: todo (por ejemplo quien colabora con la logística).

## 7. En el celular del chofer

1. Abrir la web en **Chrome** y entrar con Google.
2. Menú **⋮ > Agregar a la pantalla principal**. Queda un ícono como el de una app.
3. La primera vez que escanee, Chrome pide permiso para la **cámara** y la **ubicación**: tocar **Permitir**.

## Uso diario

- **Panel > Nuevo paquete**: se carga el destinatario y se imprime la etiqueta (10 × 15 cm).
- **Imprimir**: todas las etiquetas sin retirar del día de una vez.
- **Chofer > Empezar retiro**: se abre la cámara, escanea cada etiqueta seguida y al final **Retiré todos**.
- **Chofer > Escanear un paquete**: en el domicilio, abre el paquete y toca **Entregué**.
- Si el paquete pasa a otro chofer, el nuevo lo escanea y toca **Lo tomo yo**. También se puede **Dejar en depósito**.
- Cada botón guarda la hora y dónde estaba el chofer. En el panel, "dónde" lo abre en Google Maps.

## Si algo falla

- **"Falta autorizar este dominio"**: revisá el paso 2.3.
- **"No se pudieron cargar los paquetes" con un link largo**: abrí ese link, Firebase te ofrece crear un índice; tocá **Crear** y esperá unos minutos.
- **La cámara no abre**: en Chrome, tocá el candado junto a la dirección > **Permisos > Cámara > Permitir**.
- **La web no cambió después de editar algo**: cerrala y abrila de nuevo, o esperá un par de minutos.

## Límites del plan gratis de Firebase

Por día: 20.000 escrituras y 50.000 lecturas. Cada paquete usa unas pocas escrituras en todo su recorrido. Si algún día se pasa, ese día deja de guardar hasta medianoche (hora del Pacífico); no cobra nada.
