// Carga masiva de pedidos: lee una planilla (CSV de Tiendanube, Shopify, WooCommerce, Excel o Google Sheets)
// o filas pegadas, reconoce las columnas y arma los envíos. No escribe nada: eso lo hace app.js al confirmar.
const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function detectarSeparador(txt) {
  const lineas = String(txt).split(/\r?\n/).filter(l => l.trim()).slice(0, 12);
  const contar = (l, sep) => { let n = 0, q = false; for (const ch of l) { if (ch === '"') q = !q; else if (!q && ch === sep) n++; } return n; };
  let mejor = ',', puntos = -1;
  for (const sep of ['\t', ';', ',']) {
    const c = lineas.map(l => contar(l, sep)).filter(n => n > 0);
    if (!c.length) continue;
    const moda = c.sort((a, b) => c.filter(x => x === b).length - c.filter(x => x === a).length)[0];
    const p = c.filter(x => x === moda).length * 100 + moda;
    if (p > puntos) { puntos = p; mejor = sep; }
  }
  return mejor;
}

// CSV con comillas, saltos de línea dentro de comillas y BOM.
export function leerCSV(txt, sep) {
  txt = String(txt || '').replace(/^\uFEFF/, '');
  sep = sep || detectarSeparador(txt);
  const filas = []; let fila = [], campo = '', q = false;
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (q) {
      if (ch === '"') { if (txt[i + 1] === '"') { campo += '"'; i++; } else q = false; }
      else campo += ch;
    } else if (ch === '"' && campo === '') q = true;
    else if (ch === sep) { fila.push(campo); campo = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && txt[i + 1] === '\n') i++;
      fila.push(campo); campo = '';
      if (fila.some(v => v.trim() !== '')) filas.push(fila);
      fila = [];
    } else campo += ch;
  }
  fila.push(campo);
  if (fila.some(v => v.trim() !== '')) filas.push(fila);
  return filas.map(f => f.map(v => v.trim()));
}

// Campo del envío -> nombres de columna que se reconocen (sin tildes, en minúsculas). Primero los exactos.
export const CAMPOS = {
  pedido: ['numero de orden', 'n de orden', 'nro de orden', 'orden', 'pedido', 'numero de pedido', 'n de pedido', 'id pedido', 'order', 'order number', 'order id', 'name', 'id'],
  destinatario: ['nombre para el envio', 'nombre del comprador', 'destinatario', 'nombre y apellido', 'nombre', 'cliente', 'shipping name', 'nombre completo', 'recibe', 'billing name'],
  apellido: ['apellido', 'shipping last name', 'last name'],
  direccion: ['direccion', 'domicilio', 'calle', 'direccion de envio', 'shipping address1', 'shipping street', 'address', 'address 1', 'direccion 1'],
  altura: ['numero', 'altura', 'nro', 'n', 'numero de calle', 'shipping address number'],
  piso: ['piso', 'depto', 'departamento', 'piso depto', 'piso y depto', 'dpto', 'shipping address2', 'address 2', 'direccion 2'],
  barrio: ['localidad', 'barrio', 'shipping city', 'city', 'comuna'],
  ciudad: ['ciudad', 'partido', 'municipio'],
  provincia: ['provincia', 'provincia o estado', 'shipping province', 'shipping province name', 'state', 'estado'],
  cp: ['codigo postal', 'cp', 'shipping zip', 'zip', 'postal code'],
  entre: ['entre calles', 'entre', 'entrecalles'],
  tel: ['telefono para el envio', 'telefono', 'celular', 'whatsapp', 'tel', 'shipping phone', 'phone', 'telefono del comprador', 'movil'],
  notas: ['notas', 'nota', 'observaciones', 'comentarios', 'indicaciones', 'notas del comprador', 'notes', 'nota del pedido', 'aclaraciones'],
  bultos: ['bultos', 'cantidad de bultos', 'paquetes', 'cajas'],
  zona: ['zona', 'ruta'],
  vendedor: ['vendedor', 'tienda', 'remitente']
};
export const ETIQUETAS = { pedido: 'N° de pedido', destinatario: 'Nombre de quien recibe', apellido: 'Apellido (si viene aparte)', direccion: 'Calle y número', altura: 'Número (si viene aparte)', piso: 'Piso y depto', barrio: 'Barrio o localidad', ciudad: 'Ciudad o partido (si viene aparte)', provincia: 'Provincia', cp: 'Código postal', entre: 'Entre calles', tel: 'WhatsApp o teléfono', notas: 'Indicaciones', bultos: 'Bultos', zona: 'Zona', vendedor: 'Vendedor' };
export const OBLIGATORIOS = ['destinatario', 'direccion', 'barrio'];

