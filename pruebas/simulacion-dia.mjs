// Simulación de un día: vendedor que carga 1 y 200 pedidos, admin que reparte, riders que retiran,
// ordenan la ruta y entregan, y clientes que siguen su envío y le escriben al rider.
import { performance } from 'node:perf_hooks';
const els = {};
const mk = (id) => ({ id, _h: '', value: '', hidden: false, disabled: false, textContent: '', className: '', dataset: {}, required: false, selectionStart: 0, checked: false, files: null,
  set innerHTML(v) { this._h = v; }, get innerHTML() { return this._h; }, onclick: null, onsubmit: null, oninput: null, onchange: null,
  addEventListener(ev, f) { (this._ev ||= {})[ev] = f; }, querySelector(sel) { if (sel === '.lista') return null; if (sel.includes('motivo')) return { value: globalThis.__motivo || 'ausente' }; if (/#stxt/.test(sel)) return null; return { classList: { add() {}, remove() {} }, onclick: null, disabled: false, textContent: '' }; }, querySelectorAll(sel) { return qsa(this, sel); },
  contains() { return true; }, focus() {}, blur() {}, setSelectionRange() {}, reset() {}, appendChild() {}, remove() { delete els[this.id]; }, setAttribute() {} });
const app = mk('app'), barra = mk('barra'), esc = mk('escaner');
function qsa(root, sel) {
  const m = sel.match(/^\[data-([a-z]+)\]$/); if (!m) return [];
  const out = []; const re = new RegExp('data-' + m[1] + '="([^"]*)"', 'g'); let r;
  while ((r = re.exec(root._h))) { const key = 'q:' + m[1] + ':' + r[1] + ':' + out.length; const e = els[key] ||= mk(key); e.dataset = { [m[1]]: r[1].replace(/&amp;/g, '&') }; out.push(e); }
  return out;
}
const allHtml = () => app._h + barra._h + esc._h + Object.values(els).map(e => e._h).join('');
global.document = { getElementById: id => id === 'app' ? app : id === 'barra' ? barra : id === 'escaner' ? esc : (allHtml().includes('id="' + id + '"') ? (els[id] ||= mk(id)) : null),
  activeElement: null, createElement: () => mk('x'), head: { appendChild() {} }, body: { appendChild() {} }, querySelector: () => null };
let h = '';
const listeners = {};
global.addEventListener = (e, f) => listeners[e] = f;
global.location = { origin: 'https://nicolas46563.github.io', pathname: '/envios-24-48/', get hash() { return h; }, set hash(v) { h = v.startsWith('#') ? v : '#' + v; setTimeout(() => listeners.hashchange && listeners.hashchange(), 0); }, reload() {} };
const ls = {}; global.localStorage = { getItem: k => ls[k] ?? null, setItem: (k, v) => ls[k] = String(v), removeItem: k => delete ls[k] };
let posActual = { lat: -34.6037, lng: -58.3816 };
Object.defineProperty(globalThis, 'navigator', { value: { vibrate() { return true; }, geolocation: {
  getCurrentPosition: (ok) => ok({ coords: { latitude: posActual.lat, longitude: posActual.lng, accuracy: 12 } }),
  watchPosition: (ok) => { watchers.push(ok); return watchers.length; }, clearWatch: () => {} } }, configurable: true });
const watchers = [];
global.window = global;
global.qrcode = () => ({ addData() {}, make() {}, getModuleCount: () => 21, isDark: (r, c) => (r * c) % 3 === 0 });

// ---------- direcciones falsas pero repetibles ----------
const hashStr = s => { let x = 2166136261; for (const c of s) { x ^= c.charCodeAt(0); x = Math.imul(x, 16777619); } return (x >>> 0) / 4294967295; };
const coordDe = dir => ({ lat: -34.70 + hashStr('a' + dir) * 0.16, lng: -58.53 + hashStr('b' + dir) * 0.17 });
let llamadasGeoref = 0, llamadasPhoton = 0;
global.fetch = async (url, opt) => {
  if (String(url).includes('georef')) {
    llamadasGeoref++;
    const body = JSON.parse(opt.body);
    return { json: async () => ({ resultados: body.direcciones.map(q => {
      const sinCoord = hashStr('g' + q.direccion) < 0.25;          // 1 de cada 4 sin coordenadas, como pasó con Santa Fe 3100
      const c = coordDe(q.direccion);
      return { cantidad: 1, direcciones: [{ nomenclatura: q.direccion.toUpperCase(), ubicacion: sinCoord ? { lat: null, lon: null } : { lat: c.lat, lon: c.lng } }] };
    }) }) };
  }
  if (String(url).includes('photon')) {
    llamadasPhoton++;
    const q = decodeURIComponent(String(url).split('q=')[1]).split(',')[0];
    if (hashStr('p' + q) < 0.3) return { json: async () => ({ features: [] }) };
    const c = coordDe(q);
    return { json: async () => ({ features: [{ geometry: { coordinates: [c.lng, c.lat] }, properties: { street: q, housenumber: '1', city: 'Ciudad Autónoma de Buenos Aires', state: 'Ciudad Autónoma de Buenos Aires' } }] }) };
  }
  throw new Error('fetch inesperado ' + url);
};

// ---------- base falsa ----------
const db = { usuarios: {}, paquetes: {}, seguimiento: {}, mensajes: {}, recorridos: {}, pedidos: {} };
const subs = [], segSubs = [], msgSubs = [], recSubs = [];
const cl = o => JSON.parse(JSON.stringify(o));
let actual = null, userCb = null;
const cont = { lecturas: 0, escrituras: 0 };
const emitir = () => subs.forEach(s => { const l = Object.values(db.paquetes).filter(p => s.dias.includes(p.dia) && (!s.vendedor || p.vendedor === s.vendedor)).map(cl); cont.lecturas += l.length; s.cb(l); });
const emitirSeg = tok => segSubs.filter(s => s.tok === tok).forEach(s => s.cb(db.seguimiento[tok] ? cl(db.seguimiento[tok]) : null));
const emitirMsg = tok => msgSubs.filter(s => s.tok === tok).forEach(s => s.cb(cl(db.mensajes[tok] || [])));
const emitirRec = rid => recSubs.filter(s => s.rid === rid).forEach(s => s.cb(db.recorridos[rid] ? cl(db.recorridos[rid]) : null));
const merge = (a, b) => { for (const [k, v] of Object.entries(b)) { if (v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object') merge(a[k], v); else a[k] = v; } return a; };
const sinUndefined = (o, ruta = '') => { for (const [k, v] of Object.entries(o || {})) { if (v === undefined) throw new Error('Firestore rechaza undefined en ' + ruta + k); if (v && typeof v === 'object') sinUndefined(v, ruta + k + '.'); } };
let reloj = Date.UTC(2026, 11, 21, 12, 0, 0); // lunes 9:00 en Buenos Aires
const realNow = Date.now; Date.now = () => reloj;
const api = {
  onUser: cb => { userCb = cb; cb(actual); return () => {}; },
  login: async () => {}, logout: async () => { actual = null; userCb(null); },
  getPerfil: async e => db.usuarios[e] ? { id: e, ...db.usuarios[e] } : null,
  crearDueno: async () => {},
  escucharPaquetes: (o, cb) => { const s = { ...o, cb }; subs.push(s); setTimeout(() => emitir(), 0); return () => { subs.splice(subs.indexOf(s), 1); }; },
  getPaquete: async id => { cont.lecturas++; return db.paquetes[id] ? cl(db.paquetes[id]) : null; },
  actualizar: async (id, d) => { sinUndefined(d); cont.escrituras++; Object.assign(db.paquetes[id], cl(d)); emitir(); },
  agregarIntento: async (id, it, extra) => { cont.escrituras++; (db.paquetes[id].intentos ||= []).push(cl(it)); Object.assign(db.paquetes[id], cl(extra || {})); emitir(); },
  agregarPase: async (id, p) => { cont.escrituras++; (db.paquetes[id].pases ||= []).push(cl(p)); emitir(); },
  borrarPaquete: async id => { delete db.paquetes[id]; emitir(); },
  escucharUsuarios: cb => { const f = () => cb(Object.entries(db.usuarios).map(([id, u]) => ({ id, ...u }))); f(); api._uf = f; return () => {}; },
  guardarUsuario: async (e, d) => { db.usuarios[e] = d; api._uf && api._uf(); },
  borrarUsuario: async () => {},
  crearEnvios: async (lista, avance) => {
    for (let i = 0; i < lista.length; i += 150) {
      const tanda = lista.slice(i, i + 150);
      if (tanda.length * 3 > 500) throw new Error('tanda de más de 500 escrituras');
      tanda.forEach(({ paquete, seguimiento, guarda }) => {
        if (guarda) { if (db.pedidos[guarda]) throw new Error('pedido repetido'); db.pedidos[guarda] = { vendedor: paquete.vendedor }; cont.escrituras++; }
        sinUndefined(paquete); sinUndefined(seguimiento);
        if (actual && db.usuarios[actual.email].rol === 'vendedor' && paquete.vendedor !== db.usuarios[actual.email].vendedor) throw new Error('permiso: vendedor ajeno');
        if (db.paquetes[paquete.id]) throw new Error('código repetido ' + paquete.id);
        db.paquetes[paquete.id] = cl(paquete); db.seguimiento[paquete.seg] = cl(seguimiento); cont.escrituras += 2;
      });
      avance && avance(Math.min(i + 150, lista.length), lista.length);
    }
    emitir();
  },
  asignar: async c => { c.forEach(([id, d]) => { Object.assign(db.paquetes[id], cl(d)); cont.escrituras++; }); emitir(); },
  actualizarSeg: async (tok, d) => { sinUndefined(d); if (!db.seguimiento[tok]) throw new Error('no existe');
    if (actual && db.usuarios[actual.email].rol === 'chofer' && Object.keys(d).some(k => !['hitos', 'chofer', 'rec', 'vivo', 'destino'].includes(k))) throw new Error('permiso: campo ' + Object.keys(d)); merge(db.seguimiento[tok], cl(d)); cont.escrituras++; emitirSeg(tok); },
  escucharSeg: (tok, cb) => { const s = { tok, cb }; segSubs.push(s); setTimeout(() => emitirSeg(tok), 0); return () => segSubs.splice(segSubs.indexOf(s), 1); },
  escucharMensajes: (tok, cb) => { const s = { tok, cb }; msgSubs.push(s); setTimeout(() => emitirMsg(tok), 0); return () => msgSubs.splice(msgSubs.indexOf(s), 1); },
  enviarMensaje: async (tok, id, de, txt, quien) => {
    const sg = db.seguimiento[tok]; if (!sg) throw new Error('permiso');
    if (sg.hitos && (sg.hitos.entregado || sg.hitos.devuelto)) throw new Error('permiso: terminado');
    if (!(de === 'cliente' ? /^c([0-9]|[12][0-9])$/ : /^r[0-9]{1,2}$/).test(id)) throw new Error('permiso: id ' + id);
    if ((db.mensajes[tok] || []).some(m => m.id === id)) throw new Error('permiso: ya existe');
    if (txt.length > 300) throw new Error('largo'); (db.mensajes[tok] ||= []).push({ id, de, txt, quien, t: Date.now() }); cont.escrituras++; emitirMsg(tok); },
  desmarcarHecho: async (rid, hh) => { const r = db.recorridos[rid]; if (r) r.hechos = (r.hechos || []).filter(x => x !== hh); cont.escrituras++; emitirRec(rid); },
  pedidosCargados: async ids => { cont.lecturas += ids.length; return new Set(ids.filter(id => db.pedidos[id])); },
  guardarRecorrido: async (rid, d) => { sinUndefined(d); if (db.recorridos[rid] && db.recorridos[rid].email !== actual.email) throw new Error('permiso: recorrido ajeno'); if (!db.recorridos[rid] && d.email !== actual.email) throw new Error('permiso: email'); db.recorridos[rid] = merge(db.recorridos[rid] || {}, cl(d)); cont.escrituras++; emitirRec(rid); },
  marcarHecho: async (rid, hh) => { const r = db.recorridos[rid] ||= {}; (r.hechos ||= []).includes(hh) || r.hechos.push(hh); cont.escrituras++; emitirRec(rid); },
  escucharRecorrido: (rid, cb) => { const s = { rid, cb }; recSubs.push(s); setTimeout(() => emitirRec(rid), 0); return () => recSubs.splice(recSubs.indexOf(s), 1); }
};
const strip = s => s.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const R = () => strip(app._h + (app._h.includes('seg-raiz') ? ['sest', 'smapa-txt', 'schat'].map(k => els[k] ? els[k]._h + ' ' + els[k].textContent : '').join(' ') : ''));
const tick = (n = 4) => new Promise(r => { let i = 0; const f = () => ++i >= n ? r() : setTimeout(f, 0); setTimeout(f, 0); });
let fallas = 0, oks = 0;
const ok = (c, m) => { if (!c) { console.log('FALLA:', m); fallas++; process.exitCode = 1; } else { oks++; console.log('ok -', m); } };
const set = (id, v) => { const e = document.getElementById(id); if (!e) throw new Error('no está #' + id); e.value = v; };
const ir = async (hh, n = 8) => { h = hh; listeners.hashchange && listeners.hashchange(); await tick(n); };
const enviar = async id => { await document.getElementById(id).onsubmit({ preventDefault() {}, target: { querySelector: () => mk('b'), reset() {} } }); await tick(10); };
const tocar = async (id, n = 10) => { const e = document.getElementById(id); if (!e) throw new Error('no está #' + id); await e.onclick(); await tick(n); };
const login = async (email, nombre) => { actual = email ? { email, nombre } : null; subs.length = 0; userCb(actual); await tick(8); };
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
mkdirSync('/tmp/envsim/pantallas', { recursive: true });
const css = readFileSync('/tmp/envsim/style.css', 'utf8');
const foto = n => { let html = app._h; for (const k of ['sest', 'smapa-txt', 'schat']) if (els[k] && html.includes('id="' + k + '"')) html = html.replace(new RegExp('(id="' + k + '"[^>]*>)'), '$1' + els[k]._h + (els[k].textContent || '')); writeFileSync('/tmp/envsim/pantallas/' + n + '.html', '<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><style>' + css + '</style><header>' + barra._h + '</header><main>' + html + '</main>'); };
const paso = (min) => { reloj += min * 60000; };

globalThis.__pausaPhoton = 0; globalThis.__pintarMs = 0;
const m = await import('./app.js');
const G = await import('./geo.js');
const I = await import('./importar.js');
db.usuarios['nico@gmail.com'] = { nombre: 'Nicolas Sanchez', rol: 'admin' };
db.usuarios['agus@gmail.com'] = { nombre: 'Agustín', rol: 'chofer' };
db.usuarios['rider2@gmail.com'] = { nombre: 'Lucas Rider', rol: 'chofer' };
db.usuarios['mateytea@gmail.com'] = { nombre: 'Mate y Tea', rol: 'vendedor', vendedor: 'Mate y Tea' };
db.usuarios['otra@gmail.com'] = { nombre: 'Otra Tienda', rol: 'vendedor', vendedor: 'Otra Tienda' };
m.iniciar(api); await tick();

console.log('\n=== 1. Vendedor carga un pedido suelto ===');
await login('mateytea@gmail.com', 'Mate y Tea');
ok(barra._h.includes('Cargar') && barra._h.includes('Imprimir') && !barra._h.includes('Panel'), 'vendedor: menú Mis envíos, Cargar, Imprimir');
await ir('#cargar');
foto('01-vendedor-cargar'); ok(R().includes('Como Mate y Tea') && R().includes('Un pedido') && R().includes('Varios pedidos'), 'pantalla de carga con las dos opciones');
set('u1', 'Lucía Pérez'); set('u2', 'Av. Rivadavia 5000 3B'); set('u3', 'Caballito'); set('u4', 'Acoyte y Campichuelo'); set('u5', '11 5555 1234'); set('u6', 'Timbre 3B, no anda el portero'); set('u7', '#1001');
await enviar('cuno');
const p1 = Object.values(db.paquetes)[0];
ok(p1 && /^ENV-[A-Z0-9]{6}$/.test(p1.id) && h === '#etiqueta/' + p1.id, 'un pedido: crea y abre la etiqueta ' + (p1 && p1.id));
ok(p1.vendedor === 'Mate y Tea' && p1.pedido === '1001' && p1.notas.includes('Timbre') && p1.lat != null, 'guarda pedido, indicaciones y ubicación en el mapa');
ok(db.seguimiento[p1.seg] && db.seguimiento[p1.seg].nombre === 'Lucía' && !JSON.stringify(db.seguimiento[p1.seg]).includes('5555'), 'crea la página de seguimiento sin el teléfono del cliente');
ok(app._h.includes('pedido 1001') && app._h.includes('Ojo:'), 'la etiqueta muestra n° de pedido e indicaciones');
await ir('#cargar'); set('u1', 'Otra'); set('u2', 'Calle 1 100'); set('u3', 'Flores'); set('u7', '1001');
await enviar('cuno');
ok(strip(document.getElementById('umsg2').textContent).includes('ya está cargado'), 'no deja cargar dos veces el mismo pedido');

console.log('\n=== 2. Vendedor carga 200 pedidos desde la planilla de su tienda ===');
const calles = ['Av. Rivadavia', 'Av. Corrientes', 'Av. Santa Fe', 'Gurruchaga', 'Juncal', 'Av. Cabildo', 'Av. San Martín', 'Acoyte', 'Av. Directorio', 'Bolívar', 'Defensa', 'Av. Callao', 'Thames', 'Humboldt', 'Av. Triunvirato', 'Av. La Plata', 'Senillosa', 'Av. Boedo', 'Av. Juan B. Justo', 'Billinghurst'];
const barrios = ['Caballito', 'Almagro', 'Palermo', 'Recoleta', 'Belgrano', 'Flores', 'Villa Urquiza', 'Boedo', 'San Telmo', 'Villa Crespo'];
const filas = ['Número de orden;Nombre del comprador;Nombre para el envío;Dirección;Número;Piso;Localidad;Ciudad;Teléfono para el envío;Notas del comprador;Producto'];
for (let i = 0; i < 205; i++) {
  const c = calles[i % calles.length], alt = 100 + Math.floor(hashStr('alt' + i) * 5800), b = barrios[i % barrios.length];
  const tel = i % 17 === 0 ? '' : i % 23 === 0 ? '1234' : '11 ' + (40000000 + i * 7919).toString().slice(0, 4) + ' ' + (1000 + i);
  filas.push(['#' + (2000 + i), 'Comprador ' + i, 'Cliente ' + i + ' Apellido', c, alt, i % 3 ? '' : (1 + i % 9) + 'B', b, 'CABA', tel, i % 11 === 0 ? '"Dejar en portería; preguntar por Juan"' : '', 'Mate'].join(';'));
  if (i % 9 === 0) filas.push(['#' + (2000 + i), 'Comprador ' + i, 'Cliente ' + i + ' Apellido', c, alt, i % 3 ? '' : (1 + i % 9) + 'B', b, 'CABA', tel, '', 'Bombilla'].join(';'));
}
filas.push(['#2999', 'X', 'Sin Numero', 'Calle sin altura', '', '', 'Flores', 'CABA', '11 4444 5555', '', 'Mate'].join(';'));
filas.push(['#3000', 'X', '', 'Av. Rivadavia', '1200', '', 'Balvanera', 'CABA', '', '', 'Mate'].join(';'));
filas.push(['#1001', 'Lucía', 'Lucía Pérez', 'Av. Rivadavia', '5000', '3B', 'Caballito', 'CABA', '', '', 'Mate'].join(';'));
const csv = filas.join('\r\n');
const filasCsv = I.leerCSV(csv);
ok(filasCsv.length === filas.length, 'el lector entiende ; comillas y saltos de línea de Windows (' + (filasCsv.length - 1) + ' filas)');
await ir('#cargar');
set('cpeg', csv);
const geoAntes = llamadasGeoref; const t0 = performance.now();
await tocar('cleer', 12);
ok(R().includes('200 listos') === false && /\b20[05] listos\b/.test(R()), 'revisión: ' + (R().match(/\d+ listos/) || [''])[0]);
foto('02-vendedor-revision'); const listos = +R().match(/(\d+) listos/)[1];
ok(listos === 205, '205 pedidos válidos (sacó los repetidos por producto, el ya cargado y los que tienen errores)');
ok(R().includes('2 con errores') && R().includes('La dirección no tiene número') && R().includes('Falta nombre de quien recibe'), 'muestra las 2 filas con error y por qué');
ok(R().includes('se juntaron en un solo envío') && R().includes('1 pedido ya estaba cargado') && R().includes('pedidos sin teléfono') && R().includes('no parece de Argentina'), 'avisos: productos del mismo pedido, ya cargado, sin teléfono y teléfono raro');
ok(R().includes('Así lo entendimos') && R().includes('Cliente 0 Apellido') && R().includes('Av. Rivadavia'), 'muestra cómo entendió las primeras filas');
ok(document.getElementById('ccrear').disabled === false || app._h.includes('id="ccrear"') && !app._h.includes('id="ccrear" style="margin-top:14px" disabled'), 'botón crear habilitado');
// vendedor intenta cargar con más de 500: se bloquea. Aquí 205 está bien.
await tocar('ccrear', 40);
for (let i = 0; i < 60 && !R().includes('Listo:'); i++) await tick(10);
const t1 = performance.now();
const carga = Object.values(db.paquetes).filter(p => p.carga);
ok(R().includes('Listo: 205 envíos cargados'), 'crea los 205 envíos (' + Math.round(t1 - t0) + ' ms en la simulación)');
ok(llamadasGeoref - geoAntes === 1, 'ubica todas en el mapa con 1 sola consulta al servicio oficial');
const sinMapa = carga.filter(p => p.lat == null).length;
ok(llamadasPhoton > 0 && llamadasPhoton < 80, 'las que el servicio oficial no ubicó se buscan en el mapa libre (' + llamadasPhoton + ')');
ok(R().includes(sinMapa + ' no se pudieron ubicar'), sinMapa + ' sin ubicar: se avisa y van al final del recorrido');
ok(new Set(carga.map(p => p.id)).size === 205 && carga.every(p => db.seguimiento[p.seg]), 'códigos únicos y cada uno con su seguimiento');
ok(carga.find(p => p.pedido === '2000').direccion === 'Av. Rivadavia ' + (100 + Math.floor(hashStr('alt0') * 5800)) + ' 1B', 'arma calle + número + piso de columnas separadas');
foto('03-vendedor-listo'); ok(app._h.includes('#imprimir/' + carga[0].carga) && app._h.includes('links-seguimiento.csv'), 'ofrece imprimir las etiquetas de esta carga y bajar los links');
await ir('#imprimir/' + carga[0].carga);
ok((app._h.match(/class="etq"/g) || []).length === 205, 'imprimir: 205 etiquetas de la carga');
await ir('#cargar'); set('cpeg', csv); await tocar('cleer', 12);
ok(R().includes('0 listos') && R().includes('ya estaban cargados'), 'subir la misma planilla de nuevo no duplica nada');
// otra tienda no ve los pedidos de Mate y Tea
await login('otra@gmail.com', 'Otra');
await ir('#inicio');
ok(R().includes('Envíos de Otra Tienda') && !R().includes('Cliente 0'), 'otra tienda no ve los envíos de Mate y Tea');
await ir('#cargar');
set('cpeg', 'Pedido,Nombre,Dirección,Barrio,Vendedor\n1,Ana,Mitre 100,Flores,Mate y Tea\n');
await tocar('cleer', 12);
ok(R().includes('1 listos') && !app._h.includes('data-campo="vendedor"'), 'una tienda no puede cargar a nombre de otra (la columna Vendedor se ignora)');
await tocar('ccrear', 40); for (let i = 0; i < 20 && !R().includes('Listo:'); i++) await tick(10);
ok(Object.values(db.paquetes).filter(p => p.vendedor === 'Otra Tienda').length === 1, 'queda a nombre de Otra Tienda');

console.log('\n=== 3. Admin reparte entre dos riders ===');
await login('nico@gmail.com', 'Nicolas Sanchez');
await ir('#rutas');
const pend = Object.values(db.paquetes).filter(p => !p.retirado);
ok(R().includes(pend.length + ' sin retirar'), 've ' + pend.length + ' sin retirar');
const chA = qsa(app, '[data-ch]').find(e => e.dataset.ch === 'agus@gmail.com'), chB = qsa(app, '[data-ch]').find(e => e.dataset.ch === 'rider2@gmail.com');
chA.checked = true; chA.onchange(); await tick();
const chB2 = qsa(app, '[data-ch]').find(e => e.dataset.ch === 'rider2@gmail.com'); chB2.checked = true; chB2.onchange(); await tick();
ok(R().includes('Propuesta por zonas') && R().includes('Agustín') && R().includes('Lucas Rider') && (R().match(/\d+ paquetes · unos/g) || []).length === 2, 'propone dos grupos por zona');
foto('04-admin-repartir'); await tocar('rasig');
const deA = Object.values(db.paquetes).filter(p => p.asignado && p.asignado.email === 'agus@gmail.com'), deB = Object.values(db.paquetes).filter(p => p.asignado && p.asignado.email === 'rider2@gmail.com');
ok(Math.abs(deA.length - deB.length) <= 1 && deA.length > 75, 'reparto parejo: ' + deA.length + ' y ' + deB.length + ' (los sin ubicar quedan libres)');
const ctr = g => ({ lat: g.reduce((s, p) => s + p.lat, 0) / g.length, lng: g.reduce((s, p) => s + p.lng, 0) / g.length });
const mezcla = deA.filter(p => G.km(p, ctr(deB)) < G.km(p, ctr(deA))).length;
ok(mezcla < deA.length * 0.15, 'cada rider tiene su zona (solo ' + mezcla + ' de Agustín quedan más cerca del centro de Lucas)');

console.log('\n=== 4. Rider con un solo pedido ===');
await login('rider2@gmail.com', 'Lucas');
await ir('#ruta');
ok(R().includes('Te asignaron ' + deB.length + ' para retirar'), 'Lucas ve los ' + deB.length + ' que le asignaron');
// solo retira el pedido suelto de Lucía (el 1001) para probar el caso de uno
await tocar('empezar');
document.getElementById('ecerrar').onclick(); await tick();
await ir('#p/' + p1.id); // cámara del celular con retiro en curso: se suma
foto('11-rider-retiro-1'); ok(R().includes('Retiré todos (1)'), 'retiro de 1 paquete');
posActual = { lat: -34.62, lng: -58.44 };
await tocar('todos', 12);
ok(db.paquetes[p1.id].retirado && db.seguimiento[p1.seg].hitos.retirado && db.seguimiento[p1.seg].chofer === 'Lucas', 'retiro marca el seguimiento del cliente con el nombre del rider');
await ir('#p/' + p1.id + '/a'); ok(app._h.includes(encodeURIComponent('#s/' + p1.seg)) || app._h.includes(encodeURIComponent(m.linkSeg(p1))), 'el WhatsApp para preguntar si recibe hoy lleva el link de seguimiento');
await ir('#ruta');
await tocar('bord', 12);
const ordenL = JSON.parse(ls['orden:rider2@gmail.com']);
ok(ordenL.ids.length === 1 && db.recorridos[ordenL.rid] && db.recorridos[ordenL.rid].orden.length === 1, 'ordenar con 1 parada guarda el recorrido');
ok(db.seguimiento[p1.seg].rec === ordenL.rid, 'el seguimiento del cliente queda unido al recorrido');
// cliente abre el link
console.log('\n=== 5. Cliente sigue su envío y le escribe al rider ===');
await login(null);
await ir('#s/' + p1.seg, 14);
foto('07-cliente-en-camino-proxima'); ok(R().includes('Hola Lucía') && R().includes('En camino') && R().includes('Sos la próxima entrega'), 'cliente: "En camino" y "Sos la próxima entrega"');
ok(barra.hidden, 'la página del cliente no pide cuenta ni muestra el menú');
const sg1 = db.seguimiento[p1.seg];
const c1 = m.calcularSeguimiento(sg1, db.recorridos[ordenL.rid], await m.hashTok(p1.seg));
ok(c1.verMapa && c1.distancia != null, 'mapa visible: el rider está a ' + c1.distancia.toFixed(1) + ' km');
ok(!document.getElementById('smapa').hidden || app._h.includes('id="smapa"'), 'muestra el bloque del mapa');
const rap = qsa(document.getElementById('schat'), '[data-rap]').find(e => e.dataset.rap === 'Dejalo con el encargado');
await rap.onclick(); await tick(8);
ok((db.mensajes[p1.seg] || []).some(x => x.de === 'cliente' && x.txt === 'Dejalo con el encargado'), 'el cliente manda un mensaje con un toque');
set('stxt', 'Soy Lucía, el timbre no anda, llamame al llegar'); await enviar('sform');
ok(db.mensajes[p1.seg].length === 2, 'y otro escrito');
// rider lo ve
await login('rider2@gmail.com', 'Lucas');
await ir('#ruta', 12);
ok(R().includes('Mensaje de Lucía'), 'rider: aviso de mensaje nuevo en Mi ruta');
await ir('#p/' + p1.id + '/a', 12);
foto('06-rider-paquete-con-mensajes'); ok(R().includes('Mensajes con Lucía') && R().includes('el timbre no anda'), 'rider lee los mensajes en el paquete');
set('mtxt', 'Dale, en 10 minutos estoy'); await enviar('fmsg');
ok(db.mensajes[p1.seg].some(x => x.de === 'chofer' && x.quien === 'Lucas'), 'rider responde');
await ir('#ruta', 12);
ok(!R().includes('Mensaje de Lucía'), 'una vez leído, el aviso desaparece');
await ir('#p/' + p1.id + '/a', 12);
await tocar('bent', 12);
ok(db.seguimiento[p1.seg].hitos.entregado && (db.recorridos[ordenL.rid].hechos || []).length === 1, 'entregar actualiza el seguimiento y el recorrido');
await login(null); await ir('#s/' + p1.seg, 14);
foto('08-cliente-entregado'); ok(R().includes('Entregado') && R().includes('Lo entregamos') && R().includes('El envío ya terminó'), 'cliente: Entregado y cierra los mensajes');

console.log('\n=== 6. Rider con muchos pedidos: retiro, orden de ruta y entregas ===');
await login('agus@gmail.com', 'Agus');
await ir('#ruta');
await tocar('empezar'); document.getElementById('ecerrar').onclick(); await tick();
deA.splice(deA.findIndex(p => p.id === p1.id) >>> 0, deA.some(p => p.id === p1.id) ? 1 : 0);
for (const p of deA) { h = '#p/' + p.id; listeners.hashchange(); await tick(3); }
await tick(8);
ok(R().includes('Retiré todos (' + deA.length + ')'), 'retiro con la cámara del celular: ' + deA.length + ' en la lista');
posActual = { lat: -34.6037, lng: -58.3816 };
await tocar('todos', 30);
ok(deA.every(p => db.paquetes[p.id].retirado), 'todos retirados');
const misPaq = deA.map(p => db.paquetes[p.id]);
const sinOrden = G.largo(posActual, misPaq.filter(p => p.lat != null));
const ta = performance.now();
await tocar('bord', 30);
const tb = performance.now();
const ordA = JSON.parse(ls['orden:agus@gmail.com']);
const enOrden = ordA.ids.map(id => db.paquetes[id]).filter(p => p.lat != null);
const conOrden = G.largo(posActual, enOrden);
ok(ordA.ids.length === deA.length, 'orden con las ' + deA.length + ' paradas (' + Math.round(tb - ta) + ' ms)');
ok(conOrden < sinOrden * 0.35, 'recorrido ordenado: ' + Math.round(conOrden) + ' km contra ' + Math.round(sinOrden) + ' km en el orden en que los retiró');
foto('05-rider-ruta-ordenada'); ok(R().includes('Próxima parada · 1') && app._h.includes('<b>' + deA.length + '.</b>'), 'Mi ruta muestra la próxima parada y numera las demás');
const nTramos = (app._h.match(/maps\/dir\/\?api=1/g) || []).length;
ok(R().includes('Navegar las próximas 4 paradas') && nTramos === Math.ceil(enOrden.length / 4), 'un botón grande para las próximas 4 y el resto en Google Maps de a 4: ' + nTramos);
ok(app._h.includes('waypoints=') && !/waypoints=[^"]*%7C[^"]*%7C[^"]*%7C/.test(app._h), 'cada link tiene como mucho 3 paradas intermedias (límite del navegador del celular)');
// clientes de la parada 1 y de la 10
const s1 = db.paquetes[ordA.ids[0]], s10 = db.paquetes[ordA.ids[9]];
const rec = () => db.recorridos[ordA.rid];
let c10 = m.calcularSeguimiento(db.seguimiento[s10.seg], rec(), await m.hashTok(s10.seg));
ok(c10.antes === 9 && !c10.verMapa, 'cliente de la parada 10: "Hay 9 entregas antes" y todavía sin mapa');
ok(m.calcularSeguimiento(db.seguimiento[s1.seg], rec(), await m.hashTok(s1.seg)).verMapa, 'cliente de la parada 1 ya ve el mapa');
// rider entrega 7 y falla 1
posActual = { lat: s1.lat, lng: s1.lng };
for (let i = 0; i < 8; i++) {
  const p = db.paquetes[ordA.ids[i]];
  paso(9); posActual = { lat: p.lat ?? posActual.lat, lng: p.lng ?? posActual.lng };
  watchers.forEach(w => w({ coords: { latitude: posActual.lat, longitude: posActual.lng } }));
  await ir('#p/' + p.id + '/a', 8);
  if (i === 4) { await tocar('bfal'); document.getElementById('fnota').value = 'nadie en casa'; await enviar('ffal'); }
  else await tocar('bent', 8);
}
c10 = m.calcularSeguimiento(db.seguimiento[s10.seg], rec(), await m.hashTok(s10.seg));
ok(c10.antes === 1 && c10.verMapa, 'después de 8 paradas el cliente 10 tiene 1 entrega antes y ve el mapa');
ok(db.seguimiento[s10.seg].vivo && Date.now() - db.seguimiento[s10.seg].vivo.t < 15 * 60000, 'la ubicación del rider llega a las próximas 3 paradas mientras tiene la web abierta');
ok(!JSON.stringify(rec()).includes('lat') && !db.seguimiento[db.paquetes[ordA.ids[20]].seg].vivo, 'nadie más ve dónde está: ni el recorrido ni la parada 21 tienen su ubicación');
ok(!db.seguimiento[db.paquetes[ordA.ids[0]].seg].vivo && db.seguimiento[db.paquetes[ordA.ids[0]].seg].destino === null, 'al entregar, la página del cliente deja de mostrar el mapa y su casa');
const fallida = db.paquetes[ordA.ids[4]];
await login(null); await ir('#s/' + fallida.seg, 14);
foto('09-cliente-fallido'); ok(R().includes('No pudimos entregarlo') && R().includes('no estaba') && R().includes('Lo volvemos a intentar'), 'cliente de la entrega fallida ve qué pasó y que se reintenta');
await ir('#s/' + s10.seg, 14);
foto('10-cliente-parada-10'); ok(R().includes('Hay 1 entrega antes de la tuya'), 'cliente 10 lo ve en su pantalla');
ok(!JSON.stringify(rec()).includes(s10.seg), 'el recorrido no guarda los links de otros clientes (solo resúmenes)');
await ir('#s/token-inventado', 14);
ok(R().includes('No encontramos este envío'), 'un link inventado no muestra nada');

console.log('\n=== 7. Reordenar a mitad del día y paquetes nuevos ===');
await login('agus@gmail.com', 'Agus');
await ir('#ruta', 12);
const ordAntes = JSON.parse(ls['orden:agus@gmail.com']).ids.length;
// Lucas le pasa un paquete a Agus
const deLucas = deB[0];
await login('rider2@gmail.com', 'Lucas'); await ir('#p/' + deLucas.id + '/a'); await tocar('bret');
await login('agus@gmail.com', 'Agus'); await ir('#p/' + deLucas.id + '/a'); await tocar('btomo'); await ir('#ruta', 12);
ok(R().includes('nuevo fuera del orden'), 'si recibe un paquete nuevo, avisa que hay que reordenar');
await tocar('bord', 30);
const ordDesp = JSON.parse(ls['orden:agus@gmail.com']);
ok(ordDesp.ids.includes(deLucas.id) && db.seguimiento[deLucas.seg].rec === ordDesp.rid, 'reordenar lo suma y conecta su seguimiento');
ok(ordDesp.ids.length === ordAntes - 8 + 1, 'el nuevo orden solo tiene lo de hoy: sin entregados ni el que falló (' + ordDesp.ids.length + ')');
ok(R().includes('Para otro día (1)') && R().includes('Falló hoy'), 'el que falló hoy queda en "Para otro día" con botón para reintentar');
ok(db.seguimiento[deLucas.seg].chofer === 'Agustín', 'el cliente del paquete pasado ve el nombre del rider nuevo');

console.log('\n=== 8. Admin corrige una dirección sin ubicar ===');
await login('nico@gmail.com', 'Nicolas');
const sinU = Object.values(db.paquetes).find(p => p.lat == null && !p.entregado);
await ir('#p/' + sinU.id + '/a', 10);
set('cdir', 'Av. Corrientes 4300'); set('centre', ''); set('cbar', 'Almagro'); set('ctel', sinU.tel || '');
await enviar('fcor');
ok(db.paquetes[sinU.id].direccion === 'Av. Corrientes 4300' && (db.paquetes[sinU.id].lat != null || document.getElementById('cmsg2').textContent.includes('No pude ubicarla')), 'corregir la dirección la vuelve a ubicar en el mapa');
await ir('#panel', 10);
ok(R().includes('sin mapa') || !Object.values(db.paquetes).some(p => p.lat == null && !p.entregado), 'el panel ofrece ubicar los que faltan');

console.log('\n=== 9. Cuentas del día ===');
console.log('Escrituras en la base:', cont.escrituras, '· consultas a Georef:', llamadasGeoref, '· al mapa libre:', llamadasPhoton);
ok(cont.escrituras < 2000, 'un día con 207 envíos usa ' + cont.escrituras + ' escrituras (el plan gratis permite 20.000 por día)');
console.log(`\n${oks} ok, ${fallas} fallas`);
Date.now = realNow;
process.exit(fallas ? 1 : 0);
