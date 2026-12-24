// Envíos 24/48 h: panel, ruta del chofer con escáner en vivo, vista de vendedor y etiquetas.
// Toda la lectura y escritura de datos pasa por `api` (ver main.js).
import { NEGOCIO, CONTACTO_ACCESO, DIAS_VISIBLES } from './config.js';
import { geocodificar, ordenarRecorrido, repartir, tramosGoogle, largo, km, esCaba, esExacta, destinoMaps } from './geo.js?v=5';
import { leerCSV, mapearColumnas, armarEnvios, agruparAvisos, normTel, buscarEncabezado, csvErrores, huella, CAMPOS, ETIQUETAS, OBLIGATORIOS, plantillaCSV, decodificar, MAX_IMPORT } from './importar.js?v=5';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hora = t => t ? new Date(t).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : '';
const fecha = t => t ? new Date(t).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' }) : '';
const diaDe = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const hoy = () => diaDe(Date.now());
const ultimosDias = n => Array.from({ length: Math.min(n, 30) }, (_, i) => diaDe(Date.now() - i * 864e5));
const BASE = () => location.origin + location.pathname;
const LETRAS = 'ACDEFHJKLMNPRTUVWXY34679';

let api, usuario = null, perfil = null, paq = {}, sueltos = {}, usuarios = [], cargado = false, error = '';
let desuscribir = [], deshacer = null, borrarPend = null, msgRuta = '', msgOk = true;

// ---------- utilidades ----------
export function codigoDe(txt) {
  const s = String(txt || '').trim();
  const m = s.match(/#p\/(ENV-[A-Z0-9]{4,8})/i) || s.match(/\b(ENV-?[A-Z0-9]{4,8})\b/i);
  if (!m) return null;
  let c = m[1].toUpperCase();
  if (!c.includes('-')) c = 'ENV-' + c.slice(3);
  return c;
}
// Número para wa.me: 549 + código de área + número, sin 0 ni 15. Vacío si no parece argentino.
export const telWa = t => normTel(t).wa;
export const MAX_INTENTOS = 2;
export const MOTIVOS = { ausente: 'No estaba', no_atiende: 'No atendió', direccion: 'Dirección mal', rechazado: 'Lo rechazó', otro: 'Otro motivo' };
const ultimoIntento = p => { const l = p.intentos || []; return l.length ? l[l.length - 1] : null; };
export function estado(p) {
  if (p.entregado) return ['ent', 'Entregado'];
  if (p.devolucion && p.devolucion.hecha) return ['dev', 'Devuelto'];
  if (p.devolucion) return ['fal', 'Para devolver'];
  const ui = ultimoIntento(p);
  if (ui && (!p.llegando || ui.t >= p.llegando.t)) return ['fal', 'Reintentar · ' + (p.intentos || []).length + '° intento fallido'];
  if (p.llegando) return ['ret', 'Llegando'];
  if (p.retirado) return ['ret', 'En camino'];
  return ['', 'Sin retirar'];
}
export function tenedor(p) {
  if (!p.retirado || p.entregado || (p.devolucion && p.devolucion.hecha)) return null;
  const ps = p.pases || [];
  if (ps.length) { const u = ps[ps.length - 1]; return u.tipo === 'deposito' ? 'Depósito' : u.a; }
  return p.retirado.chofer;
}
const mapa = (paso, txt) => { const la = Number(paso && paso.pos && paso.pos.lat), lo = Number(paso && paso.pos && paso.pos.lng); return isFinite(la) && isFinite(lo) && paso.pos ? ` <a target="_blank" rel="noopener" href="https://www.google.com/maps?q=${la},${lo}">${txt}</a>` : ''; };
export function historia(x) {
  if (!x.retirado) return 'Sin retirar';
  let h = 'Retiró ' + esc(x.retirado.chofer) + ' ' + esc(hora(x.retirado.t)) + mapa(x.retirado, 'dónde');
  (x.pases || []).forEach(q => {
    h += q.tipo === 'deposito' ? ' · ' + esc(q.de) + ' lo dejó en depósito ' + esc(hora(q.t)) : ' · pasó de ' + esc(q.de) + ' a ' + esc(q.a) + ' ' + esc(hora(q.t));
    h += mapa(q, 'dónde');
  });
  if (x.llegando && !x.entregado) h += ' · avisó que llega ' + esc(hora(x.llegando.t)) + mapa(x.llegando, 'dónde');
  (x.intentos || []).forEach((q, i) => {
    h += ' · ' + (i + 1) + '° intento: ' + esc(MOTIVOS[q.motivo] || q.motivo) + (q.nota ? ' (' + esc(q.nota) + ')' : '') + ', ' + esc(q.chofer) + ' ' + esc(fecha(q.t)) + ' ' + esc(hora(q.t)) + mapa(q, 'dónde');
  });
  if (x.devolucion && !x.devolucion.hecha) h += ' · para devolver a ' + esc(x.vendedor);
  if (x.devolucion && x.devolucion.hecha) h += ' · devolvió ' + esc(x.devolucion.hecha.chofer) + ' ' + esc(fecha(x.devolucion.hecha.t)) + ' ' + esc(hora(x.devolucion.hecha.t)) + mapa(x.devolucion.hecha, 'dónde');
  if (x.entregado) h += ' · entregó ' + esc(x.entregado.chofer) + ' ' + esc(hora(x.entregado.t)) + mapa(x.entregado, 'dónde');
  return h;
}
function resp(p) {
  const c = p.confirmacion;
  if (!c) return '';
  if (!c.respuesta) return c.enviada ? 'Preguntado, sin respuesta' : 'Falta preguntar';
  return c.respuesta === 'hoy' ? 'Cliente: recibe hoy' : 'Cliente: prefiere mañana';
}
function ubicar() {
  return new Promise(res => {
    if (!navigator.geolocation) return res(null);
    let listo = false;
    const fin = v => { if (!listo) { listo = true; res(v); } };
    setTimeout(() => fin(null), 8000);
    try {
      navigator.geolocation.getCurrentPosition(
        g => fin({ lat: +g.coords.latitude.toFixed(5), lng: +g.coords.longitude.toFixed(5), prec: Math.round(g.coords.accuracy) }),
        () => fin(null), { enableHighAccuracy: true, timeout: 7000, maximumAge: 30000 });
    } catch { fin(null); }
  });
}
function cargarScript(src, global) {
  if (window[global]) return Promise.resolve();
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
}
const cargarJsQR = () => cargarScript('https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js', 'jsQR');
const cargarQRGen = () => cargarScript('https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js', 'qrcode');
function qrSvg(texto) {
  if (!window.qrcode) return '<div class="small mute">Cargando QR…</div>';
  const q = window.qrcode(0, 'M'); q.addData(texto); q.make();
  const n = q.getModuleCount(), m = 2; let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n + 2 * m} ${n + 2 * m}" shape-rendering="crispEdges" role="img" aria-label="Código QR"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
function pitido() {
  try { navigator.vibrate && navigator.vibrate(80); } catch {}
  try {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const a = pitido.ctx || (pitido.ctx = new C()), o = a.createOscillator(), g = a.createGain();
    o.frequency.value = 1200; g.gain.value = 0.15; o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime + 0.09);
  } catch {}
}

// ---------- seguimiento del cliente ----------
// Cada envío tiene una página pública /#s/TOKEN. El token es largo y al azar: quien no lo tiene no puede ver nada.
export function nuevoToken() {
  const a = new Uint8Array(15); crypto.getRandomValues(a);
  return Array.from(a, b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
}
// En el recorrido del chofer solo va un resumen del token, así un cliente no puede abrir el seguimiento de otro.
export async function hashTok(t) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('envios:' + t));
  return Array.from(new Uint8Array(d).slice(0, 6), b => b.toString(16).padStart(2, '0')).join('');
}
export const linkSeg = p => p && p.seg ? BASE() + '#s/' + p.seg : '';
const primerNombre = s => String(s || '').trim().split(/\s+/)[0] || '';
export function segInicial(p) {
  return { codigo: p.codigo, vendedor: p.vendedor, nombre: primerNombre(p.destinatario), barrio: p.barrio, creado: p.creado,
    destino: p.lat != null ? { lat: +(+p.lat).toFixed(4), lng: +(+p.lng).toFixed(4) } : null, hitos: {}, chofer: '', rec: '' };
}
const limpio = o => o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, limpio(v)])) : o;
function seg(p, d) { if (p && p.seg) api.actualizarSeg(p.seg, limpio(d)).catch(() => {}); }
async function marcarRecorrido(p, deshacer) {
  const o = leerOrden();
  if (!p || !p.seg || !o.rid || !o.ids.includes(p.id)) return;
  try { const h = await hashTok(p.seg); await (deshacer ? api.desmarcarHecho(o.rid, h) : api.marcarHecho(o.rid, h)); } catch {}
}
// Al terminar el envío, su página deja de mostrar la ubicación de la casa y la del chofer.
const finSeg = p => ({ vivo: null, destino: null });
const destinoDe = p => p.lat != null ? { lat: +(+p.lat).toFixed(4), lng: +(+p.lng).toFixed(4) } : null;
const claveOrden = () => 'orden:' + (usuario ? usuario.email : '');
function leerOrden() { try { const v = JSON.parse(localStorage.getItem(claveOrden()) || 'null'); if (v && v.dia === hoy() && Array.isArray(v.ids)) return v; } catch {} return { dia: hoy(), ids: [], rid: '' }; }
function guardarOrden(v) { try { localStorage.setItem(claveOrden(), JSON.stringify(v)); } catch {} }
const tsMs = t => t && typeof t.toMillis === 'function' ? t.toMillis() : (t && t.seconds ? t.seconds * 1000 : +t || 0);

// Arma el paquete y su seguimiento a partir de los datos de un pedido.
async function armarPaquete(e, extra) {
  let id = null;
  for (let i = 0; i < 6 && !id; i++) {
    const c = 'ENV-' + Array.from({ length: 6 }, () => LETRAS[Math.floor(Math.random() * LETRAS.length)]).join('');
    if (!todos()[c] && !armarPaquete.usados.has(c) && !(esAdmin() && await api.getPaquete(c).catch(() => null))) id = c;
  }
  if (!id) throw new Error('No se pudo generar un código');
  armarPaquete.usados.add(id);
  const t = Date.now();
  const p = { id, codigo: id, destinatario: e.destinatario, direccion: e.direccion, entre: e.entre || '', barrio: e.barrio, cp: e.cp || '', tel: e.tel || '', vendedor: e.vendedor,
    bultos: e.bultos || 1, zona: e.zona || '', notas: e.notas || '', pedido: e.pedido || '', remitente: e.remitente || remGuardado(e.vendedor) || null, creado: t, dia: diaDe(t), retirado: null, entregado: null, llegando: null,
    confirmacion: null, pases: [], seg: nuevoToken(), lat: null, lng: null, geo: null, carga: '', ...(extra || {}) };
  if (e.lat != null) { p.lat = e.lat; p.lng = e.lng; p.geo = e.geo || null; }
  return { paquete: p, seguimiento: segInicial(p) };
}
armarPaquete.usados = new Set();

// Datos de devolución de cada vendedor: van impresos en la etiqueta y este equipo los recuerda por vendedor.
const claveRem = v => 'rem:' + String(v || '').trim().toLowerCase();
export function remGuardado(v) { try { const r = JSON.parse(localStorage.getItem(claveRem(v)) || 'null'); return r && (r.dir || r.tel) ? { dir: String(r.dir || ''), tel: String(r.tel || '') } : null; } catch { return null; } }
function remRecordar(v, r) { try { if (v && r && (r.dir || r.tel)) localStorage.setItem(claveRem(v), JSON.stringify({ dir: r.dir || '', tel: r.tel || '' })); } catch {} }
// CABA o provincia de Buenos Aires, para que se lea en la etiqueta aunque el barrio no lo diga.
// Primero manda el código postal (C = CABA, B o 1500+ = provincia); si no hay, el barrio.
const GBA = 'GBA, Prov. de Buenos Aires';
export function regionDe(p) {
  const cp = String(p.cp || '').trim().toUpperCase();
  if (/^C/.test(cp)) return 'CABA';
  if (/^B/.test(cp)) return GBA;
  const n = parseInt(cp.replace(/\D/g, ''), 10);
  if (n >= 1000 && n < 1500) return 'CABA';
  if (n >= 1500 && n < 2000) return GBA;
  return p.barrio && esCaba(p.barrio) ? 'CABA' : GBA;
}
// Teléfono legible en papel: 11 4088-3819 o 221 555-1234. Si no lo reconoce, lo deja como vino.
export function telVer(t) {
  const crudo = String(t || '').trim(); let d = crudo.replace(/\D/g, '');
  if (d.startsWith('54') && d.length >= 12) d = d.slice(2);
  if (d.startsWith('9') && d.length === 11) d = d.slice(1);
  if (d.startsWith('0')) d = d.slice(1);
  if (d.length !== 10) return crudo;
  return d.startsWith('11') ? d.slice(0, 2) + ' ' + d.slice(2, 6) + '-' + d.slice(6) : d.slice(0, 3) + ' ' + d.slice(3, 6) + '-' + d.slice(6);
}
const remDe = p => (p.remitente && (p.remitente.dir || p.remitente.tel)) ? p.remitente : null;

// ---------- estado de rol y lote ----------
const rol = () => perfil && perfil.rol;
const esAdmin = () => rol() === 'admin';
const maneja = () => rol() === 'chofer' || rol() === 'admin';
const yo = () => (perfil && perfil.nombre) || (usuario && usuario.email) || '';
const claveLote = () => 'lote:' + (usuario ? usuario.email : '');
function leerLote() { try { const v = JSON.parse(localStorage.getItem(claveLote()) || 'null'); return v && Array.isArray(v.ids) ? v : { on: false, ids: [] }; } catch { return { on: false, ids: [] }; } }
function guardarLote(v) { try { localStorage.setItem(claveLote(), JSON.stringify(v)); } catch {} }
const todos = () => ({ ...sueltos, ...paq });
async function buscar(id) {
  if (paq[id]) return paq[id];
  if (sueltos[id]) return sueltos[id];
  try { const p = await api.getPaquete(id); if (p) { sueltos[id] = p; return p; } } catch {}
  return null;
}

// ---------- rutas ----------
function ruta() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (h.startsWith('p/')) { const [id, f] = h.slice(2).split('/'); return { v: 'paquete', id: id.toUpperCase(), directo: f === 'a' }; }
  if (h.startsWith('etiqueta/')) return { v: 'etiqueta', id: h.slice(9).toUpperCase() };
  if (h.startsWith('vend/')) return { v: 'vendedor', nombre: h.slice(5) };
  if (h.startsWith('s/')) return { v: 'seguir', tok: h.slice(2).split(/[/?]/)[0] };
  if (h.startsWith('imprimir/')) return { v: 'imprimir', carga: h.slice(9) };
  if (['panel', 'ruta', 'usuarios', 'imprimir', 'cargar', 'rutas', 'tablero'].includes(h)) return { v: h };
  return { v: 'inicio' };
}
const ir = h => { if (location.hash === '#' + h) render(); else location.hash = h; };

// ---------- arranque ----------
export function iniciar(laApi) {
  api = laApi;
  addEventListener('hashchange', () => { borrarPend = null; if (ruta().v !== 'tablero') soltarConfirmaciones(); if (ruta().v !== 'cargar' && vistaCargar.st && vistaCargar.st.paso !== 'trabajando') vistaCargar.st = null; render(); });
  addEventListener('storage', e => { if (e.key === claveLote() && ruta().v === 'ruta') render(); });
  api.onUser(async u => {
    desuscribir.forEach(f => { try { f(); } catch {} }); desuscribir = [];
    usuario = u; perfil = null; paq = {}; sueltos = {}; cargado = false; error = '';
    if (!u) return render();
    try { perfil = await api.getPerfil(u.email); } catch (e) { error = 'No se pudo leer tu perfil: ' + (e.message || e); }
    if (perfil) suscribir();
    render();
  });
}
function suscribir() {
  const opts = { dias: ultimosDias(DIAS_VISIBLES) };
  if (rol() === 'vendedor') { if (!perfil.vendedor) { error = 'Tu usuario de vendedor no tiene nombre de vendedor cargado.'; cargado = true; return; } opts.vendedor = perfil.vendedor; }
  desuscribir.push(api.escucharPaquetes(opts, lista => {
    paq = {}; lista.forEach(p => { paq[p.id] = p; delete sueltos[p.id]; });
    cargado = true; error = ''; pintar();
  }, e => { error = 'No se pudieron cargar los paquetes: ' + (e.message || e); cargado = true; pintar(); }));
  if (esAdmin()) desuscribir.push(api.escucharUsuarios(l => { usuarios = l; if (ruta().v === 'usuarios') pintar(); }, () => {}));
}
function enFoco() { const a = document.activeElement; return a && /INPUT|SELECT|TEXTAREA/.test(a.tagName) && $('app').contains(a); }
let pintarT = null;
function pintar() {
  if (pintarT) return;
  pintarT = setTimeout(() => { pintarT = null; if (enFoco()) return; render(); }, globalThis.__pintarMs ?? 120);
}