const puntaje = x => (/(envio|shipping|entrega)/.test(x) ? 2 : 0) - (/(factur|billing)/.test(x) ? 3 : 0);
export function mapearColumnas(encabezado) {
  const h = encabezado.map(norm), usado = new Set(), m = {};
  for (const [campo, nombres] of Object.entries(CAMPOS)) {
    let idx = -1;
    for (const n of nombres) { idx = h.findIndex((x, i) => x === n && !usado.has(i)); if (idx >= 0) break; }
    if (idx < 0) {
      const cand = [];
      nombres.forEach((n, orden) => { if (n.length < 4) return; h.forEach((x, i) => { if (!usado.has(i) && (x.startsWith(n + ' ') || x.endsWith(' ' + n) || x.includes(' ' + n + ' '))) cand.push({ i, p: puntaje(x) * 100 - orden }); }); });
      cand.sort((a, b) => b.p - a.p);
      if (cand.length && cand[0].p > -200) idx = cand[0].i;
    }
    if (idx >= 0) { m[campo] = idx; usado.add(idx); }
  }
  return m;
}

// La fila de títulos puede no ser la primera (algunas planillas traen un título arriba): se elige la que más títulos conocidos tiene.
export function buscarEncabezado(filas) {
  let mejor = 0, pm = -1;
  filas.slice(0, 10).forEach((f, i) => { const p = Object.keys(mapearColumnas(f)).length; if (p > pm) { pm = p; mejor = i; } });
  return mejor;
}

// Lee un archivo como texto: UTF-8 y, si no es, Windows-1252 (Excel en castellano suele guardar así).
export function decodificar(buf) {
  const b = new Uint8Array(buf.slice ? buf.slice(0, 2) : buf);
  if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(buf);
  if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(buf);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch { return new TextDecoder('windows-1252').decode(buf); }
}

const PLANTILLA = ['Pedido', 'Nombre', 'Dirección', 'Piso y depto', 'Barrio', 'Entre calles', 'WhatsApp', 'Indicaciones', 'Bultos'];
export const plantillaCSV = () => PLANTILLA.join(',') + '\n1001,Lucía Pérez,Av. Rivadavia 5000,3 B,Caballito,Acoyte y Campichuelo,11 5555 1234,Tocar timbre 3B,1\n';

// Teléfonos argentinos: deja 10 dígitos (código de área + número), sin 0, sin 15, sin +54 9.
// Devuelve { wa: '549XXXXXXXXXX' o '', ok, supuesto } (supuesto: se asumió código de área 11).
export function normTel(t) {
  const crudo = String(t || '').trim();
  if (/\d[.,]\d+e\+?\d+/i.test(crudo)) return { wa: '', ok: false, excel: true };
  let d = crudo.replace(/\D/g, '');
  if (!d) return { wa: '', ok: true, vacio: true };
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('54') && d.length >= 12) d = d.slice(2);
  if (d.startsWith('9') && d.length >= 11) d = d.slice(1);
  if (d.startsWith('0')) d = d.slice(1);
  if (d.length === 12) {
    const area = d.startsWith('11') ? [2] : [2, 3, 4];
    for (const a of area) if (d.slice(a, a + 2) === '15') { d = d.slice(0, a) + d.slice(a + 2); break; }
  }
  let supuesto = false;
  if (d.length === 10 && d.startsWith('15')) { d = '11' + d.slice(2); supuesto = true; }
  if (d.length === 8) { d = '11' + d; supuesto = true; }
  return d.length === 10 ? { wa: '549' + d, ok: true, supuesto } : { wa: '', ok: false };
}
export const limpiarTel = t => { const n = normTel(t); return { tel: String(t || '').trim(), ok: n.ok }; };

