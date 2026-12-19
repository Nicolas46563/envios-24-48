// Prueba las reglas de Firestore contra el emulador oficial.
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { readFileSync } from 'node:fs';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, collectionGroup, query, serverTimestamp, writeBatch, arrayUnion } from 'firebase/firestore';

const env = await initializeTestEnvironment({ projectId: 'demo-envios', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8089 } });
let n = 0, f = 0;
const t = async (nombre, p) => { try { await p; n++; console.log('ok -', nombre); } catch (e) { f++; console.log('FALLA:', nombre, '-', e.message.split('\n')[0]); } };
const ctx = (email) => email ? env.authenticatedContext(email.split('@')[0], { email, email_verified: true }).firestore() : env.unauthenticatedContext().firestore();

await env.withSecurityRulesDisabled(async c => {
  const d = c.firestore();
  await setDoc(doc(d, 'usuarios/nico@gmail.com'), { nombre: 'Nico', rol: 'admin' });
  await setDoc(doc(d, 'usuarios/agus@gmail.com'), { nombre: 'Agustín', rol: 'chofer' });
  await setDoc(doc(d, 'usuarios/lucas@gmail.com'), { nombre: 'Lucas', rol: 'chofer' });
  await setDoc(doc(d, 'usuarios/mt@gmail.com'), { nombre: 'Mate y Tea', rol: 'vendedor', vendedor: 'Mate y Tea' });
  await setDoc(doc(d, 'usuarios/otra@gmail.com'), { nombre: 'Otra', rol: 'vendedor', vendedor: 'Otra' });
  await setDoc(doc(d, 'seguimiento/tokA'), { codigo: 'ENV-AAAAAA', vendedor: 'Mate y Tea', nombre: 'Ana', barrio: 'Flores', creado: 1, destino: null, hitos: { retirado: 5 }, chofer: 'Agustín', rec: 'rid1' });
  await setDoc(doc(d, 'seguimiento/tokFin'), { codigo: 'ENV-BBBBBB', vendedor: 'Mate y Tea', nombre: 'Bea', barrio: 'Flores', creado: 1, destino: null, hitos: { retirado: 5, entregado: 9 }, chofer: 'Agustín', rec: '' });
  await setDoc(doc(d, 'recorridos/rid1'), { email: 'agus@gmail.com', chofer: 'Agustín', orden: ['h1'], hechos: [], t: 1 });
  await setDoc(doc(d, 'paquetes/ENV-AAAAAA'), { id: 'ENV-AAAAAA', vendedor: 'Mate y Tea', retirado: null, entregado: null, seg: 'tokA' });
});
const anon = ctx(), agus = ctx('agus@gmail.com'), lucas = ctx('lucas@gmail.com'), mt = ctx('mt@gmail.com'), otra = ctx('otra@gmail.com'), nico = ctx('nico@gmail.com');
const msg = (de, txt = 'hola', extra = {}) => ({ de, txt, quien: 'Ana', t: serverTimestamp(), ...extra });