// ---------- barra ----------
function barra() {
  const b = $('barra');
  if (!usuario || !perfil) { b.hidden = true; return; }
  const v = ruta().v, l = [];
  if (v === 'seguir') { b.hidden = true; return; }
  if (esAdmin()) l.push(['tablero', 'Tablero'], ['panel', 'Panel'], ['cargar', 'Cargar'], ['rutas', 'Rutas'], ['ruta', 'Mi ruta'], ['imprimir', 'Imprimir'], ['usuarios', 'Usuarios']);
  else if (rol() === 'chofer') l.push(['ruta', 'Mi ruta']);
  else if (rol() === 'vendedor') l.push(['inicio', 'Mis envíos'], ['cargar', 'Cargar'], ['imprimir', 'Imprimir']);
  b.hidden = false;
  b.innerHTML = `<b>${esc(NEGOCIO)}</b>${l.map(([h, t]) => `<a href="#${h}" class="${v === h ? 'on' : ''}">${t}</a>`).join('')}<button id="salir" type="button">Salir</button>`;
  $('salir').onclick = () => api.logout();
}

// ---------- render ----------
export function render() {
  const app = $('app');
  barra();
  const r0 = ruta();
  if (r0.v === 'seguir') return vistaSeguir(app, r0.tok);
  if (vistaSeguir.off) { vistaSeguir.off(); vistaSeguir.off = null; }
  if (!usuario) return login(app);
  if (!perfil) return sinPerfil(app);
  if (!cargado) { app.innerHTML = `<p class="mute">Cargando paquetes…</p>${error ? `<p class="err">${esc(error)}</p>` : ''}`; return; }
  const r = ruta();
  if (r.v === 'paquete') return vistaPaquete(app, r.id, r.directo);
  if (r.v === 'vendedor') return esAdmin() || (rol() === 'vendedor' && r.nombre === perfil.vendedor) ? vistaVendedor(app, r.nombre) : ir('inicio');
  if (r.v === 'etiqueta' && (esAdmin() || (rol() === 'vendedor' && (todos()[r.id] || {}).vendedor === perfil.vendedor))) return vistaEtiqueta(app, r.id);
  if (r.v === 'imprimir' && (esAdmin() || rol() === 'vendedor')) return vistaImprimir(app, r.carga);
  if (r.v === 'cargar' && (esAdmin() || rol() === 'vendedor')) return vistaCargar(app);
  if (r.v === 'rutas' && esAdmin()) return vistaRutas(app);
  if (r.v === 'usuarios' && esAdmin()) return vistaUsuarios(app);
  if (r.v === 'tablero' && esAdmin()) return vistaTablero(app);
  if (r.v === 'panel' && esAdmin()) return vistaPanel(app);
  if (r.v === 'ruta' && maneja()) return vistaRuta(app);
  if (esAdmin()) return vistaPanel(app);
  if (rol() === 'chofer') return vistaRuta(app);
  if (rol() === 'vendedor') return vistaVendedor(app, perfil.vendedor);
  app.innerHTML = '<p>Tu usuario no tiene un rol válido.</p>';
}

function login(app) {
  app.innerHTML = `<div class="phone"><h1>${esc(NEGOCIO)}</h1>
    <p class="mute">Entrá con tu cuenta de Google. El celular la recuerda y no la tenés que poner de nuevo.</p>
    <button class="main big" id="entrar">Entrar con Google</button>
    <p id="lerr" class="err small" style="margin-top:10px"></p>
    <p class="small mute" style="margin-top:16px">Para tenerla como app: en Chrome tocá el menú ⋮ y después "Agregar a la pantalla principal".</p></div>`;
  $('entrar').onclick = async () => {
    try { await api.login(); } catch (e) {
      const c = String(e && e.code || '');
      $('lerr').textContent = c.includes('popup-blocked') ? 'Chrome bloqueó la ventana de Google. Permití las ventanas emergentes para esta página y probá de nuevo.'
        : c.includes('unauthorized-domain') ? 'Falta autorizar este dominio en Firebase (Authentication > Configuración > Dominios autorizados).'
        : c.includes('popup-closed') || c.includes('cancelled') ? '' : 'No se pudo entrar: ' + (e.message || e);
    }
  };
}
function sinPerfil(app) {
  app.innerHTML = `<div class="phone"><h1>Falta tu acceso</h1>
    ${error ? `<p class="err">${esc(error)}</p>` : ''}
    <p>Tu cuenta <b>${esc(usuario.email)}</b> todavía no está habilitada. Pedile ${esc(CONTACTO_ACCESO)} que la agregue y volvé a abrir esta página.</p>
    <div class="row" style="margin-top:12px"><button id="reint">Ya me agregaron</button><button id="out">Usar otra cuenta</button></div>
    <details class="card"><summary>Soy el dueño y es la primera vez</summary>
      <p class="small mute" style="margin-top:8px">Solo funciona con el mail que pusiste en las reglas de Firebase.</p>
      <button class="main" id="dueno">Crear mi acceso de administrador</button><p id="derr" class="small err" style="margin-top:8px"></p></details></div>`;
  $('reint').onclick = () => location.reload();
  $('out').onclick = () => api.logout();
  $('dueno').onclick = async () => {
    try { await api.crearDueno(usuario.email, usuario.nombre); location.reload(); }
    catch { $('derr').textContent = 'Esta cuenta no es la del dueño en las reglas de Firebase.'; }
  };
}

// ---------- deshacer ----------
function ofrecerDeshacer(texto, fn) {
  if (deshacer) clearTimeout(deshacer.t);
  const el = document.querySelector('.deshacer'); if (el) el.remove();
  const d = document.createElement('div'); d.className = 'deshacer noprint'; d.setAttribute('role', 'status');
  d.innerHTML = `<span>${esc(texto)}</span><button type="button">Deshacer</button>`;
  document.body.appendChild(d);
  const cerrar = () => { d.remove(); deshacer = null; };
  d.querySelector('button').onclick = async () => { cerrar(); try { await fn(); } catch {} };
  deshacer = { t: setTimeout(cerrar, 15000) };
}

// ---------- acciones del chofer ----------
async function retirar(p, pos) {
  const t = Date.now(), quien = { t, chofer: yo(), email: usuario.email, pos };
  if (!p.retirado) {
    await api.actualizar(p.id, { retirado: quien, confirmacion: { enviada: null, respuesta: null } });
    seg(p, { hitos: { retirado: t }, chofer: primerNombre(yo()) });
    return () => { seg(p, { hitos: { retirado: null } }); return api.actualizar(p.id, { retirado: null, confirmacion: null }); };
  }
  const previos = p.pases || [];
  await api.agregarPase(p.id, { ...quien, tipo: 'pase', de: tenedor(p), a: yo() });
  seg(p, { chofer: primerNombre(yo()), rec: '', vivo: null, hitos: { deposito: null } });
  return () => api.actualizar(p.id, { pases: previos });
}
function bloqueCliente(p) {
  if (!p.retirado || p.entregado) return '';
  const cf = p.confirmacion || {}, n = telWa(p.tel), nombre = String(p.destinatario || '').split(' ')[0];
  const wa = txt => 'https://wa.me/' + n + '?text=' + encodeURIComponent(txt);
  const ls = linkSeg(p);
  const preg = `Hola ${nombre}, soy ${yo()} de ${NEGOCIO}. Retiré tu envío ${p.codigo} de ${p.vendedor}. ¿Lo podés recibir hoy en ${p.direccion}? Respondé HOY o MAÑANA` + (ls ? `, o tocalo en este link, donde también lo seguís y me podés escribir: ${ls}` : '.');
  const lleg = `Hola ${nombre}, soy ${yo()} de ${NEGOCIO}. Estoy a pocas cuadras con tu envío ${p.codigo}, llego en unos minutos.` + (ls ? ` Mapa: ${ls}` : '');
  return `<div style="margin-top:12px;border-top:1px solid var(--line);padding-top:12px">
    <a style="width:100%" class="btn ${cf.enviada ? '' : 'main'}" target="_blank" rel="noopener" href="${esc(wa(preg))}" data-wa="preg" data-id="${esc(p.id)}">${cf.enviada ? 'Preguntado ' + esc(hora(cf.enviada)) + ' · abrir de nuevo' : 'Preguntar si recibe hoy'}</a>
    <p class="small mute" style="margin:8px 0 4px">El cliente respondió:</p>
    <div class="row"><button data-r="hoy" data-id="${esc(p.id)}" class="${cf.respuesta === 'hoy' ? 'main' : ''}">Hoy</button><button data-r="manana" data-id="${esc(p.id)}" class="${cf.respuesta === 'manana' ? 'main' : ''}">Mañana</button></div>
    <a class="btn ${p.llegando ? '' : 'main'}" style="margin-top:10px;width:100%" target="_blank" rel="noopener" href="${esc(wa(lleg))}" data-wa="lleg" data-id="${esc(p.id)}">${p.llegando ? 'Avisó que llega ' + esc(hora(p.llegando.t)) : 'Estoy llegando'}</a>
    ${n ? '' : '<p class="small mute" style="margin-top:6px">Este paquete no tiene teléfono: WhatsApp te deja elegir el contacto.</p>'}
  </div>`;
}
function enlazarCliente(app) {
  app.querySelectorAll('[data-wa]').forEach(a => a.addEventListener('click', () => {
    const x = todos()[a.dataset.id]; if (!x) return;
    if (a.dataset.wa === 'preg') { api.actualizar(x.id, { confirmacion: { enviada: Date.now(), respuesta: (x.confirmacion && x.confirmacion.respuesta) || null } }).catch(() => {}); return; }
    const t0 = Date.now();
    api.actualizar(x.id, { llegando: { t: t0, chofer: yo() } }).catch(() => {});
    seg(x, { hitos: { llegando: t0 } });
    ubicar().then(pos => { if (pos) { api.actualizar(x.id, { llegando: { t: t0, chofer: yo(), pos } }).catch(() => {}); compartirPos(pos, true); } });
  }));
  app.querySelectorAll('[data-r]').forEach(b => b.onclick = async () => {
    const x = todos()[b.dataset.id]; if (!x) return;
    b.disabled = true; const cf = x.confirmacion || {};
    try { await api.actualizar(x.id, { confirmacion: { enviada: cf.enviada || null, respuesta: b.dataset.r, t: Date.now() } }); seg(x, { hitos: { respuesta: b.dataset.r } }); } catch { b.disabled = false; }
  });
}
function avisoFallo(p, motivo, devolver) {
  const el = $('avisofal'); if (!el) return;
  const nombre = String(p.destinatario || '').split(' ')[0], n = telWa(p.tel);
  const txt = motivo === 'direccion'
    ? `Hola ${nombre}, soy ${yo()} de ${NEGOCIO}. Tengo tu envío ${p.codigo} pero no encuentro la dirección ${p.direccion}. ¿Me pasás la dirección exacta o una referencia?`
    : `Hola ${nombre}, soy ${yo()} de ${NEGOCIO}. Pasé con tu envío ${p.codigo} por ${p.direccion} y no pude entregarlo. ${devolver ? '¿Me escribís para coordinar? Si no, vuelve a ' + p.vendedor + '.' : 'Vuelvo a intentar el próximo día hábil. ¿Me confirmás un horario o si alguien lo puede recibir?'}`;
  el.innerHTML = `<a class="btn main" style="width:100%;margin-top:10px" target="_blank" rel="noopener" href="${esc('https://wa.me/' + n + '?text=' + encodeURIComponent(txt))}">Avisar al cliente por WhatsApp</a>`;
}
const linkMapa = p => `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${encodeURIComponent(destinoMaps(p))}`;

// ---------- escáner en vivo ----------
let escaneando = null;
export async function abrirEscaner({ titulo, alLeer, boton }) {
  const box = $('escaner');
  box.hidden = false;
  box.innerHTML = `<video playsinline muted autoplay></video><div class="marco"></div><div class="flash"></div>
    <div class="arriba">${esc(titulo)}<div class="small" id="eest" style="opacity:.8">Abriendo la cámara…</div></div>
    <div class="abajo"><div class="msg" id="emsg" aria-live="polite">Acercá el QR al recuadro hasta que lo llene.</div>
      <form id="ecod" class="row" style="flex-wrap:nowrap"><input id="ecodi" placeholder="O escribí el código: ENV-XXXXX" autocomplete="off" autocapitalize="characters" aria-label="Código del paquete" style="background:#1e2023;color:#fff;border-color:#444"><button type="submit">OK</button></form>
      <button class="main big" id="ecerrar">${esc(boton || 'Cerrar')}</button></div>`;
  const video = box.querySelector('video'), msg = $('emsg'), est = $('eest');
  const decir = (t, ok) => { msg.textContent = t; msg.className = 'msg ' + (ok ? 'ok' : 'err'); };
  let stream = null, vivo = true, ultimo = '', ultT = 0, timer = null, ocupado = false;
  const cerrar = () => { vivo = false; clearTimeout(timer); if (stream) stream.getTracks().forEach(t => t.stop()); box.hidden = true; box.innerHTML = ''; escaneando = null; };
  escaneando = { cerrar, decir };
  $('ecerrar').onclick = () => { cerrar(); render(); };
  const procesar = async txt => {
    if (ocupado || (txt === ultimo && Date.now() - ultT < 2500)) return;
    ultimo = txt; ultT = Date.now();
    const id = codigoDe(txt) || codigoDe('ENV-' + txt);
    if (!id) return decir('Ese QR no es de una etiqueta de envío.', false);
    ocupado = true;
    const fl = box.querySelector('.flash'); if (fl) { fl.classList.add('on'); setTimeout(() => fl.classList.remove('on'), 120); }
    pitido();
    try { await alLeer(id, decir, cerrar); } finally { ocupado = false; }
  };
  $('ecod').onsubmit = ev => { ev.preventDefault(); const v = $('ecodi').value.trim(); if (!v) return; $('ecodi').value = ''; ultimo = ''; procesar(v); };
  const jsqrListo = cargarJsQR().catch(() => null);
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
  } catch (e) {
    est.textContent = '';
    decir(e && e.name === 'NotAllowedError' ? 'Chrome no tiene permiso para la cámara. Tocá el candado junto a la dirección, Permisos, Cámara: Permitir.' : 'No se pudo abrir la cámara. Escribí el código abajo.', false);
    return;
  }
  if (!vivo) { stream.getTracks().forEach(t => t.stop()); return; }
  const pista = stream.getVideoTracks()[0];
  try { await pista.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }); } catch {}
  video.srcObject = stream; await video.play().catch(() => {});
  let det = null, detFallos = 0;
  if ('BarcodeDetector' in window) {
    try { const f = window.BarcodeDetector.getSupportedFormats ? await window.BarcodeDetector.getSupportedFormats() : ['qr_code']; if (f.includes('qr_code')) det = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch { det = null; }
  }
  await jsqrListo;
  const lectores = [det ? 'nativo' : null, window.jsQR ? 'jsQR' : null].filter(Boolean);
  if (!lectores.length) { decir('No se pudo cargar el lector de QR. Revisá la conexión o escribí el código.', false); return; }
  const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
  let vuelta = 0;
  const conJsQR = (recorte, lado, inversion) => {
    const vw = video.videoWidth, vh = video.videoHeight;
    let sx = 0, sy = 0, sw = vw, sh = vh;
    if (recorte) { const m = Math.min(vw, vh) * recorte; sx = (vw - m) / 2; sy = (vh - m) / 2; sw = sh = m; }
    const k = Math.min(1.5, lado / Math.max(sw, sh));
    cv.width = Math.round(sw * k); cv.height = Math.round(sh * k);
    cx.drawImage(video, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
    const r = window.jsQR(cx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: inversion });
    return r && r.data ? r.data : null;
  };
  const ciclo = async () => {
    if (!vivo) return;
    let txt = null;
    try {
      if (video.readyState >= 2 && video.videoWidth) {
        vuelta++;
        if (det && detFallos < 5) {
          try { const r = await det.detect(video); if (r.length) txt = r[0].rawValue; }
          catch { detFallos++; }
        }
        if (!txt && window.jsQR) {
          const modo = vuelta % 3;
          txt = modo === 0 ? conJsQR(0.7, 640, 'dontInvert') : modo === 1 ? conJsQR(0, 960, 'dontInvert') : conJsQR(0.45, 520, 'attemptBoth');
        }
        if (vuelta % 10 === 1) est.textContent = 'Buscando QR · lector ' + lectores.join(' + ') + ' · ' + video.videoWidth + '×' + video.videoHeight;
      }
    } catch {}
    if (txt) await procesar(txt);
    if (vivo) timer = setTimeout(ciclo, 120);
  };
  ciclo();
}

