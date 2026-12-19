// Ubicar direcciones en el mapa y ordenar recorridos. Sin claves ni costo:
// 1) Georef (servicio oficial de normalización de direcciones de Argentina), por lotes de hasta 1000.
// 2) Si Georef no devuelve coordenadas, Photon (buscador libre sobre OpenStreetMap), de a una y despacio.
export const GEOREF = 'https://apis.datos.gob.ar/georef/api/v2.0/direcciones';
export const PHOTON = 'https://photon.komoot.io/api/';
// Rectángulo aproximado del AMBA: lo que cae fuera se descarta por dudoso.
const AMBA = { latMin: -35.3, latMax: -34.2, lngMin: -59.2, lngMax: -57.8 };
export const enAmba = c => !!c && c.lat > AMBA.latMin && c.lat < AMBA.latMax && c.lng > AMBA.lngMin && c.lng < AMBA.lngMax;

const CABA = /^(caba|capital|capital federal|ciudad autonoma.*|ciudad de buenos aires|buenos aires ciudad|cdad.*buenos aires|cba)$/i;
const BARRIOS_CABA = new Set(['agronomia', 'almagro', 'balvanera', 'barracas', 'belgrano', 'boedo', 'caballito', 'chacarita', 'coghlan', 'colegiales', 'constitucion', 'flores', 'floresta', 'la boca', 'boca', 'la paternal', 'paternal', 'liniers', 'mataderos', 'monte castro', 'montserrat', 'monserrat', 'nueva pompeya', 'pompeya', 'nunez', 'palermo', 'parque avellaneda', 'parque chacabuco', 'parque chas', 'parque patricios', 'puerto madero', 'recoleta', 'retiro', 'saavedra', 'san cristobal', 'san nicolas', 'san telmo', 'velez sarsfield', 'versalles', 'villa crespo', 'villa del parque', 'villa devoto', 'devoto', 'villa general mitre', 'villa lugano', 'lugano', 'villa luro', 'villa ortuzar', 'villa pueyrredon', 'villa real', 'villa riachuelo', 'villa santa rita', 'villa soldati', 'villa urquiza', 'microcentro', 'once', 'abasto', 'barrio norte', 'palermo soho', 'palermo hollywood', 'belgrano r', 'belgrano c']);
const sinTildes = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\./g, '').replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
export const esCaba = barrio => {
  const b = sinTildes(barrio);
  if (!b || CABA.test(b) || BARRIOS_CABA.has(b) || / caba$/.test(b) || /^(palermo|belgrano|villa) /.test(b) && BARRIOS_CABA.has(b.split(' ').slice(0, 2).join(' '))) return true;
  const sinPref = b.replace(/^(barrio|bo) /, '');
  return BARRIOS_CABA.has(sinPref) || BARRIOS_CABA.has(b.split(' ')[0]) && ['palermo', 'belgrano', 'recoleta', 'caballito'].includes(b.split(' ')[0]);
};
// ¿El resultado del mapa cae en la localidad pedida? Evita pinchar "Mitre 450" de otro partido.
export function mismaZona(barrio, pr) {
  const lugar = sinTildes([pr.city, pr.county, pr.district, pr.locality, pr.state].filter(Boolean).join(' '));
  if (esCaba(barrio)) return /ciudad autonoma de buenos aires|comuna/.test(lugar);
  const b = sinTildes(barrio).replace(/^(barrio|bo|partido de) /, '');
  return !!b && b.split(' ').filter(w => w.length > 3).some(w => lugar.includes(w));
}
export const esExacta = p => p && (p.geo === 'georef' || p.geo === 'mapa');

