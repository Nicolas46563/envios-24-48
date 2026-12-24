// Copia de control: trae los envíos de Firebase a esta planilla cada 15 minutos (de 8 a 22 h).
// La web sigue siendo el registro en tiempo real; la planilla es para mirar, filtrar y armar reportes.
// Se instala una sola vez: ver LEEME.md en esta carpeta.

const PROYECTO = 'envios-24-48';
const HOJA = 'Envíos';
const DIAS = 7;            // cuántos días hacia atrás se copian
const DESDE_HORA = 8, HASTA_HORA = 22;

const COLUMNAS = ['Código', 'Día', 'Vendedor', 'Destinatario', 'Dirección', 'Barrio', 'CP', 'Teléfono', 'Zona',
  'Estado', 'Rider', 'Retirado', 'Entregado', 'Intentos', 'Actualizado'];

function instalar() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('copiar').timeBased().everyMinutes(15).create();
  copiar(true);
}

function copiar(forzar) {
  const h = Number(Utilities.formatDate(new Date(), 'America/Argentina/Buenos_Aires', 'H'));
  if (forzar !== true && (h < DESDE_HORA || h >= HASTA_HORA)) return;
  const desde = Utilities.formatDate(new Date(Date.now() - (DIAS - 1) * 864e5), 'America/Argentina/Buenos_Aires', 'yyyy-MM-dd');
  const url = 'https://firestore.googleapis.com/v1/projects/' + PROYECTO + '/databases/(default)/documents:runQuery';
  const cuerpo = { structuredQuery: { from: [{ collectionId: 'paquetes' }],
    where: { fieldFilter: { field: { fieldPath: 'dia' }, op: 'GREATER_THAN_OR_EQUAL', value: { stringValue: desde } } } } };
  const r = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify(cuerpo),
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('Firebase respondió ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 300));
  const paquetes = JSON.parse(r.getContentText()).filter(x => x.document).map(x => valor({ mapValue: x.document }));
  paquetes.sort((a, b) => (a.creado || 0) - (b.creado || 0));
  const ahora = new Date();
  const filas = paquetes.map(p => [p.codigo, p.dia, p.vendedor, p.destinatario, p.direccion, p.barrio, p.cp || '', p.tel || '', p.zona || '',
    estado(p), (p.entregado && p.entregado.chofer) || tenedor(p) || '', fecha(p.retirado && p.retirado.t), fecha(p.entregado && p.entregado.t),
    (p.intentos || []).length, ahora]);
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName(HOJA) || ss.insertSheet(HOJA);
  sh.clearContents();
  sh.getRange(1, 1, 1, COLUMNAS.length).setValues([COLUMNAS]).setFontWeight('bold');
  if (filas.length) sh.getRange(2, 1, filas.length, COLUMNAS.length).setValues(filas);
  sh.setFrozenRows(1);
}

// Firestore devuelve cada valor con su tipo: esto lo convierte en datos comunes.
function valor(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return new Date(v.timestampValue).getTime();
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(valor);
  if ('mapValue' in v) { const o = {}, f = v.mapValue.fields || {}; Object.keys(f).forEach(k => o[k] = valor(f[k])); return o; }
  return null;
}
const fecha = t => t ? new Date(t) : '';
function tenedor(p) {
  if (!p.retirado || p.entregado || (p.devolucion && p.devolucion.hecha)) return null;
  const ps = p.pases || []; if (ps.length) { const u = ps[ps.length - 1]; return u.tipo === 'deposito' ? 'Depósito' : u.a; }
  return p.retirado.chofer;
}
function estado(p) {
  if (p.entregado) return 'Entregado';
  if (p.devolucion && p.devolucion.hecha) return 'Devuelto';
  if (p.devolucion) return 'Para devolver';
  if ((p.intentos || []).length) return 'Reintentar';
  if (p.retirado) return 'En camino';
  return 'Sin retirar';
}