// ---------- recorrido del chofer ----------
// Hoy no van: los que fallaron hoy (salvo que el chofer elija reintentar) y los que el cliente pidió para mañana.
const claveReint = () => 'reintentar:' + (usuario ? usuario.email : '') + ':' + hoy();
function reintentarHoy() { try { return new Set(JSON.parse(localStorage.getItem(claveReint()) || '[]')); } catch { return new Set(); } }
function otroDia(p) {
  if (reintentarHoy().has(p.id)) return '';
  const ui = ultimoIntento(p);
  if (ui && diaDe(ui.t) === hoy() && (!p.llegando || p.llegando.t <= ui.t)) return 'Falló hoy: ' + (MOTIVOS[ui.motivo] || '').toLowerCase();
  const cf = p.confirmacion;
  if (cf && cf.respuesta === 'manana' && cf.t && diaDe(cf.t) === hoy()) return 'Pidió mañana';
  return '';
}
function ordenarMios(mios) {
  const o = leerOrden(), pos = id => { const i = o.ids.indexOf(id); return i < 0 ? 1e6 : i; };
  return mios.slice().sort((a, b) => (pos(a.id) - pos(b.id)) || (a.retirado.t - b.retirado.t));
}
function pendientesHoy() {
  const me = yo();
  return ordenarMios(Object.values(todos()).filter(p => tenedor(p) === me && !p.devolucion && !otroDia(p)));
}
function bloqueRecorrido(hoyL, o) {
  if (!hoyL.length) return '';
  const enOrden = hoyL.filter(p => o.ids.includes(p.id)), nuevos = hoyL.length - enOrden.length;
  const sinUbic = hoyL.filter(p => p.lat == null).length, aprox = hoyL.filter(p => p.lat != null && !esExacta(p)).length;
  const prox = enOrden.slice(0, 4), tramo = prox.length ? tramosGoogle(prox)[0] : null;
  const resto = enOrden.slice(4), tramos = tramosGoogle(resto).map((t, i) => ({ ...t, desde: o.ids.indexOf(resto[i * 4].id) + 1, hasta: o.ids.indexOf(resto[Math.min(resto.length - 1, i * 4 + 3)].id) + 1 }));
  return `<div class="card"><h2>Recorrido</h2>
    ${enOrden.length ? `<p class="small mute">Ordenado ${esc(hora(o.t))} · quedan ${enOrden.length} · unos ${Math.round(largo(null, enOrden.filter(p => p.lat != null)))} km${sinUbic ? ' · ' + sinUbic + ' sin ubicar, al final' : ''}${aprox ? ' · ' + aprox + ' con ubicación aproximada' : ''}</p>
      ${nuevos ? `<p class="note small">Tenés ${nuevos} paquete${nuevos > 1 ? 's' : ''} nuevo${nuevos > 1 ? 's' : ''} fuera del orden: reordená para sumarlo${nuevos > 1 ? 's' : ''}.</p>` : ''}
      ${tramo ? `<a class="btn main big" target="_blank" rel="noopener" href="${esc(tramo.url)}" id="bnav">Navegar las próximas ${prox.length} paradas</a>` : ''}`
    : `<p class="small mute">Ordená las entregas para hacer el camino más corto. Parte desde donde estás ahora.</p>`}
    <button class="${enOrden.length && !nuevos ? '' : 'main'} big" id="bord" style="margin-top:8px">${enOrden.length ? 'Reordenar desde acá' : 'Ordenar recorrido'}</button>
    ${tramos.length ? `<details style="margin-top:10px"><summary class="small">Las demás paradas en Google Maps</summary><div class="row" style="margin-top:6px">${tramos.map(t => `<a class="btn" target="_blank" rel="noopener" href="${esc(t.url)}">${t.desde}–${t.hasta}</a>`).join('')}</div></details>` : ''}
    ${enOrden.length ? '<p class="small mute" style="margin-top:10px">Con esta web abierta, los clientes de tus próximas 3 paradas ven en un mapa dónde estás. Si apagás la pantalla, se corta.</p>' : ''}
  </div>`;
}
function enlazarRecorrido(app, hoyL) {
  const b = $('bord'); if (!b) return;
  b.onclick = async () => {
    b.disabled = true; b.textContent = 'Ordenando…';
    const pos = await ubicarRapido();
    const con = hoyL.filter(p => p.lat != null), sin = hoyL.filter(p => p.lat == null);
    const inicio = pos ? { lat: pos.lat, lng: pos.lng } : null;
    const orden = ordenarRecorrido(con, inicio);
    const ids = orden.map(p => p.id).concat(sin.map(p => p.id));
    const prev = leerOrden(), rid = prev.rid || nuevoToken(), t = Date.now();
    guardarOrden({ dia: hoy(), ids, rid, t });
    try {
      const hs = (await Promise.all(ids.map(id => todos()[id] && todos()[id].seg ? hashTok(todos()[id].seg) : null))).filter(Boolean);
      await api.guardarRecorrido(rid, { email: usuario.email, chofer: primerNombre(yo()), orden: hs, hechos: [], t });
      ids.forEach(id => { const p = todos()[id]; if (p && p.seg) seg(p, { rec: rid }); });
      if (pos) compartirPos(pos, true);
    } catch {}
    msgRuta = pos ? 'Recorrido ordenado desde tu ubicación.' : 'Recorrido ordenado. No se pudo leer tu ubicación: arranca por la primera parada.'; msgOk = !!pos;
    render();
  };
}
// Ubicación: la última que dio el GPS si tiene menos de 2 minutos, para no hacer esperar cada botón.
let ultPos = null, ultFix = null, vigia = null, vivoEn = new Set();
function ubicarRapido() {
  if (ultFix && Date.now() - ultFix.t < 120000) return Promise.resolve({ lat: ultFix.lat, lng: ultFix.lng, prec: ultFix.prec });
  return ubicar().then(p => { if (p) ultFix = { ...p, t: Date.now() }; return p; });
}
// La posición del chofer se escribe solo en el seguimiento de sus próximas 3 paradas: nadie más la ve.
function compartirPos(pos, forzar) {
  if (!pos || !maneja()) return;
  const ahora = Date.now();
  if (!forzar && ultPos && ahora - ultPos.t < 60000 && km(ultPos, pos) < 0.2) return;
  ultPos = { lat: pos.lat, lng: pos.lng, t: ahora };
  const o = leerOrden(); if (!o.rid) return;
  const top = pendientesHoy().filter(p => p.seg && o.ids.includes(p.id)).slice(0, 3), nuevos = new Set(top.map(p => p.seg));
  top.forEach(p => seg(p, { vivo: { lat: +pos.lat.toFixed(4), lng: +pos.lng.toFixed(4), t: ahora } }));
  vivoEn.forEach(t => { if (!nuevos.has(t)) api.actualizarSeg(t, { vivo: null }).catch(() => {}); });
  vivoEn = nuevos;
}
function vigilarPos(on) {
  if (!navigator.geolocation) return;
  if (on && vigia == null) {
    try { vigia = navigator.geolocation.watchPosition(g => { ultFix = { lat: +g.coords.latitude.toFixed(5), lng: +g.coords.longitude.toFixed(5), prec: Math.round(g.coords.accuracy || 0), t: Date.now() }; compartirPos(ultFix); }, () => {}, { enableHighAccuracy: true, maximumAge: 30000 }); } catch {}
  } else if (!on && vigia != null) {
    try { navigator.geolocation.clearWatch(vigia); } catch {} vigia = null;
    vivoEn.forEach(t => api.actualizarSeg(t, { vivo: null }).catch(() => {})); vivoEn = new Set();
  }
}
// Mensajes de los clientes: el chofer escucha los de los paquetes que tiene.
const chats = {};
const RAPIDAS = { hoy: 'Lo recibo hoy', manana: 'Mejor mañana' };
export const RECIBI = 'Lo recibí';
export const confirmoCliente = l => (l || []).some(m => m.de === 'cliente' && m.txt === RECIBI);
function escucharChats(lista) {
  const porTok = {}; lista.filter(p => p.seg).forEach(p => { porTok[p.seg] = p.id; });
  Object.keys(chats).forEach(t => { if (!porTok[t]) { try { chats[t].off(); } catch {} delete chats[t]; } });
  Object.keys(porTok).forEach(t => {
    if (chats[t]) return;
    const c = chats[t] = { lista: [], primera: true, nl: 0, off: () => {} };
    c.off = api.escucharMensajes(t, l => {
      if (!chats[t]) return;
      const nuevo = !c.primera && l.length > c.lista.length && l[l.length - 1].de === 'cliente';
      c.lista = l; c.primera = false;
      const p = todos()[porTok[t]];
      // "Lo recibo hoy" / "Mejor mañana" tocados en la página del cliente se anotan solos.
      const ult = l.filter(m => m.de === 'cliente').pop();
      if (p && ult && maneja() && tenedor(p) === yo()) {
        const r = ult.txt === RAPIDAS.hoy ? 'hoy' : ult.txt === RAPIDAS.manana ? 'manana' : '';
        const cf = p.confirmacion || {};
        if (r && cf.respuesta !== r && tsMs(ult.t) > (cf.t || 0)) {
          api.actualizar(p.id, { confirmacion: { enviada: cf.enviada || null, respuesta: r, t: tsMs(ult.t) } }).catch(() => {});
          seg(p, { hitos: { respuesta: r } });
        }
      }
      if (nuevo) pitido();
      const nl = p ? sinLeer(p) : 0, abierto = ruta().v === 'paquete' && ruta().id === porTok[t];
      if (nl !== c.nl || abierto) { c.nl = nl; pintar(); }
    }, () => {});
  });
}
const visto = tok => { try { return +localStorage.getItem('visto:' + tok) || 0; } catch { return 0; } };
// Se guarda la hora del servidor del último mensaje leído, no la del celular (puede estar adelantada).
const marcarVisto = tok => { const l = (chats[tok] || {}).lista || []; const t = l.length ? tsMs(l[l.length - 1].t) : 0; try { if (t > visto(tok)) localStorage.setItem('visto:' + tok, String(t)); } catch {} if (chats[tok]) chats[tok].nl = 0; };
function sinLeer(p) {
  const c = p.seg && chats[p.seg]; if (!c) return 0;
  const v = visto(p.seg);
  return c.lista.filter(m => m.de === 'cliente' && tsMs(m.t) > v).length;
}
function bloqueChat(p) {
  if (!p.seg) return '';
  const l = (chats[p.seg] || {}).lista || [];
  return `<div class="card"><h2>Mensajes con ${esc(primerNombre(p.destinatario))}</h2>
    ${l.length ? l.map(m => `<div class="burbuja ${m.de === 'cliente' ? 'ella' : 'yo'}"><span class="small mute">${m.de === 'cliente' ? 'Cliente' : esc(m.quien || 'Chofer')} · ${esc(horaMsg(tsMs(m.t)))}</span><br>${esc(m.txt)}</div>`).join('') : '<p class="small mute">Todavía no hay mensajes. El cliente te puede escribir desde su página de seguimiento.</p>'}
    <form id="fmsg" class="row" style="margin-top:8px;flex-wrap:nowrap"><input id="mtxt" maxlength="300" placeholder="Escribile al cliente" autocomplete="off" aria-label="Mensaje al cliente"><button type="submit">Enviar</button></form>
    <p class="small mute" style="margin-top:6px">Lo ve en su página de seguimiento si la tiene abierta. Si es urgente, usá WhatsApp.</p></div>`;
}
const horaMsg = t => (diaDe(t) === hoy() ? '' : fecha(t) + ' ') + hora(t);
// Cada mensaje tiene un número fijo (c0, c1… del cliente; r0, r1… del chofer): las reglas ponen un tope y nadie puede pisar otro.
async function mandarMensaje(tok, de, txt, quien, lista) {
  const pre = de === 'cliente' ? 'c' : 'r';
  let n = (lista || []).filter(m => String(m.id).startsWith(pre)).length;
  for (let i = 0; i < 4; i++, n++) {
    try { await api.enviarMensaje(tok, pre + n, de, txt, quien); return true; } catch (e) { if (i === 3) throw e; }
  }
}
function enlazarChat(p) {
  const f = $('fmsg'); if (!f || !p.seg) return;
  marcarVisto(p.seg);
  f.onsubmit = async ev => {
    ev.preventDefault(); const txt = $('mtxt').value.trim(); if (!txt) return;
    const bt = f.querySelector('button'); bt.disabled = true;
    try { await mandarMensaje(p.seg, 'chofer', txt, primerNombre(yo()), (chats[p.seg] || {}).lista); $('mtxt').value = ''; } catch {}
    bt.disabled = false;
  };
}