console.log('--- seguimiento público ---');
await t('cliente sin cuenta lee su seguimiento con el token', assertSucceeds(getDoc(doc(anon, 'seguimiento/tokA'))));
await t('nadie puede listar los seguimientos', assertFails(getDocs(collection(anon, 'seguimiento'))));
await t('un chofer tampoco los puede listar', assertFails(getDocs(collection(agus, 'seguimiento'))));
await t('cliente no puede cambiar su seguimiento', assertFails(updateDoc(doc(anon, 'seguimiento/tokA'), { hitos: { entregado: 1 } })));
await t('chofer actualiza hitos, nombre y posición', assertSucceeds(setDoc(doc(agus, 'seguimiento/tokA'), { hitos: { llegando: 7 }, vivo: { lat: -34.6, lng: -58.4, t: 7 } }, { merge: true })));
await t('chofer no puede cambiar el nombre del cliente ni el vendedor', assertFails(setDoc(doc(agus, 'seguimiento/tokA'), { nombre: 'Hacker', vendedor: 'X' }, { merge: true })));
await t('chofer no puede poner un nombre larguísimo', assertFails(setDoc(doc(agus, 'seguimiento/tokA'), { chofer: 'x'.repeat(60) }, { merge: true })));
await t('chofer no puede poner una posición que no sea número', assertFails(setDoc(doc(agus, 'seguimiento/tokA'), { vivo: { lat: '<img>', lng: 1, t: 1 } }, { merge: true })));
await t('vendedor crea seguimiento limpio de lo suyo', assertSucceeds(setDoc(doc(mt, 'seguimiento/tokNuevo'), { codigo: 'ENV-CCCCCC', vendedor: 'Mate y Tea', nombre: 'Caro', barrio: 'Flores', creado: 1, destino: null, hitos: {}, chofer: '', rec: '' })));
await t('vendedor no puede crear seguimiento con hitos falsos', assertFails(setDoc(doc(mt, 'seguimiento/tokFalso'), { codigo: 'ENV-C', vendedor: 'Mate y Tea', nombre: 'C', barrio: 'F', creado: 1, destino: null, hitos: { llegando: 1 }, chofer: '<script>', rec: 'rid1' })));
await t('vendedor no puede crear seguimiento a nombre de otro', assertFails(setDoc(doc(otra, 'seguimiento/tokX'), { codigo: 'E', vendedor: 'Mate y Tea', nombre: 'C', barrio: 'F', creado: 1, destino: null, hitos: {}, chofer: '', rec: '' })));
await t('vendedor no puede borrar un seguimiento ya retirado', assertFails(deleteDoc(doc(mt, 'seguimiento/tokA'))));
await t('vendedor sí puede borrar uno sin retirar', assertSucceeds(deleteDoc(doc(mt, 'seguimiento/tokNuevo'))));

console.log('--- mensajes ---');
await t('cliente escribe el mensaje c0', assertSucceeds(setDoc(doc(anon, 'seguimiento/tokA/mensajes/c0'), msg('cliente'))));
await t('cliente no puede pisar el c0', assertFails(setDoc(doc(anon, 'seguimiento/tokA/mensajes/c0'), msg('cliente', 'otro'))));
await t('cliente no puede escribir como chofer', assertFails(setDoc(doc(anon, 'seguimiento/tokA/mensajes/r0'), msg('chofer'))));
await t('cliente no puede pasar el tope de 30', assertFails(setDoc(doc(anon, 'seguimiento/tokA/mensajes/c30'), msg('cliente'))));
await t('cliente no puede usar otro número de mensaje', assertFails(setDoc(doc(anon, 'seguimiento/tokA/mensajes/x1'), msg('cliente'))));
await t('mensaje de más de 300 letras se rechaza', assertFails(setDoc(doc(anon, 'seguimiento/tokA/mensajes/c1'), msg('cliente', 'x'.repeat(301)))));
await t('mensaje con hora inventada se rechaza', assertFails(setDoc(doc(anon, 'seguimiento/tokA/mensajes/c2'), { ...msg('cliente'), t: 5 })));
await t('mensaje con campos de más se rechaza', assertFails(setDoc(doc(anon, 'seguimiento/tokA/mensajes/c3'), msg('cliente', 'hola', { admin: true }))));
await t('no se puede escribir en un seguimiento que no existe', assertFails(setDoc(doc(anon, 'seguimiento/noexiste/mensajes/c0'), msg('cliente'))));
await t('no se aceptan mensajes cuando el envío terminó', assertFails(setDoc(doc(anon, 'seguimiento/tokFin/mensajes/c0'), msg('cliente'))));
await t('chofer responde con r0', assertSucceeds(setDoc(doc(agus, 'seguimiento/tokA/mensajes/r0'), msg('chofer', 'llego en 10', { quien: 'Agustín' }))));
await t('cliente lee los mensajes de su envío', assertSucceeds(getDocs(collection(anon, 'seguimiento/tokA/mensajes'))));
await t('nadie puede leer todos los mensajes de todos los envíos', assertFails(getDocs(collectionGroup(anon, 'mensajes'))));
await t('cliente no puede borrar mensajes', assertFails(deleteDoc(doc(anon, 'seguimiento/tokA/mensajes/c0'))));