// "Av. Rivadavia 5000 3°B" -> "Av. Rivadavia 5000": Georef y Photon no entienden piso y depto.
export function calleYAltura(dir) {
  let s = String(dir || '').replace(/\s+/g, ' ').trim();
  s = s.replace(/\b(n[°º]|nro\.?|num\.?|numero|número)\s*(?=\d)/gi, '').replace(/\s+n\s+(?=\d)/i, ' ');
  s = s.replace(/[,\s]+(piso|p\.|dpto\.?|depto\.?|dto\.?|departamento|torre|casa|lote|of\.?|oficina|pb|planta baja|timbre|local)\b.*$/i, '');
  s = s.replace(/,.*$/, '');
  const m = s.match(/^(.*\d+)\s+\d{1,2}\s*[°º]?\s*[a-z]{0,2}$/i);
  return (m ? m[1] : s).trim();
}

export function consultaGeoref(p) {
  const q = { direccion: calleYAltura(p.direccion), max: 1, campos: 'nomenclatura,ubicacion.lat,ubicacion.lon' };
  if (esCaba(p.barrio)) q.provincia = '02';
  else q.localidad_censal = p.barrio;
  return q;
}

const pausa = ms => new Promise(r => setTimeout(r, ms));

// Devuelve [{lat,lng,fuente,norm}|null] en el mismo orden que `lista`.
export async function geocodificar(lista, { fetch: f = fetch, avance = () => {}, pausaPhoton = globalThis.__pausaPhoton ?? 400 } = {}) {
  const out = lista.map(() => null);
  for (let i = 0; i < lista.length; i += 1000) {
    const tramo = lista.slice(i, i + 1000);
    try {
      const r = await f(GEOREF, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ direcciones: tramo.map(consultaGeoref) }) });
      const j = await r.json();
      (j.resultados || []).forEach((res, k) => {
        const d = res && res.direcciones && res.direcciones[0];
        const u = d && d.ubicacion;
        if (u && u.lat != null && u.lon != null) {
          const c = { lat: +(+u.lat).toFixed(5), lng: +(+u.lon).toFixed(5), fuente: 'georef', norm: d.nomenclatura || '' };
          if (enAmba(c)) out[i + k] = c;
        }
      });
    } catch {}
    avance(Math.min(i + 1000, lista.length), lista.length, 'georef');
  }
  const faltan = out.map((c, i) => c ? -1 : i).filter(i => i >= 0);
  let hechos = 0;
  for (const i of faltan) {
    const p = lista[i];
    const q = calleYAltura(p.direccion) + ', ' + (esCaba(p.barrio) ? 'Ciudad Autónoma de Buenos Aires' : p.barrio + ', Buenos Aires') + ', Argentina';
    try {
      const r = await f(PHOTON + '?limit=1&lat=-34.61&lon=-58.44&q=' + encodeURIComponent(q));
      const j = await r.json();
      const ft = j.features && j.features[0];
      if (ft && ft.geometry) {
        const [lng, lat] = ft.geometry.coordinates;
        const pr = ft.properties || {};
        const c = { lat: +lat.toFixed(5), lng: +lng.toFixed(5), fuente: pr.housenumber ? 'mapa' : 'mapa-calle', norm: [pr.street || pr.name, pr.housenumber, pr.district || pr.locality || pr.city].filter(Boolean).join(' ') };
        if (enAmba(c) && mismaZona(p.barrio, pr)) out[i] = c;
      }
    } catch {}
    hechos++; avance(hechos, faltan.length, 'mapa');
    if (pausaPhoton) await pausa(pausaPhoton);
  }
  return out;
}