// ---------- vistas ----------
let guardandoLote = false;
function vistaRuta(app) {
  const me = yo(), lote = leerLote();
  const tengo = Object.values(todos()).filter(p => tenedor(p) === me).sort((a, b) => a.retirado.t - b.retirado.t);
  const mios = tengo.filter(p => !p.devolucion), aDevolver = tengo.filter(p => p.devolucion);
  const hoyL = ordenarMios(mios.filter(p => !otroDia(p))), manana = mios.filter(p => otroDia(p));
  const asignados = Object.values(paq).filter(p => !p.retirado && p.asignado && p.asignado.email === usuario.email);
  const faltan = asignados.filter(p => !lote.ids.includes(p.id));
  const orden = leerOrden(), pos = {}; orden.ids.forEach((id, i) => { pos[id] = i + 1; });
  escucharChats(tengo);
  vigilarPos(!!orden.rid && hoyL.length > 0);
  const hechos = Object.values(paq).filter(p => p.entregado && p.entregado.email === usuario.email && diaDe(p.entregado.t) === hoy()).length;
  const ids = lote.ids.filter(id => { const p = todos()[id]; return !p || (!p.entregado && tenedor(p) !== me); });
  const tipo = id => { const p = todos()[id]; if (!p) return ''; const h = tenedor(p); return !p.retirado ? 'para retirar' : h === 'Depósito' ? 'lo tomás del depósito' : 'lo tomás de ' + h; };
  const conMsg = tengo.filter(p => sinLeer(p));
  const prox = hoyL.find(p => orden.ids.includes(p.id)) || hoyL[0];
  const fila = p => `<div class="row sp pk"><span>${pos[p.id] ? `<b>${pos[p.id]}.</b> ` : '<b>Nuevo</b> · '}${esc(p.destinatario)} <span class="small mute">· ${esc(p.direccion)}, ${esc(p.barrio)}${p.lat != null && !esExacta(p) ? ' · aprox.' : ''}${p.lat == null ? ' · sin ubicar' : ''}${ultimoIntento(p) ? ' · reintento' : ''}${resp(p) ? ' · ' + esc(resp(p)) : ''}</span></span><a class="btn" href="#p/${esc(p.id)}/a">Abrir</a></div>`;
  app.innerHTML = `<div class="phone">
    <h1>Mi ruta</h1>
    <p class="mute">${hoyL.length} para hoy${manana.length ? ' · ' + manana.length + ' para otro día' : ''} · ${hechos} entregados hoy</p>
    ${conMsg.map(p => `<a class="btn main" style="width:100%;margin-top:8px" href="#p/${esc(p.id)}/a">Mensaje de ${esc(primerNombre(p.destinatario))}${pos[p.id] ? ' (parada ' + pos[p.id] + ')' : ''} · Abrir</a>`).join('')}
    ${prox ? `<div class="card prox"><p class="small mute" style="margin:0">Próxima parada${pos[prox.id] ? ' · ' + pos[prox.id] : ''}</p>
      <h2 style="margin:4px 0">${esc(prox.destinatario)}</h2><p style="margin:0">${esc(prox.direccion)}, ${esc(prox.barrio)}${prox.entre ? '<br><span class="mute">entre ' + esc(prox.entre) + '</span>' : ''}</p>
      ${prox.notas ? `<p class="note small" style="margin-top:8px">${esc(prox.notas)}</p>` : ''}${ultimoIntento(prox) ? `<p class="small resp m">Reintento · antes: ${esc(MOTIVOS[ultimoIntento(prox).motivo] || '')}</p>` : ''}
      <a class="btn main big" style="margin-top:10px" href="#p/${esc(prox.id)}/a">Abrir para entregar</a></div>` : ''}
    ${bloqueRecorrido(hoyL, orden)}
    <div class="card"><h2>Retiro</h2>
      ${lote.on ? `<p class="note small">Retiro en curso: escaneá cada etiqueta. También sirve la cámara del celular, cada QR se suma solo.</p>
        ${asignados.length ? `<p class="small"><b>Escaneados ${asignados.length - faltan.length} de ${asignados.length} asignados.</b>${faltan.length ? ' Faltan:' : ''}</p>${faltan.slice(0, 30).map(p => `<div class="small mute">${esc(p.codigo)} · ${esc(p.destinatario)} · ${esc(p.vendedor)}</div>`).join('')}${faltan.length > 30 ? `<p class="small mute">Y ${faltan.length - 30} más.</p>` : ''}` : ''}
        <button class="main big" id="seguir" style="margin-top:8px">Escanear etiquetas</button>`
      : `<p class="small mute">Escaneá todas las etiquetas del retiro y confirmalas juntas con un solo toque.</p>
        ${asignados.length ? `<p class="small">Te asignaron <b>${asignados.length}</b> para retirar${[...new Set(asignados.map(p => p.vendedor))].length < 4 ? ' en ' + esc([...new Set(asignados.map(p => p.vendedor))].join(', ')) : ''}.</p>` : ''}
        <button class="main big" id="empezar">Empezar retiro</button>`}
      <p id="rmsg" class="small ${msgOk ? 'ok' : 'err'}" style="min-height:1.5em;margin:8px 0 0" aria-live="polite">${esc(msgRuta)}</p>
      ${ids.length ? `<details ${ids.length <= 10 ? 'open' : ''}><summary class="small">En la lista: ${ids.length}</summary>${ids.map(id => `<div class="row sp pk"><span><b>${esc(id)}</b> <span class="small mute">${esc((todos()[id] || {}).barrio || '')} · ${esc(tipo(id))}</span></span><button data-quitar="${esc(id)}">Quitar</button></div>`).join('')}</details>
        ${faltan.length && lote.on ? `<p class="small warn" style="margin-top:8px">Todavía faltan ${faltan.length} de los asignados. Si no están en el local, confirmá igual.</p>` : ''}
        <button class="main big" id="todos" style="margin-top:10px" ${guardandoLote ? 'disabled' : ''}>${guardandoLote ? 'Guardando…' : 'Retiré todos (' + ids.length + ')'}</button>` : ''}
      ${lote.on ? '<button id="cancelar" style="margin-top:8px;width:100%">Cancelar retiro</button>' : ''}
    </div>
    <div class="card"><h2>Entregar o abrir un paquete</h2>
      <button class="big" id="abrirqr">Escanear un paquete</button>
      <form id="fcod" class="row" style="margin-top:10px;align-items:end">
        <div style="flex:1 1 150px"><label for="cod" style="margin-top:0">O escribí el código</label><input id="cod" placeholder="ENV-XXXXXX" autocomplete="off" autocapitalize="characters"></div>
        <button type="submit">Abrir</button></form>
    </div>
    ${hoyL.length ? `<div class="card"><h2>Para hoy (${hoyL.length})</h2>${hoyL.map(fila).join('')}</div>` : '<div class="card"><p class="mute">No tenés paquetes para entregar hoy.</p></div>'}
    ${manana.length ? `<details class="card"><summary>Para otro día (${manana.length})</summary>${manana.map(p => `<div class="row sp pk"><span>${esc(p.destinatario)} <span class="small mute">· ${esc(p.barrio)} · ${esc(otroDia(p))}</span></span><button data-reint="${esc(p.id)}">Reintentar hoy</button></div>`).join('')}</details>` : ''}
    ${aDevolver.length ? `<div class="card"><h2>Para devolver (${aDevolver.length})</h2>${aDevolver.map(p => `<div class="row sp pk"><span><b>${esc(p.codigo)}</b> <span class="small mute">a ${esc(p.vendedor)} · ${esc(MOTIVOS[(ultimoIntento(p) || {}).motivo] || '')}</span></span><a class="btn" href="#p/${esc(p.id)}/a">Abrir</a></div>`).join('')}</div>` : ''}
  </div>`;
  enlazarRecorrido(app, hoyL);
  app.querySelectorAll('[data-reint]').forEach(b => b.onclick = () => { const r = reintentarHoy(); r.add(b.dataset.reint); try { localStorage.setItem(claveReint(), JSON.stringify([...r])); } catch {} msgRuta = 'Sumado para hoy: reordená el recorrido.'; msgOk = true; render(); });
  const decir = (t, ok) => { msgRuta = t; msgOk = ok; const m = $('rmsg'); if (m) { m.textContent = t; m.className = 'small ' + (ok ? 'ok' : 'err'); } };
  const sumar = async (id, avisar) => {
    const p = await buscar(id);
    if (!p) return avisar(id + ' no está cargado.', false);
    if (p.entregado) return avisar(id + ' ya está entregado.', false);
    if (p.devolucion && p.devolucion.hecha) return avisar(id + ' ya se devolvió al vendedor.', false);
    if (tenedor(p) === me) return avisar(id + ' ya lo tenés vos.', false);
    const l = leerLote();
    if (l.ids.includes(id)) return avisar(id + ' ya está en la lista.', false);
    l.ids.push(id); l.on = true; guardarLote(l);
    const asig = Object.values(paq).filter(x => !x.retirado && x.asignado && x.asignado.email === usuario.email);
    avisar('Sumado ' + id + '. Van ' + l.ids.length + (asig.length ? ' · faltan ' + asig.filter(x => !l.ids.includes(x.id)).length + ' asignados' : '') + '.', true);
  };
  const escanearLote = () => abrirEscaner({ titulo: 'Retiro: escaneá cada etiqueta', boton: 'Listo', alLeer: id => sumar(id, (t, ok) => { escaneando && escaneando.decir(t, ok); msgRuta = t; msgOk = ok; }) });
  const be = $('empezar'); if (be) be.onclick = () => { const l = leerLote(); l.on = true; guardarLote(l); msgRuta = ''; escanearLote(); };
  const bs = $('seguir'); if (bs) bs.onclick = escanearLote;
  const bc = $('cancelar'); if (bc) bc.onclick = () => { guardarLote({ on: false, ids: [] }); msgRuta = ''; render(); };
  app.querySelectorAll('[data-quitar]').forEach(b => b.onclick = () => { const l = leerLote(); l.ids = l.ids.filter(x => x !== b.dataset.quitar); guardarLote(l); render(); });
  $('abrirqr').onclick = () => abrirEscaner({ titulo: 'Escaneá el QR del paquete', alLeer: (id, d, cerrar) => { cerrar(); ir('p/' + id + '/a'); } });
  $('fcod').onsubmit = ev => { ev.preventDefault(); const id = codigoDe($('cod').value) || codigoDe('ENV-' + $('cod').value); if (!id) return decir('Escribí un código como ENV-K3P7RA.', false); ir('p/' + id + '/a'); };
  const bt = $('todos');
  if (bt) bt.onclick = async () => {
    if (guardandoLote) return;
    guardandoLote = true; bt.disabled = true; bt.textContent = 'Guardando…';
    const pos = await ubicarRapido(); let ok = 0; const quedan = [];
    const lista = [];
    for (const id of ids) { const p = await buscar(id); if (p && !p.entregado && !(p.devolucion && p.devolucion.hecha) && tenedor(p) !== me) lista.push(p); else if (!p) quedan.push(id); }
    for (let i = 0; i < lista.length; i += 25) {
      const r = await Promise.allSettled(lista.slice(i, i + 25).map(p => retirar(p, pos)));
      r.forEach((x, k) => { if (x.status === 'fulfilled') ok++; else quedan.push(lista[i + k].id); });
    }
    guardandoLote = false;
    guardarLote({ on: quedan.length > 0, ids: quedan });
    msgOk = !quedan.length;
    msgRuta = 'Registrados ' + ok + ' paquetes' + (pos ? ' con tu ubicación' : '') + '.' + (quedan.length ? ' ' + quedan.length + ' no se pudieron guardar; probá de nuevo.' : ' Ahora ordená el recorrido y preguntales a los clientes si reciben hoy.');
    render();
  };
}

async function vistaPaquete(app, id, directo) {
  let p = todos()[id];
  if (!p) {
    app.innerHTML = '<p class="mute">Buscando el envío…</p>';
    p = await buscar(id);
    if (ruta().v !== 'paquete' || ruta().id !== id) return;
    if (!p) { app.innerHTML = `<div class="phone card"><h2>No encontramos ${esc(id)}</h2><p class="mute">Revisá el código o volvé a <a href="#inicio">inicio</a>.</p></div>`; return; }
  }
  const me = yo(), h = tenedor(p), mio = h === me, [k, t] = estado(p);
  // Retiro en curso y escaneado con la cámara del celular: se suma solo a la lista.
  if (maneja() && !directo && !p.entregado && !(p.devolucion && p.devolucion.hecha) && !mio) {
    const l = leerLote();
    if (l.on) {
      if (!l.ids.includes(id)) { l.ids.push(id); guardarLote(l); pitido(); }
      msgRuta = 'Sumado ' + id + '. Van ' + l.ids.length + '.'; msgOk = true;
      return ir('ruta');
    }
  }
  const info = `<p class="small mute">${esc(p.codigo)} · ${esc(p.zona || '')} · creado ${esc(fecha(p.creado))}</p>
    <h1>${esc(p.destinatario)}</h1>
    <p>${esc(p.direccion)}, ${esc(p.barrio)}${p.entre ? '<br><span class="mute">entre ' + esc(p.entre) + '</span>' : ''}</p>
    <p class="small mute">Vende ${esc(p.vendedor)}${p.pedido ? ' · pedido ' + esc(p.pedido) : ''} · ${esc(p.bultos || 1)} bulto${(p.bultos || 1) > 1 ? 's' : ''}</p>
    ${p.notas ? `<p class="note small">${esc(p.notas)}</p>` : ''}
    <div class="row"><span class="pill ${k}">${t}</span>${h ? `<span class="small">Lo tiene: <b>${esc(h)}</b></span>` : ''}</div>`;
  const bloqueLink = p.seg ? `<div class="card"><h2>Seguimiento para el cliente</h2><p class="small mute">Mandale este link: ve el estado, el mapa cuando el chofer está cerca y le puede escribir.</p>
      <div class="row"><button id="bcopia">Copiar link</button><a class="btn" target="_blank" rel="noopener" href="${esc(linkSeg(p))}">Ver como cliente</a>${telWa(p.tel) ? `<a class="btn" target="_blank" rel="noopener" href="${esc('https://wa.me/' + telWa(p.tel) + '?text=' + encodeURIComponent('Hola ' + primerNombre(p.destinatario) + ', tu envío de ' + p.vendedor + ' ya está en camino con ' + NEGOCIO + '. Podés seguirlo acá: ' + linkSeg(p)))}">Mandar por WhatsApp</a>` : ''}</div><p id="bcmsg" class="small ok" style="margin:6px 0 0"></p></div>` : '';
  const copiar = () => { const b = $('bcopia'); if (b) b.onclick = async () => { try { await navigator.clipboard.writeText(linkSeg(p)); $('bcmsg').textContent = 'Copiado.'; } catch { $('bcmsg').textContent = linkSeg(p); } }; };
  if (!maneja()) {
    app.innerHTML = `<div class="phone"><div class="card">${info}<p class="small mute" style="margin-top:12px">${historia(p)}</p></div>${p.entregado ? '' : bloqueLink}</div>`;
    copiar();
    return;
  }
  escucharChats(Object.values(todos()).filter(x => tenedor(x) === me && x.id !== p.id).concat(mio || esAdmin() ? [p] : []));
  app.innerHTML = `<div class="phone">${info}
    <div class="card">
      ${!p.retirado ? '<button class="main big" id="bret">Retiré</button>' : ''}
      ${p.entregado ? `<p class="ok">Entregado ${esc(hora(p.entregado.t))} por ${esc(p.entregado.chofer)}</p>` : ''}
      ${p.devolucion && p.devolucion.hecha ? `<p class="ok">Devuelto a ${esc(p.vendedor)} ${esc(fecha(p.devolucion.hecha.t))} ${esc(hora(p.devolucion.hecha.t))}</p>` : ''}
      ${p.retirado && !p.entregado && !mio && !(p.devolucion && p.devolucion.hecha) ? `<p>${h === 'Depósito' ? 'Está en el depósito.' : 'Lo tiene ' + esc(h) + '.'}</p><button class="main big" id="btomo">Lo tomo yo</button>` : ''}
      ${mio && p.devolucion ? `<p class="note small">Para devolver a <b>${esc(p.vendedor)}</b>${ultimoIntento(p) ? ': ' + esc(MOTIVOS[ultimoIntento(p).motivo] || '') : ''}.</p><button class="main big" id="bdev">Devolví al vendedor</button><button style="width:100%;margin-top:8px" id="bent">Al final lo entregué al cliente</button>` : ''}
      ${mio && !p.devolucion ? `<button class="main big" id="bent">Entregué</button>
        <button style="width:100%;margin-top:8px" id="bfal" aria-expanded="false">No pude entregar</button>
        <form id="ffal" class="card" hidden style="margin-top:10px">
          <fieldset style="border:0;padding:0;margin:0"><legend class="small mute">¿Qué pasó?</legend>
          ${Object.entries(MOTIVOS).map(([k, v], i) => `<label style="display:flex;gap:10px;align-items:center;color:var(--ink);font-size:16px;min-height:44px;margin:0"><input type="radio" name="motivo" value="${k}" ${i ? '' : 'checked'} style="width:auto;min-height:0">${esc(v)}</label>`).join('')}</fieldset>
          <label for="fnota">Nota (opcional)</label><input id="fnota" placeholder="Ej.: timbre roto, vuelve a las 18" autocomplete="off">
          <p class="small mute" style="margin-top:8px">${(p.intentos || []).length + 1 >= MAX_INTENTOS ? 'Es el ' + ((p.intentos || []).length + 1) + '° intento: pasa a devolución al vendedor.' : 'Queda para reintentar. Si lo rechazó, pasa directo a devolución.'}</p>
          <button class="main" type="submit" style="width:100%;margin-top:8px">Guardar</button></form>
        <button style="width:100%;margin-top:8px" id="bdep">Dejar en depósito</button>` : ''}
      <div id="avisofal"></div>
      <p id="perr" class="err small" style="margin-top:8px"></p>
      ${mio && !p.devolucion ? bloqueCliente(p) : ''}
      ${mio ? `<a class="btn" style="width:100%;margin-top:10px" target="_blank" rel="noopener" href="${esc(linkMapa(p))}">Cómo llegar</a>` : ''}
    </div>
    ${(mio || esAdmin()) && !p.entregado && !(p.devolucion && p.devolucion.hecha) ? bloqueChat(p) : ''}
    ${esAdmin() && !p.entregado ? bloqueLink : ''}
    <p class="small mute" style="margin-top:12px">${historia(p)}</p>
    ${esAdmin() && !p.entregado ? `<details class="card"><summary>Corregir dirección o teléfono</summary>
      <form id="fcor"><label for="cdir">Dirección</label><input id="cdir" value="${esc(p.direccion)}" required autocomplete="off">
        <label for="centre">Entre calles</label><input id="centre" value="${esc(p.entre || '')}" autocomplete="off">
        <label for="cbar">Barrio</label><input id="cbar" value="${esc(p.barrio)}" required autocomplete="off">
        <label for="ccp">Código postal</label><input id="ccp" value="${esc(p.cp || '')}" autocomplete="off">
        <label for="ctel">WhatsApp del cliente</label><input id="ctel" value="${esc(p.tel || '')}" inputmode="tel" autocomplete="off">
        ${p.devolucion && !p.devolucion.hecha ? '<label style="display:flex;gap:10px;align-items:center;color:var(--ink);margin-top:10px"><input type="checkbox" id="creint" style="width:auto;min-height:0" checked>Sacarlo de devolución y volver a intentar la entrega</label>' : ''}
        <button class="main" type="submit" style="width:100%;margin-top:10px">Guardar cambios</button><p id="cmsg2" class="small" style="margin-top:6px"></p></form></details>` : ''}
    <p class="small mute">Cada botón guarda la hora y dónde estás. <a href="#ruta">Mi ruta</a></p></div>`;
  enlazarCliente(app);
  enlazarChat(p); copiar();
  const fallo = e => { $('perr').textContent = 'No se pudo guardar. Revisá la señal y probá de nuevo.' + (e && e.code === 'permission-denied' ? ' (Sin permiso)' : ''); };
  const accion = (btn, fn) => async () => { btn.disabled = true; try { await fn(); } catch (e) { btn.disabled = false; fallo(e); } };
  const b1 = $('bret'); if (b1) b1.onclick = accion(b1, async () => { const pos = await ubicarRapido(); const u = await retirar(p, pos); compartirPos(pos); ofrecerDeshacer('Retirado ' + id, u); });
  const b2 = $('btomo'); if (b2) b2.onclick = accion(b2, async () => { const u = await retirar(p, await ubicarRapido()); ofrecerDeshacer('Ahora lo tenés vos', u); });
  const b3 = $('bent'); if (b3) b3.onclick = accion(b3, async () => {
    const te = Date.now(), pos = await ubicarRapido();
    // El seguimiento del cliente y el recorrido se actualizan a la vez, sin esperar la respuesta del servidor.
    const w = api.actualizar(id, { entregado: { t: te, chofer: me, email: usuario.email, pos } });
    seg(p, { hitos: { entregado: te }, ...finSeg(p) }); marcarRecorrido(p); compartirPos(pos, true);
    await w;
    ofrecerDeshacer('Entregado ' + id, () => { seg(p, { hitos: { entregado: null }, destino: destinoDe(p) }); marcarRecorrido(p, true); return api.actualizar(id, { entregado: null }); });
    if (mio && ruta().v === 'paquete') ir('ruta');
  });
  const bf = $('bfal'); if (bf) bf.onclick = () => { const f = $('ffal'); f.hidden = !f.hidden; bf.setAttribute('aria-expanded', String(!f.hidden)); };
  const ff = $('ffal'); if (ff) ff.onsubmit = async ev => {
    ev.preventDefault();
    const bt = ff.querySelector('button[type=submit]'); bt.disabled = true;
    const sel = ff.querySelector('input[name=motivo]:checked'), motivo = sel ? sel.value : 'otro', nota = ($('fnota').value || '').trim();
    const intento = { t: Date.now(), chofer: me, email: usuario.email, motivo, nota, pos: await ubicarRapido() };
    const n = (p.intentos || []).length + 1, devolver = motivo === 'rechazado' || n >= MAX_INTENTOS;
    const previos = p.intentos || [];
    try {
      const w = api.agregarIntento(id, intento, devolver ? { devolucion: { t: intento.t, motivo, hecha: null } } : {});
      seg(p, { hitos: { intento: { t: intento.t, motivo: MOTIVOS[motivo] || motivo, n }, ...(devolver ? { devolucion: intento.t } : {}) }, vivo: null }); marcarRecorrido(p); compartirPos(intento.pos, true);
      await w;
      const ia = previos.length ? previos[previos.length - 1] : null;
      ofrecerDeshacer(devolver ? 'Pasó a devolución' : 'Intento guardado', () => { seg(p, { hitos: { intento: ia ? { t: ia.t, motivo: MOTIVOS[ia.motivo] || ia.motivo, n: previos.length } : null, devolucion: null } }); marcarRecorrido(p, true); return api.actualizar(id, { intentos: previos, devolucion: null }); });
      if (['ausente', 'no_atiende', 'direccion'].includes(motivo)) avisoFallo(p, motivo, devolver);
      const vr = $('avisofal'); if (vr) vr.innerHTML += '<a class="btn big" style="margin-top:8px" href="#ruta">Volver a Mi ruta</a>';
    } catch (e) { bt.disabled = false; fallo(e); }
  };
  const bd = $('bdev'); if (bd) bd.onclick = accion(bd, async () => {
    const dv = p.devolucion || {};
    const td = Date.now();
    const w = api.actualizar(id, { devolucion: { ...dv, hecha: { t: td, chofer: me, email: usuario.email, pos: await ubicarRapido() } } });
    seg(p, { hitos: { devuelto: td }, ...finSeg(p) });
    await w;
    ofrecerDeshacer('Devuelto a ' + p.vendedor, () => { seg(p, { hitos: { devuelto: null }, destino: destinoDe(p) }); return api.actualizar(id, { devolucion: { ...dv, hecha: null } }); });
  });
  const fc = $('fcor'); if (fc) fc.onsubmit = async ev => {
    ev.preventDefault();
    const d = { direccion: $('cdir').value.trim(), entre: $('centre').value.trim(), barrio: $('cbar').value.trim(), cp: $('ccp').value.trim().toUpperCase(), tel: $('ctel').value.trim() };
    const ri = $('creint'); if (ri && ri.checked) d.devolucion = null;
    if (d.direccion !== p.direccion || d.barrio !== p.barrio) {
      $('cmsg2').className = 'small'; $('cmsg2').textContent = 'Ubicando la dirección nueva…';
      const [c] = await geocodificar([d]).catch(() => [null]);
      Object.assign(d, c ? { lat: c.lat, lng: c.lng, geo: c.fuente } : { lat: null, lng: null, geo: null });
    }
    try {
      await api.actualizar(id, d);
      const sd = { barrio: d.barrio };
      if ('lat' in d) sd.destino = d.lat != null ? { lat: +d.lat.toFixed(4), lng: +d.lng.toFixed(4) } : null;
      if (ri && ri.checked) sd.hitos = { devolucion: null, intento: null };
      seg(p, sd);
      $('cmsg2').className = 'small ok'; $('cmsg2').textContent = 'Guardado.' + (d.lat === null ? ' No pude ubicarla en el mapa: el recorrido la pone al final.' : ''); }
    catch (e) { $('cmsg2').className = 'small err'; $('cmsg2').textContent = 'No se pudo guardar: ' + (e.message || e); }
  };
  const b4 = $('bdep'); if (b4) b4.onclick = accion(b4, async () => {
    const previos = p.pases || [];
    const td = Date.now();
    await api.agregarPase(id, { t: td, tipo: 'deposito', de: me, a: 'Depósito', email: usuario.email, pos: await ubicarRapido() });
    seg(p, { hitos: { deposito: td }, chofer: '', rec: '', vivo: null }); marcarRecorrido(p);
    ofrecerDeshacer('Dejado en depósito', () => { seg(p, { hitos: { deposito: null }, chofer: primerNombre(me) }); return api.actualizar(id, { pases: previos }); });
  });
}