console.log('--- recorridos ---');
await t('cliente lee el recorrido por su id', assertSucceeds(getDoc(doc(anon, 'recorridos/rid1'))));
await t('nadie lista recorridos', assertFails(getDocs(collection(anon, 'recorridos'))));
await t('el dueño marca una parada hecha', assertSucceeds(setDoc(doc(agus, 'recorridos/rid1'), { hechos: arrayUnion('h1') }, { merge: true })));
await t('otro chofer no puede tocar el recorrido ajeno', assertFails(setDoc(doc(lucas, 'recorridos/rid1'), { orden: [] }, { merge: true })));
await t('un chofer no crea recorridos a nombre de otro', assertFails(setDoc(doc(lucas, 'recorridos/rid2'), { email: 'agus@gmail.com', orden: [] })));
await t('chofer crea su recorrido', assertSucceeds(setDoc(doc(lucas, 'recorridos/rid3'), { email: 'lucas@gmail.com', chofer: 'Lucas', orden: [], hechos: [], t: 1 })));
await t('cliente no puede escribir recorridos', assertFails(setDoc(doc(anon, 'recorridos/rid1'), { orden: [] }, { merge: true })));

console.log('--- carga del vendedor y pedidos ---');
const paqueteNuevo = (id, vend, extra = {}) => ({ id, codigo: id, vendedor: vend, retirado: null, entregado: null, seg: 't' + id, ...extra });
await t('vendedor carga en tanda paquete + seguimiento + pedido', assertSucceeds((() => { const b = writeBatch(mt); b.set(doc(mt, 'paquetes/ENV-DDDDDD'), paqueteNuevo('ENV-DDDDDD', 'Mate y Tea', { pedido: '1001' })); b.set(doc(mt, 'seguimiento/tENV-DDDDDD'), { codigo: 'ENV-DDDDDD', vendedor: 'Mate y Tea', nombre: 'D', barrio: 'F', creado: 1, destino: null, hitos: {}, chofer: '', rec: '' }); b.set(doc(mt, 'pedidos/Mate y Tea__1001'), { vendedor: 'Mate y Tea', pedido: '1001', paquete: 'ENV-DDDDDD', t: 1 }); return b.commit(); })()));
await t('el mismo pedido no se puede volver a anotar', assertFails(setDoc(doc(mt, 'pedidos/Mate y Tea__1001'), { vendedor: 'Mate y Tea', pedido: '1001', paquete: 'X', t: 2 })));
await t('vendedor consulta si un pedido suyo ya está', assertSucceeds(getDoc(doc(mt, 'pedidos/Mate y Tea__1001'))));
await t('vendedor consulta un pedido suyo que no existe', assertSucceeds(getDoc(doc(mt, 'pedidos/Mate y Tea__9999'))));
await t('otro vendedor no puede consultar pedidos ajenos', assertFails(getDoc(doc(otra, 'pedidos/Mate y Tea__1001'))));
await t('otro vendedor no puede anotar pedidos ajenos', assertFails(setDoc(doc(otra, 'pedidos/Mate y Tea__2000'), { vendedor: 'Mate y Tea', pedido: '2000', paquete: 'X', t: 1 })));
await t('vendedor no puede crear un paquete ya retirado', assertFails(setDoc(doc(mt, 'paquetes/ENV-EEEEEE'), paqueteNuevo('ENV-EEEEEE', 'Mate y Tea', { retirado: { t: 1 } }))));
await t('vendedor no puede pisar un paquete existente', assertFails(setDoc(doc(mt, 'paquetes/ENV-AAAAAA'), paqueteNuevo('ENV-AAAAAA', 'Mate y Tea'))));
await t('vendedor no carga a nombre de otro', assertFails(setDoc(doc(otra, 'paquetes/ENV-FFFFFF'), paqueteNuevo('ENV-FFFFFF', 'Mate y Tea'))));
await t('chofer no puede cambiar la dirección', assertFails(updateDoc(doc(agus, 'paquetes/ENV-AAAAAA'), { direccion: 'otra' })));
await t('chofer marca retirado', assertSucceeds(updateDoc(doc(agus, 'paquetes/ENV-AAAAAA'), { retirado: { t: 1, chofer: 'Agustín', email: 'agus@gmail.com' } })));
await t('admin asigna en tanda', assertSucceeds((() => { const b = writeBatch(nico); b.update(doc(nico, 'paquetes/ENV-DDDDDD'), { asignado: { email: 'agus@gmail.com', nombre: 'Agustín' } }); return b.commit(); })()));
await t('vendedor no puede ver paquetes ajenos', assertFails(getDoc(doc(otra, 'paquetes/ENV-AAAAAA'))));

console.log(`\n${n} ok, ${f} fallas`);
await env.cleanup();
process.exit(f ? 1 : 0);
