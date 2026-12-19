// Envíos 24/48 h: panel, ruta del chofer con escáner en vivo, vista de vendedor y etiquetas.
// Toda la lectura y escritura de datos pasa por `api` (ver main.js).
import { NEGOCIO, CONTACTO_ACCESO, DIAS_VISIBLES } from './config.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hora = t => t ? new Date(t).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }) : '';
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
export function telWa(t) {
  let n = String(t || '').replace(/\D/g, '');
  if (!n) return '';
  if (n.startsWith('00')) n = n.slice(2);
  if (n.startsWith('0')) n = n.slice(1);
  if (n.startsWith('54')) { if (!n.startsWith('549')) n = '549' + n.slice(2); return n; }
  if (n.length === 10) return '549' + n;
  return n;
}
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
const mapa = (paso, txt) => paso && paso.pos ? ` <a target="_blank" rel="noopener" href="https://www.google.com/maps?q=${paso.pos.lat},${paso.pos.lng}">${txt}</a>` : '';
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
  if (['panel', 'ruta', 'usuarios', 'imprimir'].includes(h)) return { v: h };
  return { v: 'inicio' };
}
const ir = h => { if (location.hash === '#' + h) render(); else location.hash = h; };

// ---------- arranque ----------
export function iniciar(laApi) {
  api = laApi;
  addEventListener('hashchange', () => { borrarPend = null; render(); });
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
function pintar() { if (enFoco()) return; render(); }

// ---------- barra ----------
function barra() {
  const b = $('barra');
  if (!usuario || !perfil) { b.hidden = true; return; }
  const v = ruta().v, l = [];
  if (esAdmin()) l.push(['panel', 'Panel'], ['ruta', 'Mi ruta'], ['imprimir', 'Imprimir'], ['usuarios', 'Usuarios']);
  else if (rol() === 'chofer') l.push(['ruta', 'Mi ruta']);
  b.hidden = false;
  b.innerHTML = `<b>${esc(NEGOCIO)}</b>${l.map(([h, t]) => `<a href="#${h}" class="${v === h ? 'on' : ''}">${t}</a>`).join('')}<button id="salir" type="button">Salir</button>`;
  $('salir').onclick = () => api.logout();
}

// ---------- render ----------
export function render() {
  const app = $('app');
  barra();
  if (!usuario) return login(app);
  if (!perfil) return sinPerfil(app);
  if (!cargado) { app.innerHTML = `<p class="mute">Cargando paquetes…</p>${error ? `<p class="err">${esc(error)}</p>` : ''}`; return; }
  const r = ruta();
  if (r.v === 'paquete') return vistaPaquete(app, r.id, r.directo);
  if (r.v === 'vendedor') return esAdmin() || (rol() === 'vendedor' && r.nombre === perfil.vendedor) ? vistaVendedor(app, r.nombre) : ir('inicio');
  if (r.v === 'etiqueta' && esAdmin()) return vistaEtiqueta(app, r.id);
  if (r.v === 'imprimir' && esAdmin()) return vistaImprimir(app);
  if (r.v === 'usuarios' && esAdmin()) return vistaUsuarios(app);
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
    <p>Tu cuenta <b>${esc(usuario.email)}</b> todavía no está habilitada. Pedile a ${esc(CONTACTO_ACCESO)} que la agregue y volvé a abrir esta página.</p>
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
  if (!p.retirado) { await api.actualizar(p.id, { retirado: quien, confirmacion: { enviada: null, respuesta: null } }); return () => api.actualizar(p.id, { retirado: null, confirmacion: null }); }
  const previos = p.pases || [];
  await api.agregarPase(p.id, { ...quien, tipo: 'pase', de: tenedor(p), a: yo() });
  return () => api.actualizar(p.id, { pases: previos });
}
function bloqueCliente(p) {
  if (!p.retirado || p.entregado) return '';
  const cf = p.confirmacion || {}, n = telWa(p.tel), nombre = String(p.destinatario || '').split(' ')[0];
  const wa = txt => 'https://wa.me/' + n + '?text=' + encodeURIComponent(txt);
  const preg = `Hola ${nombre}, soy ${yo()} de ${NEGOCIO}. Retiré tu envío ${p.codigo} de ${p.vendedor}. ¿Lo podés recibir hoy en ${p.direccion}? Respondé HOY o MAÑANA.`;
  const lleg = `Hola ${nombre}, soy ${yo()} de ${NEGOCIO}. Estoy a pocas cuadras con tu envío ${p.codigo}, llego en unos minutos.`;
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
    ubicar().then(pos => { if (pos) api.actualizar(x.id, { llegando: { t: t0, chofer: yo(), pos } }).catch(() => {}); });
  }));
  app.querySelectorAll('[data-r]').forEach(b => b.onclick = async () => {
    const x = todos()[b.dataset.id]; if (!x) return;
    b.disabled = true; const cf = x.confirmacion || {};
    try { await api.actualizar(x.id, { confirmacion: { enviada: cf.enviada || null, respuesta: b.dataset.r, t: Date.now() } }); } catch { b.disabled = false; }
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
const linkMapa = p => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.direccion + ', ' + p.barrio + ', Buenos Aires')}`;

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

// ---------- vistas ----------
function vistaRuta(app) {
  const me = yo(), lote = leerLote();
  const tengo = Object.values(todos()).filter(p => tenedor(p) === me).sort((a, b) => a.retirado.t - b.retirado.t);
  const mios = tengo.filter(p => !p.devolucion), aDevolver = tengo.filter(p => p.devolucion);
  const hechos = Object.values(paq).filter(p => p.entregado && p.entregado.chofer === me && diaDe(p.entregado.t) === hoy()).length;
  const ids = lote.ids.filter(id => { const p = todos()[id]; return !p || (!p.entregado && tenedor(p) !== me); });
  const tipo = id => { const p = todos()[id]; if (!p) return ''; const h = tenedor(p); return !p.retirado ? 'para retirar' : h === 'Depósito' ? 'lo tomás del depósito' : 'lo tomás de ' + h; };
  app.innerHTML = `<div class="phone">
    <h1>Mi ruta</h1>
    <p class="mute">${mios.length} por entregar · ${hechos} entregados hoy</p>
    <div class="card"><h2>Retiro</h2>
      ${lote.on ? `<p class="note small">Retiro en curso: escaneá cada etiqueta. También sirve la cámara del celular, cada QR se suma solo.</p>
        <button class="main big" id="seguir">Escanear etiquetas</button>`
      : `<p class="small mute">Escaneá todas las etiquetas del retiro y confirmalas juntas con un solo toque.</p>
        <button class="main big" id="empezar">Empezar retiro</button>`}
      <p id="rmsg" class="small ${msgOk ? 'ok' : 'err'}" style="min-height:1.5em;margin:8px 0 0" aria-live="polite">${esc(msgRuta)}</p>
      ${ids.length ? `<div>${ids.map(id => `<div class="row sp pk"><span><b>${esc(id)}</b> <span class="small mute">${esc((todos()[id] || {}).barrio || '')} · ${esc(tipo(id))}</span></span><button data-quitar="${esc(id)}">Quitar</button></div>`).join('')}</div>
        <button class="main big" id="todos" style="margin-top:10px">Retiré todos (${ids.length})</button>` : ''}
      ${lote.on ? '<button id="cancelar" style="margin-top:8px;width:100%">Cancelar retiro</button>' : ''}
    </div>
    <div class="card"><h2>Entregar o abrir un paquete</h2>
      <button class="big" id="abrirqr">Escanear un paquete</button>
      <form id="fcod" class="row" style="margin-top:10px;align-items:end">
        <div style="flex:1 1 150px"><label for="cod" style="margin-top:0">O escribí el código</label><input id="cod" placeholder="ENV-XXXXX" autocomplete="off" autocapitalize="characters"></div>
        <button type="submit">Abrir</button></form>
    </div>
    ${aDevolver.length ? `<div class="card"><h2>Para devolver (${aDevolver.length})</h2>${aDevolver.map(p => `<div class="row sp pk"><span><b>${esc(p.codigo)}</b> <span class="small mute">a ${esc(p.vendedor)} · ${esc(MOTIVOS[(ultimoIntento(p) || {}).motivo] || '')}</span></span><a class="btn" href="#p/${esc(p.id)}/a">Abrir</a></div>`).join('')}</div>` : ''}
    ${mios.map(p => `<div class="card">
      <div class="row sp"><b>${esc(p.codigo)}</b><span class="resp ${p.confirmacion && p.confirmacion.respuesta === 'manana' ? 'm' : ''} small">${esc(resp(p))}</span></div>
      ${ultimoIntento(p) ? `<div class="small resp m">Reintento · antes: ${esc(MOTIVOS[ultimoIntento(p).motivo] || '')}${ultimoIntento(p).nota ? ' (' + esc(ultimoIntento(p).nota) + ')' : ''}</div>` : ''}
      <div>${esc(p.destinatario)}</div><div class="mute">${esc(p.direccion)}, ${esc(p.barrio)}${p.entre ? ' · entre ' + esc(p.entre) : ''}</div>
      <div class="row" style="margin-top:8px"><a class="btn" target="_blank" rel="noopener" href="${esc(linkMapa(p))}">Cómo llegar</a><a class="btn" href="#p/${esc(p.id)}/a">Abrir para entregar</a></div>
      ${bloqueCliente(p)}</div>`).join('') || '<div class="card"><p class="mute">No tenés paquetes en camino.</p></div>'}
  </div>`;
  enlazarCliente(app);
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
    avisar('Sumado ' + id + '. Van ' + l.ids.length + '.', true);
  };
  const escanearLote = () => abrirEscaner({ titulo: 'Retiro: escaneá cada etiqueta', boton: 'Listo', alLeer: id => sumar(id, (t, ok) => { escaneando && escaneando.decir(t, ok); msgRuta = t; msgOk = ok; }) });
  const be = $('empezar'); if (be) be.onclick = () => { const l = leerLote(); l.on = true; guardarLote(l); msgRuta = ''; escanearLote(); };
  const bs = $('seguir'); if (bs) bs.onclick = escanearLote;
  const bc = $('cancelar'); if (bc) bc.onclick = () => { guardarLote({ on: false, ids: [] }); msgRuta = ''; render(); };
  app.querySelectorAll('[data-quitar]').forEach(b => b.onclick = () => { const l = leerLote(); l.ids = l.ids.filter(x => x !== b.dataset.quitar); guardarLote(l); render(); });
  $('abrirqr').onclick = () => abrirEscaner({ titulo: 'Escaneá el QR del paquete', alLeer: (id, d, cerrar) => { cerrar(); ir('p/' + id + '/a'); } });
  $('fcod').onsubmit = ev => { ev.preventDefault(); const id = codigoDe($('cod').value) || codigoDe('ENV-' + $('cod').value); if (!id) return decir('Escribí un código como ENV-K3P7R.', false); ir('p/' + id + '/a'); };
  const bt = $('todos');
  if (bt) bt.onclick = async () => {
    bt.disabled = true; bt.textContent = 'Guardando…';
    const pos = await ubicar(); let ok = 0; const quedan = [];
    for (const id of ids) {
      const p = await buscar(id);
      if (!p || p.entregado || (p.devolucion && p.devolucion.hecha) || tenedor(p) === me) continue;
      try { await retirar(p, pos); ok++; } catch { quedan.push(id); }
    }
    guardarLote({ on: quedan.length > 0, ids: quedan });
    msgOk = !quedan.length;
    msgRuta = 'Registrados ' + ok + ' paquetes' + (pos ? ' con tu ubicación' : '') + '.' + (quedan.length ? ' ' + quedan.length + ' no se pudieron guardar; probá de nuevo.' : ' Ahora preguntales a los clientes si reciben hoy.');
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
    <p class="small mute">Vende ${esc(p.vendedor)} · ${esc(p.bultos || 1)} bulto${(p.bultos || 1) > 1 ? 's' : ''}</p>
    <div class="row"><span class="pill ${k}">${t}</span>${h ? `<span class="small">Lo tiene: <b>${esc(h)}</b></span>` : ''}</div>`;
  if (!maneja()) {
    app.innerHTML = `<div class="phone card">${info}<p class="small mute" style="margin-top:12px">${historia(p)}</p></div>`;
    return;
  }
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
    <p class="small mute" style="margin-top:12px">${historia(p)}</p>
    ${esAdmin() && !p.entregado ? `<details class="card"><summary>Corregir dirección o teléfono</summary>
      <form id="fcor"><label for="cdir">Dirección</label><input id="cdir" value="${esc(p.direccion)}" required autocomplete="off">
        <label for="centre">Entre calles</label><input id="centre" value="${esc(p.entre || '')}" autocomplete="off">
        <label for="cbar">Barrio</label><input id="cbar" value="${esc(p.barrio)}" required autocomplete="off">
        <label for="ctel">WhatsApp del cliente</label><input id="ctel" value="${esc(p.tel || '')}" inputmode="tel" autocomplete="off">
        ${p.devolucion && !p.devolucion.hecha ? '<label style="display:flex;gap:10px;align-items:center;color:var(--ink);margin-top:10px"><input type="checkbox" id="creint" style="width:auto;min-height:0" checked>Sacarlo de devolución y volver a intentar la entrega</label>' : ''}
        <button class="main" type="submit" style="width:100%;margin-top:10px">Guardar cambios</button><p id="cmsg2" class="small" style="margin-top:6px"></p></form></details>` : ''}
    <p class="small mute">Cada botón guarda la hora y dónde estás. <a href="#ruta">Mi ruta</a></p></div>`;
  enlazarCliente(app);
  const fallo = e => { $('perr').textContent = 'No se pudo guardar. Revisá la señal y probá de nuevo.' + (e && e.code === 'permission-denied' ? ' (Sin permiso)' : ''); };
  const accion = (btn, fn) => async () => { btn.disabled = true; try { await fn(); } catch (e) { btn.disabled = false; fallo(e); } };
  const b1 = $('bret'); if (b1) b1.onclick = accion(b1, async () => { const u = await retirar(p, await ubicar()); ofrecerDeshacer('Retirado ' + id, u); });
  const b2 = $('btomo'); if (b2) b2.onclick = accion(b2, async () => { const u = await retirar(p, await ubicar()); ofrecerDeshacer('Ahora lo tenés vos', u); });
  const b3 = $('bent'); if (b3) b3.onclick = accion(b3, async () => {
    await api.actualizar(id, { entregado: { t: Date.now(), chofer: me, email: usuario.email, pos: await ubicar() } });
    ofrecerDeshacer('Entregado ' + id, () => api.actualizar(id, { entregado: null }));
  });
  const bf = $('bfal'); if (bf) bf.onclick = () => { const f = $('ffal'); f.hidden = !f.hidden; bf.setAttribute('aria-expanded', String(!f.hidden)); };
  const ff = $('ffal'); if (ff) ff.onsubmit = async ev => {
    ev.preventDefault();
    const bt = ff.querySelector('button[type=submit]'); bt.disabled = true;
    const sel = ff.querySelector('input[name=motivo]:checked'), motivo = sel ? sel.value : 'otro', nota = ($('fnota').value || '').trim();
    const intento = { t: Date.now(), chofer: me, email: usuario.email, motivo, nota, pos: await ubicar() };
    const n = (p.intentos || []).length + 1, devolver = motivo === 'rechazado' || n >= MAX_INTENTOS;
    const previos = p.intentos || [];
    try {
      await api.agregarIntento(id, intento, devolver ? { devolucion: { t: intento.t, motivo, hecha: null } } : {});
      ofrecerDeshacer(devolver ? 'Pasó a devolución' : 'Intento guardado', () => api.actualizar(id, { intentos: previos, devolucion: null }));
      if (['ausente', 'no_atiende', 'direccion'].includes(motivo)) avisoFallo(p, motivo, devolver);
    } catch (e) { bt.disabled = false; fallo(e); }
  };
  const bd = $('bdev'); if (bd) bd.onclick = accion(bd, async () => {
    const dv = p.devolucion || {};
    await api.actualizar(id, { devolucion: { ...dv, hecha: { t: Date.now(), chofer: me, email: usuario.email, pos: await ubicar() } } });
    ofrecerDeshacer('Devuelto a ' + p.vendedor, () => api.actualizar(id, { devolucion: { ...dv, hecha: null } }));
  });
  const fc = $('fcor'); if (fc) fc.onsubmit = async ev => {
    ev.preventDefault();
    const d = { direccion: $('cdir').value.trim(), entre: $('centre').value.trim(), barrio: $('cbar').value.trim(), tel: $('ctel').value.trim() };
    const ri = $('creint'); if (ri && ri.checked) d.devolucion = null;
    try { await api.actualizar(id, d); $('cmsg2').className = 'small ok'; $('cmsg2').textContent = 'Guardado.'; }
    catch (e) { $('cmsg2').className = 'small err'; $('cmsg2').textContent = 'No se pudo guardar: ' + (e.message || e); }
  };
  const b4 = $('bdep'); if (b4) b4.onclick = accion(b4, async () => {
    const previos = p.pases || [];
    await api.agregarPase(id, { t: Date.now(), tipo: 'deposito', de: me, a: 'Depósito', email: usuario.email, pos: await ubicar() });
    ofrecerDeshacer('Dejado en depósito', () => api.actualizar(id, { pases: previos }));
  });
}

function filaPaquete(x, botones) {
  const [k, t] = estado(x), h = tenedor(x);
  return `<div class="pk">
    <div class="row sp"><b>${esc(x.codigo)}</b><span class="pill ${k}">${t}</span></div>
    <div class="small">${esc(x.destinatario)} · ${esc(x.direccion)}, ${esc(x.barrio)}</div>
    <div class="small mute">${esc(x.vendedor)} · ${historia(x)}</div>
    ${h ? `<div class="small">Lo tiene: <b>${esc(h)}</b></div>` : ''}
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
        <label for="nbar">Barrio</label><input id="nbar" required autocomplete="off">
        <label for="ntel">WhatsApp del cliente</label><input id="ntel" inputmode="tel" placeholder="11 2345 6789" autocomplete="off">
        <div class="row" style="align-items:end">
          <div style="flex:2 1 160px"><label for="nven">Vendedor</label><input id="nven" required list="lvend" value="${esc(vistaPanel.ultVend || '')}" autocomplete="off"><datalist id="lvend">${vends.map(v => `<option value="${esc(v)}">`).join('')}</datalist></div>
          <div style="flex:1 1 80px"><label for="nbul">Bultos</label><input id="nbul" type="number" min="1" max="20" value="1"></div>
          <div style="flex:1 1 120px"><label for="nzona">Zona</label><select id="nzona"><option>CABA · 24 h</option><option>GBA · 48 h</option></select></div>
        </div>
        <button class="main" type="submit" style="margin-top:12px;width:100%">Crear paquete y ver etiqueta</button>
        <p id="nmsg" class="small err" style="margin-top:8px"></p>
      </form>
      <div class="card"><div class="row sp"><h2 style="margin:0">Paquetes de los últimos ${DIAS_VISIBLES} días</h2></div>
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
  $('fnuevo').onsubmit = async ev => {
    ev.preventDefault();
    const bt = ev.target.querySelector('button[type=submit]'); bt.disabled = true;
    let id = null;
    for (let i = 0; i < 5 && !id; i++) {
      const c = 'ENV-' + Array.from({ length: 5 }, () => LETRAS[Math.floor(Math.random() * LETRAS.length)]).join('');
      if (!todos()[c] && !(await api.getPaquete(c).catch(() => null))) id = c;
    }
    if (!id) { bt.disabled = false; $('nmsg').textContent = 'No se pudo generar un código. Probá de nuevo.'; return; }
    const t = Date.now(), v = s => $(s).value.trim();
    const p = { id, codigo: id, destinatario: v('nd'), direccion: v('ndir'), entre: v('nentre'), barrio: v('nbar'), tel: v('ntel'), vendedor: v('nven'),
      bultos: Math.max(1, parseInt(v('nbul'), 10) || 1), zona: v('nzona'), creado: t, dia: diaDe(t), retirado: null, entregado: null, llegando: null, confirmacion: null, pases: [] };
    vistaPanel.ultVend = p.vendedor;
    try { await api.crearPaquete(p); sueltos[id] = p; ir('etiqueta/' + id); }
    catch (e) { bt.disabled = false; $('nmsg').textContent = 'No se pudo crear: ' + (e.message || e); }
  };
}