function filaPaquete(x, botones) {
  const [k, t] = estado(x), h = tenedor(x);
  return `<div class="pk">
    <div class="row sp"><b>${esc(x.codigo)}</b><span class="pill ${k}">${t}</span></div>
    <div class="small">${esc(x.destinatario)} · ${esc(x.direccion)}, ${esc(x.barrio)}</div>
    <div class="small mute">${esc(x.vendedor)} · ${historia(x)}</div>
    ${h ? `<div class="small">Lo tiene: <b>${esc(h)}</b></div>` : x.asignado && !x.retirado ? `<div class="small">Asignado a <b>${esc(x.asignado.nombre)}</b></div>` : ''}
    ${x.lat == null && !x.entregado ? '<div class="small warn">Sin ubicar en el mapa</div>' : ''}
    ${x.confirmacion && !x.entregado ? `<div class="small resp ${x.confirmacion.respuesta === 'manana' ? 'm' : ''}">${esc(resp(x))}</div>` : ''}
    ${botones || ''}</div>`;
}
const contar = lista => {
  const n = { sin: 0, cam: 0, rei: 0, dev: 0, ent: 0 };
  lista.forEach(x => {
    const e = estado(x)[1];
    if (x.entregado) { if (diaDe(x.entregado.t) === hoy()) n.ent++; }
    else if (x.devolucion && x.devolucion.hecha) {}
    else if (x.devolucion) n.dev++;
    else if (e.startsWith('Reintentar')) n.rei++;
    else if (x.retirado) n.cam++; else n.sin++;
  });
  const c = (v, t, cl) => `<div><b class="${v && cl ? cl : ''}">${v}</b><span class="small mute">${t}</span></div>`;
  return `<div class="nums">${c(n.sin, 'Sin retirar')}${c(n.cam, 'En camino')}${c(n.rei, 'A reintentar', 'warn')}${c(n.dev, 'Para devolver', 'warn')}${c(n.ent, 'Entregados hoy')}</div>`;
};
const prioridad = x => { const e = estado(x)[1]; return e === 'Para devolver' ? 0 : e.startsWith('Reintentar') ? 1 : x.entregado || (x.devolucion && x.devolucion.hecha) ? 3 : 2; };

function vistaPanel(app) {
  const filtro = (vistaPanel.f || '').toLowerCase();
  const lista = Object.values(paq).sort((a, b) => (prioridad(a) - prioridad(b)) || ((b.creado || 0) - (a.creado || 0)));
  const vis = lista.filter(x => !filtro || [x.codigo, x.destinatario, x.direccion, x.barrio, x.vendedor].join(' ').toLowerCase().includes(filtro));
  const sinMapa = lista.filter(x => x.lat == null && !x.entregado && !(x.devolucion && x.devolucion.hecha)).length;
  const vends = [...new Set(lista.map(x => x.vendedor).filter(Boolean).concat(usuarios.filter(u => u.rol === 'vendedor').map(u => u.vendedor)))].sort();
  app.innerHTML = `<h1>Panel</h1>
    ${error ? `<p class="err small">${esc(error)}</p>` : ''}
    ${contar(lista)}
    ${vends.length ? `<p class="small" style="margin-top:10px">Ver como vendedor: ${vends.map(v => `<a href="#vend/${encodeURIComponent(v)}">${esc(v)}</a>`).join(' · ')}</p>` : ''}
    <div class="grid two" style="margin-top:14px">
      <form class="card" id="fnuevo"><h2>Nuevo paquete</h2>
        <label for="nd">Destinatario</label><input id="nd" required autocomplete="off">
        <label for="ndir">Dirección</label><input id="ndir" required autocomplete="off">
        <label for="nentre">Entre calles</label><input id="nentre" autocomplete="off">
        <div class="row" style="align-items:end">
          <div style="flex:2 1 160px"><label for="nbar">Barrio o localidad</label><input id="nbar" required autocomplete="off"></div>
          <div style="flex:1 1 100px"><label for="ncp">Código postal</label><input id="ncp" autocomplete="off" placeholder="B1646"></div>
        </div>
        <label for="ntel">WhatsApp del cliente</label><input id="ntel" inputmode="tel" placeholder="11 2345 6789" autocomplete="off">
        <div class="row" style="align-items:end">
          <div style="flex:2 1 160px"><label for="nven">Vendedor</label><input id="nven" required list="lvend" value="${esc(vistaPanel.ultVend || '')}" autocomplete="off"><datalist id="lvend">${vends.map(v => `<option value="${esc(v)}">`).join('')}</datalist></div>
          <div style="flex:1 1 80px"><label for="nbul">Bultos</label><input id="nbul" type="number" min="1" max="20" value="1"></div>
          <div style="flex:1 1 120px"><label for="nzona">Zona</label><select id="nzona"><option>CABA · 24 h</option><option>GBA · 48 h</option></select></div>
        </div>
        <p class="small mute" style="margin:12px 0 0">Si no se puede entregar, devolver a (va impreso en la etiqueta):</p>
        <div class="row" style="align-items:end">
          <div style="flex:2 1 160px"><label for="nrdir">Dirección del vendedor</label><input id="nrdir" autocomplete="off" value="${esc((remGuardado(vistaPanel.ultVend) || {}).dir || '')}"></div>
          <div style="flex:1 1 120px"><label for="nrtel">Teléfono del vendedor</label><input id="nrtel" inputmode="tel" autocomplete="off" value="${esc((remGuardado(vistaPanel.ultVend) || {}).tel || '')}"></div>
        </div>
        <button class="main" type="submit" style="margin-top:12px;width:100%">Crear paquete y ver etiqueta</button>
        <p id="nmsg" class="small err" style="margin-top:8px"></p>
      </form>
      <div class="card"><div class="row sp"><h2 style="margin:0">Paquetes de los últimos ${DIAS_VISIBLES} días</h2>${sinMapa ? `<button id="bubicar">Ubicar ${sinMapa} sin mapa</button>` : ''}</div>
        <p class="small" style="margin:8px 0 0"><a href="#cargar">Cargar varios pedidos</a> · <a href="#rutas">Repartir entre choferes</a></p>
        <input id="filtro" placeholder="Buscar por código, nombre, barrio o vendedor" value="${esc(vistaPanel.f || '')}" style="margin:10px 0" aria-label="Buscar paquetes">
        ${vis.map(x => filaPaquete(x, `<div class="row" style="margin-top:6px"><a class="btn" href="#etiqueta/${esc(x.id)}">Etiqueta</a><a class="btn" href="#p/${esc(x.id)}/a">Abrir</a><button class="peligro" data-borrar="${esc(x.id)}">${borrarPend === x.id ? '¿Seguro? Tocá de nuevo' : 'Borrar'}</button></div>`)).join('') || '<p class="mute">No hay paquetes.</p>'}
      </div>
    </div>`;
  $('filtro').oninput = e => { vistaPanel.f = e.target.value; const pos = e.target.selectionStart; render(); const f = $('filtro'); f.focus(); f.setSelectionRange(pos, pos); };
  app.querySelectorAll('[data-borrar]').forEach(b => b.onclick = async () => {
    const id = b.dataset.borrar;
    if (borrarPend !== id) { borrarPend = id; return render(); }
    borrarPend = null; b.disabled = true;
    try { await api.borrarPaquete(id); } catch { b.disabled = false; }
  });
  const nven = $('nven'); if (nven) nven.onchange = () => { const r = remGuardado(nven.value); if (r) { $('nrdir').value = r.dir; $('nrtel').value = r.tel; } };
  $('fnuevo').onsubmit = async ev => {
    ev.preventDefault();
    const bt = ev.target.querySelector('button[type=submit]'); bt.disabled = true; bt.textContent = 'Ubicando la dirección…';
    const v = s => $(s).value.trim();
    const e = { destinatario: v('nd'), direccion: v('ndir'), entre: v('nentre'), barrio: v('nbar'), cp: v('ncp').toUpperCase(), tel: v('ntel'), vendedor: v('nven'), bultos: Math.max(1, parseInt(v('nbul'), 10) || 1), zona: v('nzona') };
    const rem = { dir: v('nrdir'), tel: v('nrtel') };
    if (rem.dir || rem.tel) { e.remitente = rem; remRecordar(e.vendedor, rem); }
    vistaPanel.ultVend = e.vendedor;
    try {
      const [c] = await geocodificar([e]).catch(() => [null]);
      if (c) Object.assign(e, { lat: c.lat, lng: c.lng, geo: c.fuente });
      const x = await armarPaquete(e);
      await api.crearEnvios([x]);
      sueltos[x.paquete.id] = x.paquete; ir('etiqueta/' + x.paquete.id);
    } catch (err) { bt.disabled = false; bt.textContent = 'Crear paquete y ver etiqueta'; $('nmsg').textContent = 'No se pudo crear: ' + (err.message || err); }
  };
  const bu = $('bubicar'); if (bu) bu.onclick = async () => {
    const falta = lista.filter(x => x.lat == null && !x.entregado && !(x.devolucion && x.devolucion.hecha));
    bu.disabled = true;
    const cs = await geocodificar(falta, { avance: (a, b, f) => { bu.textContent = 'Ubicando ' + a + ' de ' + b + (f === 'mapa' ? ' (mapa)' : '') + '…'; } });
    let ok = 0;
    for (let i = 0; i < falta.length; i++) {
      const c = cs[i], x = falta[i]; if (!c) continue; ok++;
      api.actualizar(x.id, { lat: c.lat, lng: c.lng, geo: c.fuente }).catch(() => {});
      if (x.seg) seg(x, { destino: { lat: +c.lat.toFixed(4), lng: +c.lng.toFixed(4) } });
    }
    bu.textContent = 'Ubicados ' + ok + ' de ' + falta.length; 
  };
}

function etiquetaHTML(p) {
  return `<div class="etq">
    <div class="hd"><span>${esc(NEGOCIO.toUpperCase())}</span><span class="zn">${esc(p.zona || '')}</span></div>
    <div class="cod">${esc(p.codigo)}</div>
    <div class="dst"><div class="nom">${esc(p.destinatario)}</div><div class="dir">${esc(p.direccion)}</div><div class="dir">${esc(p.barrio)}${p.cp ? ' · CP ' + esc(p.cp) : ''}</div><div class="reg">${esc(regionDe(p))}</div>
      ${p.entre ? `<div>entre ${esc(p.entre)}</div>` : ''}${p.tel ? `<div class="tel">Tel. ${esc(telVer(p.tel))}</div>` : ''}${p.notas ? `<div class="small"><b>Ojo:</b> ${esc(String(p.notas).slice(0, 90))}</div>` : ''}<div class="small">Vende: ${esc(p.vendedor)}${p.pedido ? ' · pedido ' + esc(p.pedido) : ''} · ${esc(p.bultos || 1)} bulto${(p.bultos || 1) > 1 ? 's' : ''} · ${esc(fecha(p.creado))}</div></div>
    <div class="qrs${p.seg ? '' : ' uno'}"><div class="qr"><b>Rider</b>${qrSvg(BASE() + '#p/' + p.id)}<span>Escaneá al retirar y al entregar</span></div>${p.seg ? `<div class="qr"><b>Cliente</b>${qrSvg(linkSeg(p))}<span>Seguí tu envío y avisá que lo recibiste</span></div>` : ''}</div>
    <div class="dev"><b>Si no se puede entregar, devolver a</b><br>${esc(p.vendedor)}${remDe(p) && remDe(p).dir ? ' · ' + esc(remDe(p).dir) : ''}${remDe(p) && remDe(p).tel ? ' · Tel. ' + esc(telVer(remDe(p).tel)) : ''}</div>
    <div class="ft"><b>Rider</b> · Escaneá tu QR al retirar y al entregar, y tocá el botón. Si no tenés acceso, pedíselo ${esc(CONTACTO_ACCESO)}. Sin batería o sin señal: usá los datos impresos en esta etiqueta.</div>
  </div>`;
}
function vistaEtiqueta(app, id) {
  const p = todos()[id];
  if (!p) { buscar(id).then(x => { if (x && ruta().id === id) render(); }); app.innerHTML = '<p class="mute">Buscando…</p>'; return; }
  hojaA4(false);
  app.innerHTML = `<div class="row noprint" style="justify-content:center;margin-bottom:12px"><button class="main" id="imp">Imprimir</button><a class="btn" href="${esAdmin() ? '#panel' : '#inicio'}">Volver</a></div>${etiquetaHTML(p)}
    ${p.lat == null && !p.retirado ? '<p class="note small noprint" style="max-width:100mm;margin:0 auto 10px">No pudimos ubicar esta dirección en el mapa. Se entrega igual, pero en el recorrido va al final. Si está mal escrita, corregila antes de imprimir.</p>' : ''}
    ${esAdmin() && !p.entregado ? `<form class="card noprint" id="fcomp" style="max-width:100mm;margin:0 auto 10px"><h2>Datos para el chofer sin web</h2>
      <p class="small mute">Van impresos, por si el chofer se queda sin batería o sin señal.</p>
      <label for="ctel">Teléfono del destinatario</label><input id="ctel" inputmode="tel" autocomplete="off" value="${esc(p.tel || '')}">
      <label for="ccpe">Código postal del destinatario</label><input id="ccpe" autocomplete="off" value="${esc(p.cp || '')}">
      <label for="czona">Zona</label><select id="czona">${['CABA · 24 h', 'GBA · 48 h'].map(z => `<option ${p.zona === z ? 'selected' : ''}>${z}</option>`).join('')}</select>
      <label for="crdir">Dirección del vendedor para devolver</label><input id="crdir" autocomplete="off" value="${esc(((remDe(p) || remGuardado(p.vendedor)) || {}).dir || '')}">
      <label for="crtel">Teléfono del vendedor</label><input id="crtel" inputmode="tel" autocomplete="off" value="${esc(((remDe(p) || remGuardado(p.vendedor)) || {}).tel || '')}">
      <button type="submit" style="margin-top:10px;width:100%">Guardar en la etiqueta</button><p id="cmsg" class="small" style="margin-top:6px"></p></form>` : ''}
    <p class="small mute noprint" style="text-align:center">Tamaño 10 × 15 cm. En la ventana de impresión elegí la impresora de etiquetas y escala 100%.</p>`;
  $('imp').onclick = () => window.print();
  const fc = $('fcomp'); if (fc) fc.onsubmit = async ev => {
    ev.preventDefault();
    const v = s => $(s).value.trim(), d = {}, rem = { dir: v('crdir'), tel: v('crtel') };
    if (v('ctel') !== (p.tel || '')) d.tel = v('ctel');
    if (v('ccpe').toUpperCase() !== (p.cp || '')) d.cp = v('ccpe').toUpperCase();
    if (v('czona') && v('czona') !== (p.zona || '')) d.zona = v('czona');
    if (rem.dir !== ((remDe(p) || {}).dir || '') || rem.tel !== ((remDe(p) || {}).tel || '')) { d.remitente = (rem.dir || rem.tel) ? rem : null; remRecordar(p.vendedor, rem); }
    const bt = fc.querySelector('button'); bt.disabled = true;
    try { if (Object.keys(d).length) { await api.actualizar(p.id, d); Object.assign(p, d); } $('cmsg').className = 'small ok'; $('cmsg').textContent = 'Guardado. Ya podés imprimir.'; render(); }
    catch (e) { bt.disabled = false; $('cmsg').className = 'small err'; $('cmsg').textContent = 'No se pudo guardar: ' + (e.message || e); }
  };
  if (!window.qrcode) cargarQRGen().then(render).catch(() => {});
}
function vistaImprimir(app, carga) {
  const sel = carga ? 'carga' : (vistaImprimir.sel || (vistaImprimir.sel = 'hoy'));
  const lista = Object.values(paq).filter(x => !x.retirado && !x.entregado && (sel === 'carga' ? x.carga === carga : sel === 'todos' || x.dia === hoy()))
    .sort((a, b) => ((a.creado || 0) - (b.creado || 0)) || String(a.pedido).localeCompare(String(b.pedido), 'es', { numeric: true }));
  app.innerHTML = `<div class="noprint"><h1>Imprimir etiquetas</h1>
      <div class="row" style="margin-bottom:12px"><select id="isel" aria-label="Qué etiquetas">${carga ? '<option value="carga" selected>Las de esta carga</option>' : ''}<option value="hoy" ${sel === 'hoy' ? 'selected' : ''}>Sin retirar, creadas hoy</option><option value="todos" ${sel === 'todos' ? 'selected' : ''}>Todas las sin retirar</option></select>
      <select id="ihoja" aria-label="Tamaño de hoja"><option value="etq" ${vistaImprimir.hoja !== 'a4' ? 'selected' : ''}>Impresora de etiquetas 10×15</option><option value="a4" ${vistaImprimir.hoja === 'a4' ? 'selected' : ''}>Hoja A4, 4 por hoja</option></select>
      <button class="main" id="imp" ${lista.length ? '' : 'disabled'}>Imprimir ${lista.length}</button></div>
      ${lista.length > 60 ? '<p class="small mute">Son muchas: la vista previa puede tardar unos segundos en armarse.</p>' : ''}</div>
    ${lista.map(etiquetaHTML).join('') || '<p class="mute">No hay etiquetas para imprimir.</p>'}`;
  $('isel').onchange = e => { vistaImprimir.sel = e.target.value; if (e.target.value === 'carga') return; if (carga) ir('imprimir'); else render(); };
  $('ihoja').onchange = e => { vistaImprimir.hoja = e.target.value; hojaA4(e.target.value === 'a4'); };
  hojaA4(vistaImprimir.hoja === 'a4');
  $('imp').onclick = () => window.print();
  if (!window.qrcode) cargarQRGen().then(render).catch(() => {});
}