// filas[0] es el encabezado. Devuelve { envios, errores, avisos } con el número de fila de la planilla.
const DENTRO_AMBA = /(buenos aires|caba|c a b a|capital|ciudad autonoma|^ba$|^bs as$|^b a$)/;
export function armarEnvios(filas, mapa, { vendedor, yaCargados = new Set(), huellas = new Map() } = {}) {
  const val = (f, c) => mapa[c] != null ? String(f[mapa[c]] ?? '').trim() : '';
  const envios = [], errores = [], avisos = [], vistos = new Set(); let repetidas = 0;
  filas.slice(1).forEach((f, i) => {
    const n = i + 2;
    const vend = vendedor || val(f, 'vendedor');
    const pedido = val(f, 'pedido').replace(/^#/, '');
    const k = vend + '|' + pedido;
    // Otra fila del mismo pedido (otro producto): se junta en un solo envío, aunque venga sin datos de envío.
    if (pedido && vistos.has(k)) {
      const prev = envios.find(x => x.vendedor + '|' + x.pedido === k), dirFila = val(f, 'direccion');
      if (prev && dirFila && norm(dirFila) && !norm(prev.direccion).startsWith(norm(dirFila))) avisos.push({ fila: n, tipo: 'otraDir', txt: 'Pedido ' + pedido + ' aparece con otra dirección: quedó la de la fila ' + prev.fila });
      else repetidas++;
      return;
    }
    let dir = val(f, 'direccion');
    const alt = val(f, 'altura').replace(/\.0+$/, '');
    if (alt && !new RegExp('\\b' + alt.replace(/[^0-9]/g, '') + '\\s*$').test(dir)) dir = (dir + ' ' + alt).trim();
    const piso = val(f, 'piso');
    let nombre = val(f, 'destinatario'); const ap = val(f, 'apellido');
    if (ap && !nombre.toLowerCase().includes(ap.toLowerCase())) nombre = (nombre + ' ' + ap).trim();
    const e = {
      pedido, destinatario: nombre,
      direccion: dir + (piso ? ' ' + piso : ''), barrio: val(f, 'barrio') || val(f, 'ciudad'), entre: val(f, 'entre'),
      tel: val(f, 'tel'), notas: val(f, 'notas'), zona: val(f, 'zona'), cp: val(f, 'cp'),
      bultos: Math.max(1, Math.min(99, parseInt(val(f, 'bultos'), 10) || 1)),
      vendedor: vend
    };
    const falta = OBLIGATORIOS.filter(c => !e[c]);
    if (!e.vendedor) falta.push('vendedor');
    if (falta.length) { errores.push({ fila: n, txt: 'Falta ' + falta.map(c => ETIQUETAS[c].toLowerCase()).join(', '), crudo: f }); return; }
    if (!/\d/.test(dir)) { errores.push({ fila: n, txt: 'La dirección no tiene número: ' + dir, crudo: f }); return; }
    if (pedido) {
      vistos.add(k);
      if (yaCargados.has(k)) { avisos.push({ fila: n, tipo: 'ya', txt: 'Pedido ' + pedido + ' ya estaba cargado: no se duplica' }); return; }
    } else {
      const hu = huella(e);
      if (huellas.has(hu)) avisos.push({ fila: n, tipo: 'parecido', txt: 'Parecido a un envío cargado el ' + huellas.get(hu) });
    }
    const prov = norm(val(f, 'provincia'));
    if (prov && !DENTRO_AMBA.test(prov)) avisos.push({ fila: n, tipo: 'fuera', txt: 'Provincia ' + val(f, 'provincia') + ': fuera de la zona de reparto' });
    const t = normTel(e.tel);
    if (!e.tel) avisos.push({ fila: n, tipo: 'sinTel', txt: 'Sin teléfono' });
    else if (t.excel) avisos.push({ fila: n, tipo: 'excel', txt: 'Excel cambió el teléfono a ' + e.tel });
    else if (!t.ok) avisos.push({ fila: n, tipo: 'telRaro', txt: 'Teléfono raro (' + e.tel + ')' });
    else if (t.supuesto) avisos.push({ fila: n, tipo: 'telArea', txt: 'Teléfono sin código de área: se tomó 11' });
    e.fila = n;
    envios.push(e);
  });
  if (repetidas) avisos.unshift({ fila: 0, tipo: 'junto', txt: repetidas + (repetidas === 1 ? ' fila era otro producto' : ' filas eran otros productos') + ' de un pedido ya leído: se juntaron en un solo envío' });
  return { envios, errores, avisos };
}
// Para avisar de posibles repetidos cuando la planilla no trae número de pedido.
export const huella = e => norm(e.destinatario) + '|' + norm(String(e.direccion).replace(/\s+\S{1,3}$/, ''));

// Filas con error, para bajarlas, corregirlas y volver a subirlas.
export function csvErrores(encabezado, errores) {
  const c = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  return 'sep=;\r\n' + [['Error'].concat(encabezado).map(c).join(';')].concat(errores.map(e => [e.txt].concat(e.crudo || []).map(c).join(';'))).join('\r\n');
}

export const MAX_IMPORT = 500;

// Agrupa avisos parecidos: "17 sin teléfono (filas 2, 19, 36…)".
const TITULOS = {
  sinTel: ['sin teléfono: el chofer no va a poder avisarle por WhatsApp', 'sin teléfono: el chofer no va a poder avisarles por WhatsApp'],
  telRaro: ['con un teléfono que no parece de Argentina: revisalo', 'con un teléfono que no parece de Argentina: revisalos'],
  excel: ['con el teléfono cambiado por Excel (quedó como 5,49E+12): corregilo en la planilla', 'con el teléfono cambiado por Excel (quedó como 5,49E+12): corregilos en la planilla'],
  telArea: ['con teléfono sin código de área: se tomó 11', 'con teléfono sin código de área: se tomó 11'],
  ya: ['ya estaba cargado: no se duplica', 'ya estaban cargados: no se duplican'],
  parecido: ['parecido a uno ya cargado (mismo nombre y dirección): revisá que no sea repetido', 'parecidos a otros ya cargados (mismo nombre y dirección): revisá que no sean repetidos'],
  fuera: ['fuera de la zona de reparto según la provincia', 'fuera de la zona de reparto según la provincia'],
  otraDir: ['repetido con otra dirección: quedó la primera', 'repetidos con otra dirección: quedó la primera'] };
export function agruparAvisos(avisos) {
  const g = {}, out = [];
  avisos.forEach(a => { if (!TITULOS[a.tipo]) return out.push({ txt: a.txt, filas: a.fila ? [a.fila] : [] }); (g[a.tipo] ||= []).push(a.fila); });
  Object.entries(g).forEach(([t, filas]) => out.push({ txt: filas.length + ' ' + (filas.length === 1 ? 'pedido ' + TITULOS[t][0] : 'pedidos ' + TITULOS[t][1]), filas, tipo: t }));
  return out;
}