function etiquetaHTML(p) {
  return `<div class="etq">
    <div class="hd"><span>${esc(NEGOCIO.toUpperCase())}</span><span class="zn">${esc(p.zona || '')}</span></div>
    <div class="cod">${esc(p.codigo)}</div>
    <div class="dst"><div class="nom">${esc(p.destinatario)}</div><div class="dir">${esc(p.direccion)}</div><div class="dir">${esc(p.barrio)}</div>
      ${p.entre ? `<div>entre ${esc(p.entre)}</div>` : ''}<div class="small">Vende: ${esc(p.vendedor)} · ${esc(p.bultos || 1)} bulto${(p.bultos || 1) > 1 ? 's' : ''} · ${esc(fecha(p.creado))}</div></div>
    <div class="qr">${qrSvg(BASE() + '#p/' + p.id)}</div>
    <div class="ft"><b>Chofer</b><br>Escaneá este QR con la cámara al retirar y al entregar, y tocá el botón. La primera vez entrás con tu cuenta de Google; si no tenés acceso, pedíselo a ${esc(CONTACTO_ACCESO)}.</div>
  </div>`;
}
function vistaEtiqueta(app, id) {
  const p = todos()[id];
  if (!p) { buscar(id).then(x => { if (x && ruta().id === id) render(); }); app.innerHTML = '<p class="mute">Buscando…</p>'; return; }
  app.innerHTML = `<div class="row noprint" style="justify-content:center;margin-bottom:12px"><button class="main" id="imp">Imprimir</button><a class="btn" href="#panel">Volver al panel</a></div>${etiquetaHTML(p)}
    <p class="small mute noprint" style="text-align:center">Tamaño 10 × 15 cm. En la ventana de impresión elegí la impresora de etiquetas y escala 100%.</p>`;
  $('imp').onclick = () => window.print();
  if (!window.qrcode) cargarQRGen().then(render).catch(() => {});
}
function vistaImprimir(app) {
  const sel = vistaImprimir.sel || (vistaImprimir.sel = 'hoy');
  const lista = Object.values(paq).filter(x => !x.retirado && (sel === 'todos' || x.dia === hoy())).sort((a, b) => (a.creado || 0) - (b.creado || 0));
  app.innerHTML = `<div class="noprint"><h1>Imprimir etiquetas</h1>
      <div class="row" style="margin-bottom:12px"><select id="isel" aria-label="Qué etiquetas"><option value="hoy" ${sel === 'hoy' ? 'selected' : ''}>Sin retirar, creadas hoy</option><option value="todos" ${sel === 'todos' ? 'selected' : ''}>Todas las sin retirar</option></select>
      <button class="main" id="imp" ${lista.length ? '' : 'disabled'}>Imprimir ${lista.length}</button></div></div>
    ${lista.map(etiquetaHTML).join('') || '<p class="mute">No hay etiquetas para imprimir.</p>'}`;
  $('isel').onchange = e => { vistaImprimir.sel = e.target.value; render(); };
  $('imp').onclick = () => window.print();
  if (!window.qrcode) cargarQRGen().then(render).catch(() => {});
}

function vistaVendedor(app, nombre) {
  const mios = Object.values(paq).filter(x => x.vendedor === nombre).sort((a, b) => (b.creado || 0) - (a.creado || 0));
  app.innerHTML = `<div class="phone">
    <p class="small mute">${esc(NEGOCIO)} · vendedor</p><h1>Envíos de ${esc(nombre)}</h1>
    ${contar(mios)}
    <div class="card">${mios.map(x => filaPaquete(x)).join('') || '<p class="mute">Todavía no hay envíos en los últimos días.</p>'}</div>
    <p class="small mute" style="margin-top:12px">Se actualiza sola cada vez que el chofer toca un botón.${esAdmin() ? ' <a href="#panel">Volver al panel</a>' : ''}</p></div>`;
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