// A4 con 4 etiquetas por hoja: se cambia el tamaño de página solo mientras se imprime desde acá.
function hojaA4(on) {
  let st = document.getElementById('hojaA4');
  if (!on) { if (st) st.remove(); document.body.classList && document.body.classList.remove('a4'); return; }
  if (!st) { st = document.createElement('style'); st.id = 'hojaA4'; st.textContent = '@media print{@page{size:A4;margin:5mm}main{display:grid;grid-template-columns:100mm 100mm;gap:0;justify-content:center}.etq{height:143mm!important;min-height:0;page-break-after:auto!important;break-after:auto!important;break-inside:avoid;border:1px dashed #999!important}}'; document.head.appendChild(st); }
}
function csvLinks(lista) {
  const c = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const f = ['sep=;', ['Pedido', 'Código', 'Nombre', 'Teléfono', 'Dirección', 'Barrio', 'Link de seguimiento'].map(c).join(';')]
    .concat(lista.map(x => [x.pedido, x.codigo, x.destinatario, x.tel, x.direccion, x.barrio, linkSeg(x)].map(c).join(';')));
  return 'data:text/csv;charset=utf-8,' + encodeURIComponent('\uFEFF' + f.join('\r\n'));
}

function vistaVendedor(app, nombre) {
  const mios = Object.values(paq).filter(x => x.vendedor === nombre).sort((a, b) => (prioridad(a) - prioridad(b)) || ((b.creado || 0) - (a.creado || 0)));
  const activos = mios.filter(x => !x.entregado && !(x.devolucion && x.devolucion.hecha) && x.seg);
  app.innerHTML = `<div class="phone">
    <p class="small mute">${esc(NEGOCIO)} · vendedor</p><h1>Envíos de ${esc(nombre)}</h1>
    ${contar(mios)}
    ${rol() === 'vendedor' ? `<div class="row" style="margin-top:12px"><a class="btn main" href="#cargar">Cargar pedidos</a><a class="btn" href="#imprimir">Imprimir etiquetas</a>${activos.length ? `<a class="btn" download="links-seguimiento.csv" href="${csvLinks(activos)}">Bajar links de seguimiento</a>` : ''}</div>` : ''}
    <div class="card">${mios.map(x => filaPaquete(x, x.seg && !x.entregado ? `<div class="row" style="margin-top:6px">${rol() === 'vendedor' && !x.retirado ? `<a class="btn" href="#etiqueta/${esc(x.id)}">Etiqueta</a>` : ''}<a class="btn" href="#p/${esc(x.id)}">Ver y copiar link</a></div>` : '')).join('') || '<p class="mute">Todavía no hay envíos en los últimos días.</p>'}</div>
    <p class="small mute" style="margin-top:12px">Se actualiza sola cada vez que el chofer toca un botón.${esAdmin() ? ' <a href="#panel">Volver al panel</a>' : ''}</p></div>`;
}