// ---------- distancias y recorrido ----------
export function km(a, b) {
  const R = 6371, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
// En la ciudad se maneja por cuadras: la distancia real es ~1,3 veces la línea recta.
export const FACTOR_CALLE = 1.3;
export function largo(inicio, paradas) {
  let t = 0, prev = inicio;
  for (const p of paradas) { if (prev) t += km(prev, p); prev = p; }
  return t * FACTOR_CALLE;
}

// Vecino más cercano + mejora 2-opt. Recorrido abierto: sale de `inicio` y termina en la última parada.
export function ordenarRecorrido(paradas, inicio) {
  const pts = paradas.filter(p => p && p.lat != null && p.lng != null);
  if (pts.length < 2) return pts.slice();
  let ruta = [], libres = pts.slice(), act = inicio || pts[0];
  if (!inicio) { ruta.push(libres.shift()); act = ruta[0]; }
  while (libres.length) {
    let mj = 0, md = Infinity;
    for (let j = 0; j < libres.length; j++) { const d = km(act, libres[j]); if (d < md) { md = d; mj = j; } }
    act = libres.splice(mj, 1)[0]; ruta.push(act);
  }
  const P = inicio ? [inicio, ...ruta] : ruta, n = P.length;
  const d = (i, j) => (i < 0 || j >= n) ? 0 : km(P[i], P[j]);
  let mejoro = true, vueltas = 0;
  while (mejoro && vueltas++ < 50) {
    mejoro = false;
    for (let i = inicio ? 1 : 0; i < n - 1; i++) {
      for (let k = i + 1; k < n; k++) {
        const antes = d(i - 1, i) + (k + 1 < n ? d(k, k + 1) : 0);
        const desp = d(i - 1, k) + (k + 1 < n ? d(i, k + 1) : 0);
        if (desp + 1e-9 < antes) { const seg = P.slice(i, k + 1).reverse(); P.splice(i, seg.length, ...seg); mejoro = true; }
      }
    }
  }
  return inicio ? P.slice(1) : P;
}

// Reparte paradas entre choferes por sectores alrededor del centro, con cantidades parejas.
export function repartir(paradas, n, centro) {
  const pts = paradas.filter(p => p && p.lat != null);
  if (n <= 1 || !pts.length) return [pts];
  const c = centro || { lat: pts.reduce((s, p) => s + p.lat, 0) / pts.length, lng: pts.reduce((s, p) => s + p.lng, 0) / pts.length };
  const ang = p => Math.atan2(p.lat - c.lat, (p.lng - c.lng) * Math.cos(c.lat * Math.PI / 180));
  const orden = pts.slice().sort((a, b) => ang(a) - ang(b));
  // Empezar el barrido en el hueco angular más grande para no partir un grupo al medio.
  let corte = 0, hueco = -1;
  for (let i = 0; i < orden.length; i++) {
    const a1 = ang(orden[i]), a2 = i + 1 < orden.length ? ang(orden[i + 1]) : ang(orden[0]) + 2 * Math.PI;
    if (a2 - a1 > hueco) { hueco = a2 - a1; corte = i + 1; }
  }
  const rot = orden.slice(corte).concat(orden.slice(0, corte));
  const grupos = Array.from({ length: n }, () => []);
  rot.forEach((p, i) => grupos[Math.min(n - 1, Math.floor(i * n / rot.length))].push(p));
  return grupos;
}

// Lo que se le pasa a Google Maps: coordenadas solo si la ubicación es exacta; si no, la dirección escrita.
export const destinoMaps = p => esExacta(p) && p.lat != null ? p.lat + ',' + p.lng : (calleYAltura(p.direccion) + ', ' + (p.barrio || '') + ', ' + (esCaba(p.barrio) ? 'CABA' : 'Buenos Aires'));
// Links de Google Maps por tramos: en el navegador del celular entran 3 paradas intermedias + destino.
export function tramosGoogle(paradas, porTramo = 4) {
  const q = destinoMaps;
  const out = [];
  for (let i = 0; i < paradas.length; i += porTramo) {
    const t = paradas.slice(i, i + porTramo), dest = t[t.length - 1], medio = t.slice(0, -1);
    let u = 'https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=' + encodeURIComponent(q(dest));
    if (medio.length) u += '&waypoints=' + medio.map(p => encodeURIComponent(q(p))).join('%7C');
    out.push({ desde: i + 1, hasta: i + t.length, url: u });
  }
  return out;
}
