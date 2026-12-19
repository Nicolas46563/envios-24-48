// Conecta la web con Firebase (cuentas de Google y base de datos) y arranca la app.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot, query, where, orderBy, arrayUnion, arrayRemove, writeBatch, serverTimestamp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { firebaseConfig } from './config.js';
import { iniciar } from './app.js?v=5';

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
    borrarUsuario: email => deleteDoc(doc(db, 'usuarios', email)),
    // Carga masiva: cada envío escribe su paquete, su página de seguimiento y su número de pedido, de a 150 por tanda (450 escrituras, el tope es 500).
    crearEnvios: async (lista, avance) => {
      for (let i = 0; i < lista.length; i += 150) {
        const b = writeBatch(db);
        lista.slice(i, i + 150).forEach(({ paquete, seguimiento, guarda }) => {
          b.set(doc(db, 'paquetes', paquete.id), paquete);
          if (seguimiento) b.set(doc(db, 'seguimiento', paquete.seg), seguimiento);
          if (guarda) b.set(doc(db, 'pedidos', guarda), { vendedor: paquete.vendedor, pedido: paquete.pedido, paquete: paquete.id, t: paquete.creado });
        });
        await b.commit();
        if (avance) avance(Math.min(i + 150, lista.length), lista.length);
      }
    },
    asignar: async (cambios) => {
      for (let i = 0; i < cambios.length; i += 400) {
        const b = writeBatch(db);
        cambios.slice(i, i + 400).forEach(([id, d]) => b.update(doc(db, 'paquetes', id), d));
        await b.commit();
      }
    },
    crearSeg: (tok, d) => setDoc(doc(db, 'seguimiento', tok), d),
    actualizarSeg: (tok, d) => setDoc(doc(db, 'seguimiento', tok), d, { merge: true }),
    escucharSeg: (tok, cb, err) => onSnapshot(doc(db, 'seguimiento', tok), s => cb(s.exists() ? s.data() : null), err),
    escucharMensajes: (tok, cb, err) => onSnapshot(query(collection(db, 'seguimiento', tok, 'mensajes'), orderBy('t')), s => cb(s.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }))), err),
    enviarMensaje: (tok, id, de, txt, quien) => setDoc(doc(db, 'seguimiento', tok, 'mensajes', id), { de, txt, quien: String(quien || '').slice(0, 30), t: serverTimestamp() }),
    guardarRecorrido: (rid, d) => setDoc(doc(db, 'recorridos', rid), d, { merge: true }),
    marcarHecho: (rid, h) => setDoc(doc(db, 'recorridos', rid), { hechos: arrayUnion(h) }, { merge: true }),
    desmarcarHecho: (rid, h) => setDoc(doc(db, 'recorridos', rid), { hechos: arrayRemove(h) }, { merge: true }),
    // Pedidos ya cargados por vendedor: un documento por pedido evita duplicados aunque pasen meses.
    pedidosCargados: async ids => { const out = new Set(); for (let i = 0; i < ids.length; i += 25) { const r = await Promise.all(ids.slice(i, i + 25).map(id => getDoc(doc(db, 'pedidos', id)).then(s => s.exists() ? id : null).catch(() => null))); r.forEach(x => x && out.add(x)); } return out; },
    escucharRecorrido: (rid, cb, err) => onSnapshot(doc(db, 'recorridos', rid), s => cb(s.exists() ? s.data() : null), err)
  };
  iniciar(api);
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
