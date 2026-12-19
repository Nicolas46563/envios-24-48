// 1) Configuración de Firebase.
//    En la consola de Firebase: Configuración del proyecto > Tus apps > envios-web > Configuración del SDK (opción "Config").
//    Copiá el bloque que empieza con "const firebaseConfig = {" y reemplazá con él las líneas marcadas abajo.
// ↓↓↓ reemplazar desde acá
// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyAj9yfBzL5SIjWaO9LSuq0F1yS0SuXyfzo",
  authDomain: "envios-24-48.firebaseapp.com",
  projectId: "envios-24-48",
  storageBucket: "envios-24-48.firebasestorage.app",
  messagingSenderId: "820786160593",
  appId: "1:820786160593:web:6ac629810022b7a9e2b6f0"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
// ↑↑↑ hasta acá
export { firebaseConfig };

// 2) Datos del negocio que se ven en la web y en los mensajes de WhatsApp.
export const NEGOCIO = "Envíos 24/48 h";
export const CONTACTO_ACCESO = "Agus";   // a quién le piden acceso los choferes
export const DIAS_VISIBLES = 14;          // cuántos días de paquetes se cargan en la web
