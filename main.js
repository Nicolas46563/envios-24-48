// Conecta la web con Firebase (cuentas de Google y base de datos) y arranca la app.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot, query, where, arrayUnion } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { firebaseConfig } from './config.js';
import { iniciar } from './app.js?v=4';

const app = document.getElementById('app');
if (String(firebaseConfig.apiKey).includes('PEGAR')) {
  app.innerHTML = '<div class="card phone"><h2>Falta configurar Firebase</h2><p>Pegá la configuración de tu app web de Firebase en el archivo config.js. Los pasos están en GUIA.md.</p></div>';
} else {
  const fb = initializeApp(firebaseConfig);
  const auth = getAuth(fb);
  let db;
  try { db = initializeFirestore(fb, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }); }
  catch { db = initializeFirestore(fb, {}); }
  const datos = s => ({ id: s.id, ...s.data() });
  const api = {
    onUser: cb => onAuthStateChanged(auth, u => cb(u ? { email: (u.email || '').toLowerCase(), nombre: u.displayName || '' } : null)),
    login: () => signInWithPopup(auth, new GoogleAuthProvider()),
    logout: () => signOut(auth),
    getPerfil: async email => { const s = await getDoc(doc(db, 'usuarios', email)); return s.exists() ? datos(s) : null; },
    crearDueno: (email, nombre) => setDoc(doc(db, 'usuarios', email), { nombre: nombre || email, rol: 'admin' }),
    escucharPaquetes: ({ dias, vendedor }, cb, err) => {
      const filtros = [where('dia', 'in', dias)];
      if (vendedor) filtros.push(where('vendedor', '==', vendedor));
      return onSnapshot(query(collection(db, 'paquetes'), ...filtros), s => cb(s.docs.map(datos)), err);
    },
    getPaquete: async id => { const s = await getDoc(doc(db, 'paquetes', id)); return s.exists() ? datos(s) : null; },
    crearPaquete: p => setDoc(doc(db, 'paquetes', p.id), p),
    actualizar: (id, d) => updateDoc(doc(db, 'paquetes', id), d),
    agregarPase: (id, pase) => updateDoc(doc(db, 'paquetes', id), { pases: arrayUnion(pase) }),
    agregarIntento: (id, intento, extra) => updateDoc(doc(db, 'paquetes', id), { intentos: arrayUnion(intento), ...(extra || {}) }),
    borrarPaquete: id => deleteDoc(doc(db, 'paquetes', id)),
    escucharUsuarios: (cb, err) => onSnapshot(collection(db, 'usuarios'), s => cb(s.docs.map(datos)), err),
    guardarUsuario: (email, d) => setDoc(doc(db, 'usuarios', email), d),
    borrarUsuario: email => deleteDoc(doc(db, 'usuarios', email))
  };
  iniciar(api);
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