// ---------- carga de pedidos (uno o muchos) ----------
export const guardaId = (vend, pedido) => (String(vend) + '__' + String(pedido).replace(/\//g, '-')).slice(0, 400);
const zonaDe = barrio => esCaba(barrio) ? 'CABA · 24 h' : 'GBA · 48 h';
function vistaCargar(app) {
  const st = vistaCargar.st || (vistaCargar.st = { paso: 'subir' });
  const fijo = rol() === 'vendedor' ? perfil.vendedor : '';
  const vends = [...new Set(Object.values(paq).map(x => x.vendedor).filter(Boolean).concat(usuarios.filter(u => u.rol === 'vendedor').map(u => u.vendedor)))].sort();
  const vend = fijo || st.vendedor || vistaPanel.ultVend || '';
  const yaCargados = () => new Set(Object.values(paq).filter(x => x.pedido).map(x => x.vendedor + '|' + x.pedido).concat([...(st.remotos || [])]));
  const huellas = () => new Map(Object.values(paq).filter(x => !x.pedido).map(x => [huella(x), fecha(x.creado)]));
  const recalcular = () => { st.res = armarEnvios(st.filas, st.mapa, { vendedor: fijo || st.vendedor, yaCargados: yaCargados(), huellas: huellas() }); };
  // Busca en la base los pedidos de la planilla que ya se cargaron alguna vez (aunque sea hace meses).
  const revisarRemotos = async () => {
    const pend = st.res.envios.filter(e => e.pedido);
    if (!pend.length || !api.pedidosCargados) return;
    const ya = await api.pedidosCargados(pend.map(e => guardaId(e.vendedor, e.pedido))).catch(() => new Set());
    st.remotos = new Set(pend.filter(e => ya.has(guardaId(e.vendedor, e.pedido))).map(e => e.vendedor + '|' + e.pedido));
    if (st.remotos.size) recalcular();
  };
  const cabeza = `<h1>Cargar pedidos</h1>${fijo ? `<p class="mute">Como ${esc(fijo)}</p>` : ''}`;

  if (st.paso === 'subir') {
    app.innerHTML = `<div class="phone">${cabeza}
      ${fijo ? '' : `<label for="cven">Vendedor</label><input id="cven" list="lvend2" value="${esc(vend)}" autocomplete="off" placeholder="Nombre del vendedor"><datalist id="lvend2">${vends.map(v => `<option value="${esc(v)}">`).join('')}</datalist>`}
      <div class="card"><h2>Varios pedidos</h2>
        <p class="small mute">Subí la planilla de ventas de tu tienda (Tiendanube, Shopify, WooCommerce) o una de Excel o Google Sheets guardada como CSV. Las columnas se reconocen solas y antes de crear nada te mostramos qué entendimos.</p>
        <label for="carch">Archivo CSV</label><input id="carch" type="file" accept=".csv,.txt,.tsv,text/csv,text/plain">
        <label for="cpeg">O pegá las filas copiadas de la planilla, con la fila de títulos</label><textarea id="cpeg" rows="5" placeholder="Pedido	Nombre	Dirección	Barrio	WhatsApp"></textarea>
        <button class="main big" id="cleer" style="margin-top:10px">Revisar pedidos</button>
        <p class="small" style="margin-top:8px"><a download="planilla-modelo.csv" href="${'data:text/csv;charset=utf-8,' + encodeURIComponent('\uFEFF' + plantillaCSV())}">Bajar planilla modelo</a> · Hasta ${MAX_IMPORT} pedidos por vez.</p>
        <p id="cmsg" class="small err" aria-live="polite">${esc(st.msg || '')}</p></div>
      <div class="card"><h2>Un pedido</h2>
        <form id="cuno"><label for="u1">Nombre de quien recibe</label><input id="u1" required autocomplete="off">
          <label for="u2">Calle y número, piso y depto</label><input id="u2" required autocomplete="off" placeholder="Av. Rivadavia 5000 3B">
          <label for="u3">Barrio o localidad</label><input id="u3" required autocomplete="off">
          <label for="u3cp">Código postal</label><input id="u3cp" autocomplete="off">
          <label for="u4">Entre calles</label><input id="u4" autocomplete="off">
          <label for="u5">WhatsApp</label><input id="u5" inputmode="tel" autocomplete="off" placeholder="11 2345 6789">
          <label for="u6">Indicaciones para el chofer</label><input id="u6" autocomplete="off" placeholder="Timbre roto, dejar en portería">
          <label for="u7">N° de pedido (opcional)</label><input id="u7" autocomplete="off">
          <button class="main" type="submit" style="width:100%;margin-top:12px">Crear y ver etiqueta</button><p id="umsg2" class="small err" style="margin-top:6px"></p></form></div></div>`;
    const cv = $('cven'); if (cv) cv.oninput = () => { st.vendedor = cv.value.trim(); };
    $('cleer').onclick = async () => {
      st.vendedor = fijo || (cv ? cv.value.trim() : '');
      let txt = $('cpeg').value;
      const f = $('carch').files && $('carch').files[0];
      if (f) txt = decodificar(await f.arrayBuffer());
      if (!txt.trim()) { st.msg = 'Elegí un archivo o pegá las filas.'; return render(); }
      if (f && /\.xlsx?$/i.test(f.name)) { st.msg = 'Ese es un archivo de Excel. Guardalo como CSV (Archivo, Guardar como, CSV) o copiá las filas y pegalas acá.'; return render(); }
      let filas = leerCSV(txt);
      filas = filas.slice(buscarEncabezado(filas));
      if (filas.length < 2) { st.msg = 'No encontré filas de pedidos. Fijate que esté la fila de títulos y al menos un pedido.'; return render(); }
      if (filas.length - 1 > MAX_IMPORT * 4) { st.msg = 'Son demasiadas filas de una vez. Partilo en archivos de hasta ' + MAX_IMPORT + ' pedidos.'; return render(); }
      st.filas = filas; st.mapa = mapearColumnas(filas[0]); st.msg = ''; st.remotos = new Set(); recalcular();
      if (!st.vendedor && !('vendedor' in st.mapa)) { st.msg = 'Poné el nombre del vendedor arriba.'; return render(); }
      $('cleer').disabled = true; $('cleer').textContent = 'Revisando…';
      await revisarRemotos();
      st.paso = 'revisar'; render();
    };
    $('cuno').onsubmit = async ev => {
      ev.preventDefault();
      const vv = fijo || (cv ? cv.value.trim() : '');
      if (!vv) { $('umsg2').textContent = 'Poné el nombre del vendedor arriba.'; return; }
      const bt = ev.target.querySelector('button'); bt.disabled = true; bt.textContent = 'Ubicando la dirección…';
      const g = id => $(id).value.trim();
      const e = { destinatario: g('u1'), direccion: g('u2'), barrio: g('u3'), cp: g('u3cp').toUpperCase(), entre: g('u4'), tel: g('u5'), notas: g('u6'), pedido: g('u7').replace(/^#/, ''), vendedor: vv, bultos: 1 };
      if (e.pedido && (yaCargados().has(vv + '|' + e.pedido) || (api.pedidosCargados && (await api.pedidosCargados([guardaId(vv, e.pedido)]).catch(() => new Set())).size))) { bt.disabled = false; bt.textContent = 'Crear y ver etiqueta'; $('umsg2').textContent = 'El pedido ' + e.pedido + ' ya está cargado.'; return; }
      try {
        const [c] = await geocodificar([e]).catch(() => [null]);
        if (c) Object.assign(e, { lat: c.lat, lng: c.lng, geo: c.fuente });
        const x = await armarPaquete(e, { zona: zonaDe(e.barrio) });
        if (e.pedido) x.guarda = guardaId(vv, e.pedido);
        await api.crearEnvios([x]);
        sueltos[x.paquete.id] = x.paquete; ir('etiqueta/' + x.paquete.id);
      } catch (err) { bt.disabled = false; bt.textContent = 'Crear y ver etiqueta'; $('umsg2').textContent = 'No se pudo crear: ' + (err.message || err); }
    };
    return;
  }

  if (st.paso === 'revisar') {
    const r = st.res, enc = st.filas[0], muchos = r.envios.length > MAX_IMPORT;
    const opt = (campo) => `<select data-campo="${campo}" aria-label="${esc(ETIQUETAS[campo])}"><option value="">(no está)</option>${enc.map((h, i) => `<option value="${i}" ${st.mapa[campo] === i ? 'selected' : ''}>${esc(h || 'Columna ' + (i + 1))}</option>`).join('')}</select>`;
    const campos = Object.keys(CAMPOS).filter(c => !(fijo && c === 'vendedor'));
    app.innerHTML = `<div class="phone">${cabeza}
      <div class="nums"><div><b>${r.envios.length}</b><span class="small mute">listos</span></div><div><b class="${r.errores.length ? 'warn' : ''}">${r.errores.length}</b><span class="small mute">con errores</span></div><div><b>${r.avisos.filter(x => x.tipo !== 'junto' && x.tipo !== 'ya').length}</b><span class="small mute">para revisar</span></div></div>
      ${muchos ? `<p class="note small">Son más de ${MAX_IMPORT}: se cargan los primeros ${MAX_IMPORT}. Después volvé a subir la misma planilla y se cargan los que faltan, sin repetir.</p>` : ''}
      ${r.errores.length ? `<div class="card"><h2>No se van a cargar (${r.errores.length})</h2>${r.errores.slice(0, 12).map(e => `<div class="small">Fila ${e.fila}: ${esc(e.txt)}</div>`).join('')}${r.errores.length > 12 ? `<p class="small mute">Y ${r.errores.length - 12} más.</p>` : ''}<a class="btn" style="margin-top:8px" download="pedidos-con-error.csv" href="${'data:text/csv;charset=utf-8,' + encodeURIComponent('\uFEFF' + csvErrores(enc, r.errores))}">Bajar estas filas para corregirlas</a></div>` : ''}
      ${r.avisos.length ? `<div class="card"><h2>Avisos</h2>${agruparAvisos(r.avisos).map(g => `<div class="small pk">${esc(g.txt)}${g.filas.length ? '<br><span class="mute">Fila' + (g.filas.length > 1 ? 's ' : ' ') + g.filas.slice(0, 15).join(', ') + (g.filas.length > 15 ? '…' : '') + '</span>' : ''}</div>`).join('')}</div>` : ''}
      <div class="card"><h2>Así lo entendimos</h2>
        ${r.envios.slice(0, 4).map(e => `<div class="pk small"><b>${esc(e.destinatario)}</b>${e.pedido ? ' · pedido ' + esc(e.pedido) : ''}<br>${esc(e.direccion)}, ${esc(e.barrio)}${e.tel ? ' · ' + esc(e.tel) : ''}${e.notas ? '<br><span class="mute">' + esc(e.notas) + '</span>' : ''}</div>`).join('') || '<p class="mute">Ningún pedido quedó listo. Revisá las columnas abajo.</p>'}</div>
      <details class="card" ${r.envios.length ? '' : 'open'}><summary>Cambiar qué columna es cada dato</summary>
        ${campos.map(c => `<label>${esc(ETIQUETAS[c])}${OBLIGATORIOS.includes(c) ? ' *' : ''}</label>${opt(c)}`).join('')}</details>
      <button class="main big" id="ccrear" style="margin-top:14px" ${r.envios.length ? '' : 'disabled'}>Crear ${muchos ? 'los primeros ' + MAX_IMPORT : r.envios.length} envío${r.envios.length === 1 ? '' : 's'}</button>
      <p class="small mute" style="margin-top:6px">Antes de crearlos los ubicamos en el mapa para ordenar las rutas. Con muchas direcciones tarda un par de minutos.</p>
      <button id="cvolver" style="width:100%;margin-top:8px">Volver</button></div>`;
    app.querySelectorAll('[data-campo]').forEach(sel => sel.onchange = () => { const c = sel.dataset.campo; if (sel.value === '') delete st.mapa[c]; else st.mapa[c] = +sel.value; recalcular(); sel.blur(); render(); });
    $('cvolver').onclick = () => { st.paso = 'subir'; render(); };
    $('ccrear').onclick = () => crearCarga(st);
    return;
  }

  if (st.paso === 'trabajando') {
    app.innerHTML = `<div class="phone">${cabeza}<div class="card"><h2>${esc(st.titulo || 'Trabajando…')}</h2><progress value="${st.hecho || 0}" max="${st.total || 1}" style="width:100%"></progress><p class="small mute">${esc(st.detalle || '')}</p><p class="small mute">No cierres esta página hasta que termine.</p></div></div>`;
    return;
  }

  if (st.paso === 'listo') {
    const creados = Object.values(todos()).filter(x => x.carga === st.carga);
    app.innerHTML = `<div class="phone">${cabeza}<div class="card"><h2 class="ok">Listo: ${st.creados} envío${st.creados === 1 ? '' : 's'} cargado${st.creados === 1 ? '' : 's'}</h2>
      ${st.sinUbicar ? `<p class="note small">${st.sinUbicar} no se pudieron ubicar en el mapa. Se entregan igual; en el recorrido del chofer van al final. Podés corregir la dirección desde el panel.</p>` : '<p class="small mute">Todas las direcciones quedaron ubicadas en el mapa.</p>'}
      ${st.error ? `<p class="err small">${esc(st.error)}</p>` : ''}
      ${st.res && st.res.errores.length ? `<p class="note small">${st.res.errores.length} fila${st.res.errores.length === 1 ? '' : 's'} de la planilla no se cargaron por errores. <a download="pedidos-con-error.csv" href="${'data:text/csv;charset=utf-8,' + encodeURIComponent('\uFEFF' + csvErrores(st.filas[0], st.res.errores))}">Bajalas, corregilas y volvé a subirlas</a>.</p>` : ''}
      ${st.quedan ? `<p class="note small">Quedaron ${st.quedan} pedidos para una segunda tanda: volvé a subir la misma planilla.</p>` : ''}
      <a class="btn main big" href="#imprimir/${esc(st.carga)}">Imprimir las ${st.creados} etiquetas</a>
      <a class="btn" style="width:100%;margin-top:8px" download="links-seguimiento.csv" href="${csvLinks(creados)}">Bajar links de seguimiento para tus clientes</a>
      <button id="cotra" style="width:100%;margin-top:8px">Cargar más pedidos</button></div></div>`;
    $('cotra').onclick = () => { vistaCargar.st = { paso: 'subir', vendedor: st.vendedor }; render(); };
  }
}
async function crearCarga(st) {
  const envios = st.res.envios.slice(0, MAX_IMPORT);
  Object.assign(st, { paso: 'trabajando', titulo: 'Ubicando direcciones en el mapa', hecho: 0, total: envios.length, detalle: '' }); render();
  const cs = await geocodificar(envios, { avance: (a, b, f) => { st.hecho = f === 'georef' ? a : envios.length - b + a; st.detalle = f === 'georef' ? 'Servicio oficial de direcciones' : 'Buscando las que faltan: ' + a + ' de ' + b; render(); } }).catch(() => envios.map(() => null));
  const carga = 'C' + Date.now().toString(36).toUpperCase();
  const lista = [];
  Object.assign(st, { titulo: 'Generando códigos y etiquetas', hecho: 0, total: envios.length, detalle: '' }); render();
  for (let i = 0; i < envios.length; i += 25) {
    lista.push(...await Promise.all(envios.slice(i, i + 25).map((e0, k) => {
      const e = { ...e0 }, c = cs[i + k];
      if (c) Object.assign(e, { lat: c.lat, lng: c.lng, geo: c.fuente });
      return armarPaquete(e, { carga, zona: e.zona || zonaDe(e.barrio) }).then(x => { if (e.pedido) x.guarda = guardaId(e.vendedor, e.pedido); return x; });
    })));
    st.hecho = lista.length; render();
  }
  Object.assign(st, { titulo: 'Creando los envíos', hecho: 0, total: lista.length, detalle: '' }); render();
  let creados = 0, error = '';
  try { await api.crearEnvios(lista, (a) => { creados = a; st.hecho = a; st.detalle = a + ' de ' + lista.length; render(); }); }
  catch (e) { error = 'Se cortó en ' + creados + ' de ' + lista.length + ': ' + (e.message || e) + '. Los que faltan no se crearon; volvé a subir la planilla y se saltean los ya cargados.'; }
  lista.slice(0, creados).forEach(x => { sueltos[x.paquete.id] = x.paquete; });
  Object.assign(st, { paso: 'listo', carga, creados, quedan: Math.max(0, st.res.envios.length - envios.length), sinUbicar: lista.slice(0, creados).filter(x => x.paquete.lat == null).length, error });
  render();
}

// ---------- repartir entre choferes ----------
function vistaRutas(app) {
  const st = vistaRutas.st || (vistaRutas.st = { elegidos: [] });
  const choferes = usuarios.filter(u => u.rol === 'chofer' || u.rol === 'admin').map(u => ({ email: u.id, nombre: u.nombre }));
  const pend = Object.values(paq).filter(x => !x.retirado && !x.entregado && !x.devolucion);
  const con = pend.filter(x => x.lat != null), sin = pend.filter(x => x.lat == null);
  const asign = pend.filter(x => x.asignado).length;
  const elegidos = choferes.filter(c => st.elegidos.includes(c.email));
  const grupos = elegidos.length ? repartir(con, elegidos.length) : [];
  const resumen = g => { const b = {}; g.forEach(x => { b[x.barrio] = (b[x.barrio] || 0) + 1; }); return Object.entries(b).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => k + ' ' + v).join(', '); };
  app.innerHTML = `<div class="phone"><h1>Repartir entre choferes</h1>
    <p class="mute">${pend.length} sin retirar · ${con.length} ubicados en el mapa${sin.length ? ' · ' + sin.length + ' sin ubicar' : ''}${asign ? ' · ' + asign + ' ya asignados' : ''}</p>
    <div class="card"><h2>¿Quiénes salen?</h2>
      ${choferes.map(c => `<label style="display:flex;gap:10px;align-items:center;color:var(--ink);font-size:16px;min-height:44px;margin:0"><input type="checkbox" data-ch="${esc(c.email)}" ${st.elegidos.includes(c.email) ? 'checked' : ''} style="width:auto;min-height:0">${esc(c.nombre)}</label>`).join('') || '<p class="mute">No hay choferes cargados. Agregalos en Usuarios.</p>'}</div>
    ${grupos.length ? `<div class="card"><h2>Propuesta por zonas</h2>
      ${grupos.map((g, i) => `<div class="pk"><b>${esc(elegidos[i].nombre)}</b>: ${g.length} paquete${g.length === 1 ? '' : 's'} · unos ${Math.round(largo(null, ordenarRecorrido(g)))} km<br><span class="small mute">${esc(resumen(g))}</span></div>`).join('')}
      ${sin.length ? `<p class="small note">${sin.length} sin ubicar quedan sin asignar: el primero que los escanee se los lleva.</p>` : ''}
      <button class="main big" id="rasig">Asignar</button></div>` : ''}
    ${asign ? '<button id="rquitar" style="width:100%;margin-top:10px">Quitar todas las asignaciones</button>' : ''}
    <p id="rmsg2" class="small ok" style="margin-top:8px">${esc(st.msg || '')}</p>
    <p class="small mute">La asignación es una guía: cualquier chofer puede igual retirar y entregar cualquier paquete escaneándolo.</p></div>`;
  app.querySelectorAll('[data-ch]').forEach(c => c.onchange = () => { const e = c.dataset.ch; st.elegidos = c.checked ? [...st.elegidos, e] : st.elegidos.filter(x => x !== e); st.msg = ''; render(); });
  const ba = $('rasig'); if (ba) ba.onclick = async () => {
    ba.disabled = true;
    const cambios = [];
    grupos.forEach((g, i) => g.forEach(x => cambios.push([x.id, { asignado: { email: elegidos[i].email, nombre: elegidos[i].nombre } }])));
    try { await api.asignar(cambios); st.msg = 'Asignados ' + cambios.length + ' paquetes. Cada chofer los ve en Mi ruta.'; } catch (e) { st.msg = 'No se pudo asignar: ' + (e.message || e); }
    render();
  };
  const bq = $('rquitar'); if (bq) bq.onclick = async () => { bq.disabled = true; try { await api.asignar(pend.filter(x => x.asignado).map(x => [x.id, { asignado: null }])); st.msg = 'Asignaciones quitadas.'; } catch {} render(); };
}

// ---------- página pública de seguimiento ----------
const cargarCSS = href => { if (document.querySelector('link[href="' + href + '"]')) return; const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l); };
const LEAFLET = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet';
const hm = t => new Date(t).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const diaHora = t => new Date(t).toLocaleString('es-AR', { weekday: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export function calcularSeguimiento(sg, rec, miHash, ahora = Date.now()) {
  const h = sg.hitos || {};
  let paso = 0, titulo = 'Preparando tu envío', detalle = sg.vendedor + ' lo está preparando. El chofer te escribe por WhatsApp cuando lo retire.';
  let antes = null, ventana = null;
  const it = h.intento;
  const pend = rec && miHash ? (rec.orden || []).filter(x => !(rec.hechos || []).includes(x)) : [];
  const i = miHash ? pend.indexOf(miHash) : -1;
  if (h.retirado && !h.entregado && i >= 0) antes = i;
  // Hoy se reintenta si el chofer armó un recorrido nuevo después del intento fallido y este envío está en él.
  const reintentoHoy = !!(it && rec && rec.t > it.t && antes != null);
  if (h.retirado) { paso = 1; titulo = 'En camino'; detalle = (sg.chofer ? sg.chofer + ' lo tiene' : 'Lo tiene el chofer') + ' y lo lleva hoy o el próximo día hábil.'; }
  if (h.deposito && !h.entregado) { titulo = 'En nuestro depósito'; detalle = 'Sale en el próximo recorrido. Te avisamos por WhatsApp.'; antes = null; }
  if (antes != null && !h.deposito) {
    titulo = reintentoHoy ? 'Hoy lo volvemos a intentar' : 'En camino';
    detalle = antes === 0 ? 'Sos la próxima entrega.' : 'Hay ' + antes + ' entrega' + (antes === 1 ? '' : 's') + ' antes de la tuya.';
    if (antes > 0) {
      const n = (rec.hechos || []).length, ritmo = n >= 2 ? Math.min(25, Math.max(6, (ahora - rec.t) / 60000 / n)) : 12;
      const centro = ahora + ritmo * (antes + 0.5) * 60000, margen = Math.max(20, ritmo * antes * 0.35) * 60000;
      ventana = { desde: centro - margen, hasta: centro + margen };
      detalle += ' Calculamos que llega entre las ' + hm(ventana.desde) + ' y las ' + hm(ventana.hasta) + ' (es un estimado).';
    }
  }
  if (h.respuesta === 'manana' && !h.entregado && !reintentoHoy) detalle += ' Le avisaste al chofer que preferís recibirlo mañana.';
  const llegandoVigente = h.llegando && ahora - h.llegando < 40 * 60000 && (!it || h.llegando > it.t);
  if (llegandoVigente && !h.entregado) { paso = 2; titulo = 'Está llegando'; detalle = (sg.chofer || 'El chofer') + ' está a pocas cuadras.'; }
  if (it && !h.entregado && !reintentoHoy && !llegandoVigente) { titulo = 'No pudimos entregarlo'; detalle = 'Pasamos el ' + diaHora(it.t) + ': ' + String(it.motivo).toLowerCase() + '. ' + (h.devolucion ? '' : 'Lo volvemos a intentar el próximo día hábil. Si querés coordinar un horario o que lo reciba otra persona, escribinos abajo.'); antes = null; ventana = null; }
  if (h.devolucion && !h.entregado && !reintentoHoy) { titulo = 'Vuelve a ' + sg.vendedor; detalle = (it ? 'No pudimos entregarlo. ' : '') + 'Escribinos abajo o comunicate con ' + sg.vendedor + ' para coordinar.'; }
  if (h.devuelto && !h.entregado) { titulo = 'Lo devolvimos a ' + sg.vendedor; detalle = 'Comunicate con ' + sg.vendedor + ' para coordinar un nuevo envío.'; }
  if (h.entregado) { paso = 3; titulo = 'Entregado'; detalle = 'Lo entregamos el ' + diaHora(h.entregado) + '.'; antes = null; ventana = null; }
  const v = sg.vivo, fresco = !!(v && ahora - v.t < 15 * 60000);
  const verMapa = !!(fresco && h.retirado && !h.entregado && !h.devuelto && titulo !== 'No pudimos entregarlo');
  const distancia = verMapa && sg.destino ? km(v, sg.destino) * 1.3 : null;
  return { paso, titulo, detalle, antes, ventana, verMapa, distancia, fresco };
}
function vistaSeguir(app, tok) {
  const V = vistaSeguir;
  if (V.tok !== tok || !V.vivo) {
    if (V.off) V.off();
    const viejo = $('seg-raiz'); if (viejo) viejo.remove();
    Object.assign(V, { tok, vivo: true, sg: undefined, rec: null, msgs: [], hash: '', mapa: null, marcas: {}, recId: '' });
    const offs = [];
    hashTok(tok).then(h => { V.hash = h; pintarSeguir(); });
    offs.push(api.escucharSeg(tok, d => {
      V.sg = d; pintarSeguir();
      if (d && d.rec && d.rec !== V.recId) {
        if (V.offRec) V.offRec();
        V.recId = d.rec; V.offRec = api.escucharRecorrido(d.rec, r => { V.rec = r; pintarSeguir(); }, () => {});
      }
    }, () => { V.sg = null; pintarSeguir(); }));
    offs.push(api.escucharMensajes(tok, l => { V.msgs = l; pintarMsgs(); }, () => {}));
    V.off = () => { offs.forEach(f => { try { f(); } catch {} }); if (V.offRec) V.offRec(); V.offRec = null; clearInterval(V.timer); V.vivo = false; V.tok = ''; V.mapa = null; };
    V.timer = setInterval(() => { if (ruta().v === 'seguir') pintarSeguir(); }, 60000);
  }
  if (!$('seg-raiz')) {
    app.innerHTML = `<div class="phone" id="seg-raiz"><p class="small mute">${esc(NEGOCIO)}</p><div id="sest"><p class="mute">Buscando tu envío…</p></div>
      <div id="smapa" class="card" hidden style="padding:0;overflow:hidden"><div id="smapa-in" style="height:260px"></div><p id="smapa-txt" class="small mute" style="padding:8px 12px;margin:0"></p></div>
      <div id="schat"></div></div>`;
  }
  pintarSeguir();
}
function pintarSeguir() {
  const V = vistaSeguir, el = $('sest'); if (!el) return;
  if (V.sg === undefined) return;
  if (V.sg === null) { el.innerHTML = '<div class="card"><h1>No encontramos este envío</h1><p class="mute">Revisá que el link esté completo o pedíselo de nuevo a quien te vendió.</p></div>'; $('schat').innerHTML = ''; return; }
  const sg = V.sg, c = calcularSeguimiento(sg, V.rec, V.hash);
  const pasos = ['Preparado', 'En camino', 'Llegando', 'Entregado'];
  el.innerHTML = `<h1>Hola ${esc(sg.nombre)}</h1><p class="mute">Tu envío de ${esc(sg.vendedor)} · ${esc(sg.codigo)}</p>
    <div class="card"><h2>${esc(c.titulo)}</h2><p>${esc(c.detalle)}</p>
      <ol class="pasos">${pasos.map((t, i) => `<li class="${i <= c.paso ? 'on' : ''}">${t}</li>`).join('')}</ol></div>`;
  const m = $('smapa');
  if (c.verMapa) {
    m.hidden = false;
    const min = Math.max(0, Math.round((Date.now() - sg.vivo.t) / 60000));
    $('smapa-txt').textContent = (sg.chofer || 'El chofer') + (c.distancia != null ? ' está a unos ' + c.distancia.toFixed(1).replace('.', ',') + ' km' : '') + ' · ubicación ' + (min < 1 ? 'de recién' : 'de hace ' + min + ' min') + '.';
    dibujarMapa(sg, sg.vivo);
  } else { m.hidden = true; }
  pintarMsgs();
}
async function dibujarMapa(sg, ub) {
  const V = vistaSeguir;
  cargarCSS(LEAFLET + '.css');
  try { await cargarScript(LEAFLET + '.js', 'L'); } catch { $('smapa-txt').textContent += ' No se pudo cargar el mapa.'; return; }
  const L = window.L, cont = $('smapa-in'); if (!L || !cont) return;
  if (!V.mapa || V.mapa._contenedor !== cont) {
    V.mapa = L.map(cont, { zoomControl: true, attributionControl: true }); V.mapa._contenedor = cont; V.marcas = {};
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(V.mapa);
  }
  const pts = [];
  const marca = (k, p, txt, color) => {
    const etq = document.createElement('span'); etq.textContent = txt;
    if (!V.marcas[k]) V.marcas[k] = L.circleMarker([+p.lat, +p.lng], { radius: 10, color: '#111', weight: 2, fillColor: color, fillOpacity: 1 }).addTo(V.mapa).bindTooltip(etq, { permanent: true, direction: 'top', offset: [0, -8] });
    else V.marcas[k].setLatLng([+p.lat, +p.lng]);
    pts.push([+p.lat, +p.lng]);
  };
  if (sg.destino) marca('d', sg.destino, 'Tu casa', '#ffffff');
  marca('c', ub, sg.chofer || 'Chofer', '#ff4f00');
  if (pts.length > 1) V.mapa.fitBounds(pts, { padding: [40, 40], maxZoom: 16 }); else V.mapa.setView(pts[0], 15);
}
function pintarMsgs() {
  const V = vistaSeguir, el = $('schat'); if (!el || !V.sg) return;
  const fin = V.sg.hitos && (V.sg.hitos.entregado || V.sg.hitos.devuelto);
  const escribiendo = document.activeElement && document.activeElement.id === 'stxt';
  if (escribiendo && el.querySelector('#stxt')) { const lst = el.querySelector('.lista'); if (lst) lst.innerHTML = burbujas(V.msgs); return; }
  const yaRecibi = confirmoCliente(V.msgs);
  el.innerHTML = `${fin ? '' : `<div class="card recibi">${yaRecibi ? '<h2>Gracias, ya avisaste que lo recibiste</h2><p class="small mute">Queda registrado con la hora.</p>' : `<h2>¿Ya te llegó?</h2><p class="small mute">Si el paquete ya está en tus manos, avisanos con un toque. Sirve aunque el rider no haya podido marcarlo.</p><button type="button" class="main big" id="brecibi">Lo recibí</button>`}</div>`}
    <div class="card"><h2>Mensajes con ${esc(V.sg.chofer || 'el chofer')}</h2>
    <div class="lista">${burbujas(V.msgs)}</div>
    ${fin ? '<p class="small mute">El envío ya terminó.</p>' : `<div class="row" style="margin-top:8px">${[RAPIDAS.hoy, RAPIDAS.manana, 'Estoy en casa', 'Llamame al llegar', 'Dejalo con el encargado'].map(t => `<button type="button" data-rap="${esc(t)}">${esc(t)}</button>`).join('')}</div>
    <form id="sform" class="row" style="margin-top:8px;flex-wrap:nowrap"><input id="stxt" maxlength="300" placeholder="Escribile al chofer" autocomplete="off" aria-label="Mensaje al chofer"><button type="submit" class="main">Enviar</button></form>
    <p id="sm" class="small mute" style="margin-top:6px">${V.sg.hitos && V.sg.hitos.retirado ? 'Le llega al chofer cuando abre la app. Si es urgente, respondé su WhatsApp.' : 'Lo va a ver el chofer cuando retire tu envío.'}</p>`}</div>`;
  const mandar = async txt => {
    txt = String(txt || '').trim().slice(0, 300); if (!txt) return;
    try { await mandarMensaje(V.tok, 'cliente', txt, V.sg.nombre, V.msgs); const i = $('stxt'); if (i) i.value = ''; }
    catch { const s = $('sm'); if (s) { s.className = 'small err'; s.textContent = 'No se pudo enviar. Revisá la conexión y probá de nuevo.'; } }
  };
  el.querySelectorAll('[data-rap]').forEach(b => b.onclick = () => mandar(b.dataset.rap));
  const br = $('brecibi'); if (br) br.onclick = () => { br.disabled = true; br.textContent = 'Avisando…'; mandar(RECIBI); };
  const f = $('sform'); if (f) f.onsubmit = ev => { ev.preventDefault(); mandar($('stxt').value); };
}
const burbujas = l => l.length ? l.map(m => `<div class="burbuja ${m.de === 'cliente' ? 'yo' : 'ella'}"><span class="small mute">${m.de === 'cliente' ? 'Vos' : esc(m.quien || 'Chofer')} · ${esc(horaMsg(tsMs(m.t)))}</span><br>${esc(m.txt)}</div>`).join('') : '<p class="small mute">Si pasa algo (no vas a estar, cambió el horario, el timbre no anda) avisale acá.</p>';

// ---------- tablero ----------
// Números del día en vivo (los paquetes ya llegan en tiempo real) y avisos de "Lo recibí" de los clientes.
const confirm = {}; // token -> { off, ok, t }
function soltarConfirmaciones() { Object.values(confirm).forEach(c => { try { c.off(); } catch {} }); Object.keys(confirm).forEach(k => delete confirm[k]); }
function escucharConfirmaciones(lista) {
  const vivos = new Set(lista.map(p => p.seg));
  Object.keys(confirm).forEach(t => { if (!vivos.has(t)) { try { confirm[t].off(); } catch {} delete confirm[t]; } });
  lista.forEach(p => {
    if (confirm[p.seg]) return;
    const c = confirm[p.seg] = { ok: false, t: 0, off: () => {} };
    c.off = api.escucharMensajes(p.seg, l => {
      const m = (l || []).find(x => x.de === 'cliente' && x.txt === RECIBI);
      const ok = !!m, t = m ? tsMs(m.t) : 0;
      if (ok !== c.ok) { c.ok = ok; c.t = t; if (ruta().v === 'tablero') pintar(); }
    }, () => {});
  });
}
export function resumenDia(lista, dia, confirmados) {
  const de = t => t && diaDe(t) === dia;
  const r = { creados: 0, sin: 0, camino: 0, entregados: 0, fallidos: 0, devolver: 0, confirmados: 0, tiempos: [], riders: {}, vendedores: {}, eventos: [] };
  const rid = n => r.riders[n] ||= { nombre: n, retirados: 0, entregados: 0, enMano: 0, fallidos: 0 };
  const ven = n => r.vendedores[n] ||= { nombre: n, activos: 0, entregados: 0, fallidos: 0 };
  lista.forEach(p => {
    const e = estado(p)[1], h = tenedor(p);
    if (de(p.creado)) { r.creados++; r.eventos.push({ t: p.creado, txt: 'Creado ' + p.codigo + ' para ' + primerNombre(p.destinatario) + ' (' + p.vendedor + ')' }); }
    if (!p.retirado) r.sin++;
    else if (!p.entregado && !(p.devolucion && p.devolucion.hecha)) { r.camino++; if (h && h !== 'Depósito') rid(h).enMano++; }
    if (p.devolucion && !p.devolucion.hecha) r.devolver++;
    if (p.retirado && de(p.retirado.t)) { rid(p.retirado.chofer).retirados++; r.eventos.push({ t: p.retirado.t, txt: p.retirado.chofer + ' retiró ' + p.codigo }); }
    (p.intentos || []).filter(i => de(i.t)).forEach(i => { r.fallidos++; rid(i.chofer).fallidos++; ven(p.vendedor).fallidos++; r.eventos.push({ t: i.t, txt: i.chofer + ' no pudo entregar ' + p.codigo + ': ' + (MOTIVOS[i.motivo] || i.motivo) }); });
    if (p.entregado && de(p.entregado.t)) {
      r.entregados++; rid(p.entregado.chofer).entregados++; ven(p.vendedor).entregados++;
      if (p.retirado) r.tiempos.push(p.entregado.t - p.retirado.t);
      r.eventos.push({ t: p.entregado.t, txt: p.entregado.chofer + ' entregó ' + p.codigo });
    }
    if (!p.entregado && !(p.devolucion && p.devolucion.hecha)) ven(p.vendedor).activos++;
    const c = confirmados && confirmados[p.seg];
    if (c && c.ok) { r.confirmados++; if (de(c.t)) r.eventos.push({ t: c.t, txt: primerNombre(p.destinatario) + ' avisó que recibió ' + p.codigo }); }
  });
  r.promedioMin = r.tiempos.length ? Math.round(r.tiempos.reduce((a, b) => a + b, 0) / r.tiempos.length / 60000) : null;
  r.eventos.sort((a, b) => b.t - a.t);
  return r;
}
const COLS = [['codigo', 'Código'], ['dia', 'Día'], ['vendedor', 'Vendedor'], ['destinatario', 'Destinatario'], ['direccion', 'Dirección'], ['barrio', 'Barrio'], ['cp', 'CP'], ['tel', 'Teléfono'], ['zona', 'Zona'], ['estado', 'Estado'], ['rider', 'Rider'], ['retirado', 'Retirado'], ['entregado', 'Entregado'], ['intentos', 'Intentos'], ['cliente', 'Cliente confirmó']];
export function filasExcel(lista, confirmados) {
  const f = t => t ? fecha(t) + ' ' + hora(t) : '';
  return lista.map(p => ({ codigo: p.codigo, dia: p.dia, vendedor: p.vendedor, destinatario: p.destinatario, direccion: p.direccion, barrio: p.barrio, cp: p.cp || '', tel: p.tel || '', zona: p.zona || '', estado: estado(p)[1], rider: (p.entregado && p.entregado.chofer) || tenedor(p) || '', retirado: f(p.retirado && p.retirado.t), entregado: f(p.entregado && p.entregado.t), intentos: (p.intentos || []).length, cliente: confirmados && confirmados[p.seg] && confirmados[p.seg].ok ? 'Sí' : '' }));
}
export function csvDe(filas) {
  const q = v => { const s = String(v ?? ''); return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return '\ufeff' + [COLS.map(c => c[1]).join(';')].concat(filas.map(r => COLS.map(c => q(r[c[0]])).join(';'))).join('\n');
}
function vistaTablero(app) {
  const lista = Object.values(paq);
  escucharConfirmaciones(lista.filter(p => p.seg).sort((a, b) => (b.creado || 0) - (a.creado || 0)).slice(0, 80));
  const d = vistaTablero.dia || hoy(), r = resumenDia(lista, d, confirm);
  const dias = ultimosDias(DIAS_VISIBLES);
  const tarj = [['Creados', r.creados, ''], ['Sin retirar', r.sin, ''], ['En camino', r.camino, ''], ['Entregados', r.entregados, 'ok'], ['Intentos fallidos', r.fallidos, r.fallidos ? 'warn' : ''], ['Para devolver', r.devolver, r.devolver ? 'warn' : ''], ['Confirmó el cliente', r.confirmados, 'ok'], ['Retiro a entrega', r.promedioMin == null ? '–' : r.promedioMin + ' min', '']];
  const filasR = Object.values(r.riders).sort((a, b) => b.entregados - a.entregados);
  const filasV = Object.values(r.vendedores).sort((a, b) => b.activos - a.activos);
  app.innerHTML = `<div class="row sp"><h1 style="margin:0">Tablero</h1>
      <div class="row"><select id="tdia" aria-label="Día">${dias.map(x => `<option value="${x}" ${x === d ? 'selected' : ''}>${x === hoy() ? 'Hoy' : x.split('-').reverse().slice(0, 2).join('/')}</option>`).join('')}</select>
      <button id="tcsv">Descargar Excel</button><button id="tcop">Copiar tabla</button></div></div>
    <p class="small mute" id="tmsg" style="margin:6px 0 0">Se actualiza solo con cada escaneo. Últimos ${DIAS_VISIBLES} días cargados.</p>
    <div class="tarjetas">${tarj.map(([t, v, k]) => `<div class="card tj"><span class="small mute">${t}</span><b class="${k}">${esc(v)}</b></div>`).join('')}</div>
    <div class="grid two">
      <div class="card"><h2>Riders</h2>${filasR.length ? `<table class="tb"><thead><tr><th>Rider</th><th>Retiró</th><th>Entregó</th><th>En mano</th><th>Fallidos</th></tr></thead><tbody>${filasR.map(x => `<tr><td>${esc(x.nombre)}</td><td>${x.retirados}</td><td>${x.entregados}</td><td>${x.enMano}</td><td>${x.fallidos}</td></tr>`).join('')}</tbody></table>` : '<p class="small mute">Todavía no hay movimientos de riders este día.</p>'}
        <h2 style="margin-top:18px">Vendedores</h2>${filasV.length ? `<table class="tb"><thead><tr><th>Vendedor</th><th>Activos</th><th>Entregados</th><th>Fallidos</th></tr></thead><tbody>${filasV.map(x => `<tr><td>${esc(x.nombre)}</td><td>${x.activos}</td><td>${x.entregados}</td><td>${x.fallidos}</td></tr>`).join('')}</tbody></table>` : '<p class="small mute">Sin envíos.</p>'}</div>
      <div class="card"><h2>Movimientos</h2>${r.eventos.length ? r.eventos.slice(0, 40).map(e => `<div class="row sp pk"><span>${esc(e.txt)}</span><span class="small mute">${esc(hora(e.t))}</span></div>`).join('') : '<p class="small mute">Sin movimientos este día.</p>'}</div>
    </div>`;
  $('tdia').onchange = e => { vistaTablero.dia = e.target.value; render(); };
  const csv = () => csvDe(filasExcel(lista.sort((a, b) => (a.creado || 0) - (b.creado || 0)), confirm));
  $('tcsv').onclick = () => {
    try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv()], { type: 'text/csv;charset=utf-8' })); a.download = 'envios-' + hoy() + '.csv'; document.body.appendChild(a); a.click(); a.remove(); }
    catch { $('tmsg').textContent = 'No se pudo descargar. Probá con Copiar tabla y pegala en Excel.'; }
  };
  $('tcop').onclick = async () => { try { await navigator.clipboard.writeText(csv().replace(/^\ufeff/, '').replace(/;/g, '\t')); $('tmsg').textContent = 'Copiada. Pegala en Excel o en Google Sheets.'; } catch { $('tmsg').textContent = 'No se pudo copiar.'; } };
}
function vistaUsuarios(app) {
  const orden = { admin: 0, chofer: 1, vendedor: 2 };
  const lista = [...usuarios].sort((a, b) => (orden[a.rol] - orden[b.rol]) || String(a.nombre).localeCompare(b.nombre));
  const nom = { admin: 'Administrador', chofer: 'Chofer', vendedor: 'Vendedor' };
  app.innerHTML = `<h1>Usuarios</h1>
    <p class="mute">Cada persona entra con su cuenta de Google. Agregá acá su Gmail y qué puede hacer.</p>
    <div class="grid two" style="margin-top:14px">
      <form class="card" id="fusr"><h2>Agregar o cambiar</h2>
        <label for="uem">Gmail</label><input id="uem" type="email" required autocomplete="off" placeholder="nombre@gmail.com">
        <label for="unom">Nombre que se ve</label><input id="unom" required autocomplete="off">
        <label for="urol">Rol</label><select id="urol"><option value="chofer">Chofer: escanea y entrega</option><option value="vendedor">Vendedor: ve solo sus envíos</option><option value="admin">Administrador: todo</option></select>
        <div id="uvwrap" hidden><label for="uven">Nombre del vendedor (igual que en los paquetes)</label><input id="uven" autocomplete="off"></div>
        <button class="main" type="submit" style="margin-top:12px;width:100%">Guardar</button><p id="umsg" class="small" style="margin-top:8px"></p>
      </form>
      <div class="card"><h2>Con acceso</h2>
        ${lista.map(u => `<div class="row sp pk"><span><b>${esc(u.nombre)}</b> · ${esc(nom[u.rol] || u.rol)}${u.rol === 'vendedor' ? ' (' + esc(u.vendedor) + ')' : ''}<br><span class="small mute">${esc(u.id)}</span></span>
          ${u.id === usuario.email ? '<span class="small mute">Sos vos</span>' : `<button class="peligro" data-quitar="${esc(u.id)}">${borrarPend === u.id ? '¿Seguro? Tocá de nuevo' : 'Quitar'}</button>`}</div>`).join('') || '<p class="mute">Nadie todavía.</p>'}
      </div></div>`;
  const sync = () => { $('uvwrap').hidden = $('urol').value !== 'vendedor'; $('uven').required = $('urol').value === 'vendedor'; };
  $('urol').onchange = sync; sync();
  $('fusr').onsubmit = async ev => {
    ev.preventDefault();
    const email = $('uem').value.trim().toLowerCase(), d = { nombre: $('unom').value.trim(), rol: $('urol').value };
    if (d.rol === 'vendedor') d.vendedor = $('uven').value.trim();
    try { await api.guardarUsuario(email, d); $('umsg').className = 'small ok'; $('umsg').textContent = 'Guardado. ' + d.nombre + ' ya puede entrar con ' + email + '.'; ev.target.reset(); sync(); }
    catch (e) { $('umsg').className = 'small err'; $('umsg').textContent = 'No se pudo guardar: ' + (e.message || e); }
  };
  app.querySelectorAll('[data-quitar]').forEach(b => b.onclick = async () => {
    const id = b.dataset.quitar;
    if (borrarPend !== id) { borrarPend = id; return render(); }
    borrarPend = null; try { await api.borrarUsuario(id); } catch {}
  });
}
