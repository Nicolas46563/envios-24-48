// Prueba la app con un DOM y una base de datos falsos.
const els = {};
const mk = (id) => ({ id, _h:'', value:'', hidden:false, disabled:false, textContent:'', className:'', dataset:{}, required:false, selectionStart:0,
  set innerHTML(v){ this._h=v; }, get innerHTML(){ return this._h; }, onclick:null, onsubmit:null, oninput:null, onchange:null,
  addEventListener(ev,f){ (this._ev ||= {})[ev]=f; }, querySelector(){ return {classList:{add(){},remove(){}}, onclick:null}; }, querySelectorAll(sel){ return qsa(this, sel); },
  contains(){ return true; }, focus(){}, setSelectionRange(){}, reset(){}, appendChild(){}, remove(){}, setAttribute(){} });
const app = mk('app'), barra = mk('barra'), esc = mk('escaner');
function qsa(root, sel){
  const m = sel.match(/^\[data-([a-z]+)\]$/); if(!m) return [];
  const out=[]; const re=new RegExp('data-'+m[1]+'="([^"]*)"','g'); let r;
  const html = root._h + (root===app ? '' : '');
  while((r=re.exec(html))){ const key='q:'+m[1]+':'+r[1]+':'+out.length; const e = els[key] ||= mk(key); e.dataset={[m[1]]:r[1].replace(/&amp;/g,'&')}; out.push(e); }
  return out;
}
const allHtml = () => app._h + barra._h + esc._h;
global.document = { getElementById: id => id==='app'?app : id==='barra'?barra : id==='escaner'?esc : (allHtml().includes('id="'+id+'"') ? (els[id] ||= mk(id)) : null),
  activeElement:null, createElement: () => mk('x'), head:{appendChild(){}}, body:{appendChild(){}}, querySelector: () => null };
let h = '';
const listeners = {};
global.addEventListener = (e,f) => listeners[e]=f;
global.location = { origin:'https://nicolas46563.github.io', pathname:'/envios-24-48/', get hash(){return h;}, set hash(v){ h = v.startsWith('#')?v:'#'+v; setTimeout(()=>listeners.hashchange&&listeners.hashchange(),0); }, reload(){ } };
const ls = {}; global.localStorage = { getItem:k=>ls[k]??null, setItem:(k,v)=>ls[k]=String(v), removeItem:k=>delete ls[k] };
Object.defineProperty(globalThis,"navigator",{value:{vibrate(){return true;}},configurable:true});
global.window = global; global.fetch = async () => ({ json: async () => ({ resultados: [], features: [] }) }); globalThis.__pausaPhoton = 0; globalThis.__pintarMs = 0; global.setTimeout = setTimeout; global.clearTimeout = clearTimeout;
// QR falso: 21x21 con patrón
global.qrcode = () => ({ addData(){}, make(){}, getModuleCount:()=>21, isDark:(r,c)=>(r*c)%3===0 });

// base falsa
const db = { usuarios:{}, paquetes:{} }; const subs = [];
let actual = null, userCb = null, denegar = false;
const emitir = () => subs.forEach(s => s.cb(Object.values(db.paquetes).filter(p => s.dias.includes(p.dia) && (!s.vendedor || p.vendedor===s.vendedor)).map(p=>JSON.parse(JSON.stringify(p)))));
const writes = [];
const api = {
  onUser: cb => { userCb = cb; cb(actual); return () => {}; },
  login: async () => {}, logout: async () => { actual=null; userCb(null); },
  getPerfil: async e => db.usuarios[e] ? { id:e, ...db.usuarios[e] } : null,
  crearDueno: async (e,n) => { if (e!=='nico@gmail.com') throw new Error('denied'); db.usuarios[e]={nombre:n,rol:'admin'}; },
  escucharPaquetes: (o, cb) => { const s={...o,cb}; subs.push(s); setTimeout(()=>emitir(),0); return ()=>{ subs.splice(subs.indexOf(s),1); }; },
  getPaquete: async id => db.paquetes[id] ? JSON.parse(JSON.stringify(db.paquetes[id])) : null,
  crearEnvios: async l => { l.forEach(({paquete:p}) => { db.paquetes[p.id]=JSON.parse(JSON.stringify(p)); writes.push(['crear',p.id]); }); emitir(); },
  actualizarSeg: async () => {}, desmarcarHecho: async () => {}, pedidosCargados: async () => new Set(), escucharMensajes: () => () => {}, enviarMensaje: async () => {}, guardarRecorrido: async () => {}, marcarHecho: async () => {}, escucharSeg: () => () => {}, escucharRecorrido: () => () => {}, asignar: async () => {},
  crearPaquete: async p => { db.paquetes[p.id]=JSON.parse(JSON.stringify(p)); writes.push(['crear',p.id]); emitir(); },
  actualizar: async (id,d) => { if(denegar) { const e=new Error('x'); e.code='permission-denied'; throw e; } Object.assign(db.paquetes[id], JSON.parse(JSON.stringify(d))); writes.push(['upd',id,Object.keys(d).join(',')]); emitir(); },
  agregarIntento: async (id,it,extra) => { (db.paquetes[id].intentos ||= []).push(JSON.parse(JSON.stringify(it))); Object.assign(db.paquetes[id], JSON.parse(JSON.stringify(extra||{}))); writes.push(['intento',id,it.motivo]); emitir(); },
  agregarPase: async (id,p) => { (db.paquetes[id].pases ||= []).push(JSON.parse(JSON.stringify(p))); writes.push(['pase',id,p.tipo,p.de+'>'+p.a]); emitir(); },
  borrarPaquete: async id => { delete db.paquetes[id]; emitir(); },
  escucharUsuarios: cb => { const f=()=>cb(Object.entries(db.usuarios).map(([id,u])=>({id,...u}))); f(); api._uf=f; return ()=>{}; },
  guardarUsuario: async (e,d) => { db.usuarios[e]=d; api._uf && api._uf(); },
  borrarUsuario: async e => { delete db.usuarios[e]; api._uf && api._uf(); }
};
const strip = s => s.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
const R = () => strip(app._h);
const tick = (n=3) => new Promise(r => { let i=0; const f=()=> ++i>=n ? r() : setTimeout(f,0); setTimeout(f,0); });
const ok = (c,m) => { if(!c){ console.log('FALLA:',m); process.exitCode=1; } else console.log('ok -',m); };

const m = await import('./app.js');
// utilidades
ok(m.codigoDe('https://x.github.io/e/#p/ENV-K3P7R')==='ENV-K3P7R','codigo desde URL');
ok(m.codigoDe('env-k3p7r')==='ENV-K3P7R','codigo minúsculas');
ok(m.codigoDe('hola')===null,'codigo inválido');
ok(m.telWa('11 2345-6789')==='5491123456789','tel 10 digitos');
ok(m.telWa('+54 11 2345 6789')==='5491123456789','tel +54');
ok(m.telWa('011 2345 6789')==='5491123456789','tel 011');

const login = async (email, nombre) => { actual = email ? { email, nombre } : null; subs.length=0; userCb(actual); await tick(6); };
m.iniciar(api); await tick();
ok(R().includes('Entrar con Google'),'login');
await login('nico@gmail.com','Nicolas Sanchez');
ok(R().includes('Falta tu acceso'),'sin perfil');
await document.getElementById('dueno').onclick(); await login('nico@gmail.com','Nicolas Sanchez');
ok(R().includes('Panel') && barra._h.includes('Usuarios'),'admin ve panel');
// crear paquete
const set=(id,v)=>{ document.getElementById(id).value=v; };
set('nd','Nicolas Sanchez'); set('ndir','Senillosa 58 3A'); set('nentre',''); set('nbar','Caballito'); set('ntel','11 5555 1234'); set('nven','Mate y Tea'); set('nbul','1'); set('nzona','CABA · 24 h'); set('nrdir','Senillosa 58 3A, Caballito'); set('nrtel','11 4444 0000'); set('ncp','c1424');
await document.getElementById('fnuevo').onsubmit({preventDefault(){}, target:{querySelector:()=>mk('b')}}); await tick(6);
const id1 = Object.keys(db.paquetes)[0];
ok(/^ENV-[A-Z0-9]{6}$/.test(id1) && h==='#etiqueta/'+id1,'crea paquete y abre etiqueta '+id1);
ok((app._h.match(/<svg/g)||[]).length===2 && app._h.includes('<b>Cliente</b>') && app._h.includes('<b>Rider</b>'),'etiqueta con QR del rider y del cliente');
ok(app._h.includes('<svg') && app._h.includes('Senillosa 58 3A') && R().includes('pedíselo al administrador'),'etiqueta con QR e instructivo');
ok(R().includes('Tel. 11 5555-1234') && R().includes('Si no se puede entregar, devolver a') && R().includes('Mate y Tea · Senillosa 58 3A, Caballito · Tel. 11 4444-0000'),'etiqueta con teléfono del destinatario y datos de devolución');
ok(m.telVer('1140883819')==='11 4088-3819' && m.telVer('+54 9 11 5162 8410')==='11 5162-8410' && m.telVer('2215551234')==='221 555-1234' && m.telVer('x12')==='x12','teléfono legible');
ok(m.regionDe({cp:'B1646', barrio:'San Fernando', zona:'CABA · 24 h'}).startsWith('GBA') && m.regionDe({cp:'1646'}).startsWith('GBA') && m.regionDe({cp:'1424'})==='CABA' && m.regionDe({cp:'', barrio:'Caballito'})==='CABA' && m.regionDe({barrio:'San Fernando'}).startsWith('GBA'),'región por CP o barrio');
ok(R().includes('Caballito · CP C1424') && app._h.includes('<div class="reg">CABA</div>'),'etiqueta con código postal y CABA/GBA');
ok(db.paquetes[id1].remitente?.tel==='11 4444 0000' && JSON.parse(ls['rem:mate y tea']).dir==='Senillosa 58 3A, Caballito','remitente guardado y recordado por vendedor');
{ const t0 = Date.now(), d0 = (await import('./app.js')).resumenDia;
  const L = [{ codigo:'ENV-A', destinatario:'Ana P', vendedor:'Mate y Tea', creado:t0, seg:'s1', retirado:{t:t0, chofer:'Rider Uno'}, entregado:{t:t0+30*60000, chofer:'Rider Uno'} },
             { codigo:'ENV-B', destinatario:'Beto Q', vendedor:'Otra', creado:t0, seg:'s2', retirado:{t:t0, chofer:'Rider Dos'}, intentos:[{t:t0, chofer:'Rider Dos', motivo:'ausente'}] },
             { codigo:'ENV-C', destinatario:'Caro R', vendedor:'Mate y Tea', creado:t0, seg:'s3' }];
  const dia = new Date(t0); const dd = dia.getFullYear()+'-'+String(dia.getMonth()+1).padStart(2,'0')+'-'+String(dia.getDate()).padStart(2,'0');
  const r = d0(L, dd, { s1:{ok:true,t:t0+31*60000} });
  ok(r.creados===3 && r.entregados===1 && r.fallidos===1 && r.sin===1 && r.camino===1 && r.confirmados===1 && r.promedioMin===30 && r.riders['Rider Uno'].entregados===1 && r.riders['Rider Dos'].enMano===1 && r.vendedores['Mate y Tea'].activos===1,'tablero: resumen del día');
  const csv = m.csvDe(m.filasExcel(L, { s1:{ok:true} }));
  ok(csv.split('\n').length===4 && csv.includes('Cliente confirmó') && csv.includes('ENV-A;') && /ENV-A.*;Sí$/m.test(csv),'tablero: exportación a Excel'); }
if (process.env.ETQ_OUT) (await import('node:fs')).writeFileSync(process.env.ETQ_OUT, app._h);
// segundo paquete
h='#panel'; listeners.hashchange(); await tick();
set('nd','Diego Romero'); set('ndir','Av. Corrientes 4300'); set('nbar','Almagro'); set('ntel',''); set('nven','Vendedor 2');
await document.getElementById('fnuevo').onsubmit({preventDefault(){}, target:{querySelector:()=>mk('b')}}); await tick(6);
const id2 = Object.keys(db.paquetes).find(k=>k!==id1);
h='#imprimir'; listeners.hashchange(); await tick();
ok((app._h.match(/class="etq"/g)||[]).length===2,'imprimir 2 etiquetas');
// usuarios
h='#usuarios'; listeners.hashchange(); await tick();
set('uem','Agus@Gmail.com'); set('unom','Agustín'); set('urol','chofer'); set('uven','');
await document.getElementById('fusr').onsubmit({preventDefault(){}, target:{reset(){}}}); await tick();
set('uem','vende@gmail.com'); set('unom','Mate y Tea'); set('urol','vendedor'); set('uven','Mate y Tea');
await document.getElementById('fusr').onsubmit({preventDefault(){}, target:{reset(){}}}); await tick();
ok(db.usuarios['agus@gmail.com']?.rol==='chofer' && db.usuarios['vende@gmail.com']?.vendedor==='Mate y Tea','usuarios guardados');
// chofer Agustín
h=''; await login('agus@gmail.com','Agus G');
ok(R().includes('Mi ruta') && R().includes('Empezar retiro'),'chofer ve ruta');
document.getElementById('empezar').onclick(); await tick();
ok(JSON.parse(ls['lote:agus@gmail.com']).on===true,'retiro en curso');
// escáner sin cámara (no hay mediaDevices)
ok(esc._h.includes('No se pudo abrir la cámara') || esc._h.includes('Acercá'),'escáner abre/avisa sin cámara');
set('ecodi', id1); await document.getElementById('ecod').onsubmit({preventDefault(){}}); await tick(6);
ok(JSON.parse(ls['lote:agus@gmail.com']).ids.includes(id1),'código escrito en el escáner se suma');
document.getElementById('ecerrar').onclick(); await tick();
// cámara del celular: abre #p/ID sin bandera -> se suma
h='#p/'+id1; listeners.hashchange(); await tick(8);
ok(h==='#ruta' && R().includes('Sumado '+id1),'QR por cámara del celular se suma');
h='#p/'+id2; listeners.hashchange(); await tick(8);
ok(R().includes('Retiré todos (2)'),'lista con 2');
await document.getElementById('todos').onclick(); await tick(6);
ok(db.paquetes[id1].retirado?.chofer==='Agustín' && db.paquetes[id2].retirado?.chofer==='Agustín','retiré todos guarda');
ok(R().includes('Registrados 2 paquetes') && R().includes('2 para hoy'),'mensaje y lista mía');
h='#p/'+id1+'/a'; listeners.hashchange(); await tick(6); ok(app._h.includes('wa.me/5491155551234'),'whatsapp con número'); h='#ruta'; listeners.hashchange(); await tick(6);
// abrir directo y entregar
h='#p/'+id1+'/a'; listeners.hashchange(); await tick(6);
ok(R().includes('Entregué') && R().includes('Dejar en depósito'),'paquete propio muestra Entregué');
await document.getElementById('bent').onclick(); await tick(6);
ok(db.paquetes[id1].entregado?.chofer==='Agustín','entregado guardado');
// dejar id2 en depósito
h='#p/'+id2+'/a'; listeners.hashchange(); await tick(6);
await document.getElementById('bdep').onclick(); await tick(6);
ok(m.tenedor(db.paquetes[id2])==='Depósito','depósito');
// admin lo toma
h=''; await login('nico@gmail.com','Nicolas Sanchez');
h='#p/'+id2+'/a'; listeners.hashchange(); await tick(6);
ok(R().includes('Está en el depósito') && R().includes('Lo tomo yo'),'admin ve depósito');
await document.getElementById('btomo').onclick(); await tick(6);
ok(m.tenedor(db.paquetes[id2])==='Nicolas Sanchez','admin lo tomó');
// error de permiso
denegar=true; h='#p/'+id2+'/a'; listeners.hashchange(); await tick(6);
await document.getElementById('bent').onclick(); await tick(6);
ok(document.getElementById('perr').textContent.includes('No se pudo guardar'),'error visible'); denegar=false;
// panel muestra historia
h='#panel'; listeners.hashchange(); await tick(6);
ok(R().includes('lo dejó en depósito') && R().includes('pasó de Depósito a Nicolas Sanchez') && R().includes('Ver como vendedor'),'panel con historial');
// vendedor
h=''; await login('vende@gmail.com','V');
ok(R().includes('Envíos de Mate y Tea') && R().includes(id1) && !R().includes(id2),'vendedor ve solo lo suyo');
ok(!barra._h.includes('Panel'),'vendedor sin panel');

// ---------- entregas fallidas ----------
h=''; await login('agus@gmail.com','Agus G');
// crear un tercer paquete como admin primero
h=''; await login('nico@gmail.com','Nicolas Sanchez'); h='#panel'; listeners.hashchange(); await tick();
set('nd','Lucía F'); set('ndir','Rivadavia 5120'); set('nentre',''); set('nbar','Caballito'); set('ntel','1155551234'); set('nven','Mate y Tea'); set('nbul','1'); set('nzona','CABA · 24 h');
await document.getElementById('fnuevo').onsubmit({preventDefault(){}, target:{querySelector:()=>mk('b')}}); await tick(6);
const id3 = Object.keys(db.paquetes).find(k=>k!==id1&&k!==id2);
h=''; await login('agus@gmail.com','Agus G');
h='#p/'+id3+'/a'; listeners.hashchange(); await tick(6);
await document.getElementById('bret').onclick(); await tick(6);
h='#p/'+id3+'/a'; listeners.hashchange(); await tick(6);
ok(R().includes('No pude entregar'),'botón No pude entregar');
const ffal = document.getElementById('ffal');
ffal.querySelector = (sel) => sel.includes('checked') ? {value:'ausente'} : mk('b');
set('fnota','timbre roto');
await ffal.onsubmit({preventDefault(){}}); await tick(6);
ok(db.paquetes[id3].intentos?.length===1 && !db.paquetes[id3].devolucion,'1er intento guardado, sigue en ruta');
ok(document.getElementById('avisofal').innerHTML.includes('wa.me/5491155551234'),'aviso al cliente por WhatsApp');
h='#ruta'; listeners.hashchange(); await tick(6);
ok(R().includes('Para otro día (1)') && R().includes('Falló hoy: no estaba'),'ruta deja el fallido de hoy para otro día');
h='#p/'+id3+'/a'; listeners.hashchange(); await tick(6);
ok(R().includes('pasa a devolución'),'aviso de 2° intento');
const ffal2 = document.getElementById('ffal'); ffal2.querySelector = (sel) => sel.includes('checked') ? {value:'no_atiende'} : mk('b');
set('fnota',''); await ffal2.onsubmit({preventDefault(){}}); await tick(6);
ok(db.paquetes[id3].intentos.length===2 && db.paquetes[id3].devolucion && !db.paquetes[id3].devolucion.hecha,'2° intento pasa a devolución');
h='#ruta'; listeners.hashchange(); await tick(6);
ok(R().includes('Para devolver (1)'),'ruta lista para devolver');
h='#p/'+id3+'/a'; listeners.hashchange(); await tick(6);
ok(R().includes('Devolví al vendedor'),'botón devolví');
await document.getElementById('bdev').onclick(); await tick(6);
ok(db.paquetes[id3].devolucion.hecha?.chofer==='Agustín' && m.tenedor(db.paquetes[id3])===null && m.estado(db.paquetes[id3])[1]==='Devuelto','devuelto');
// rechazo directo con id2? id2 lo tiene admin; usar admin
h=''; await login('nico@gmail.com','Nicolas Sanchez');
h='#panel'; listeners.hashchange(); await tick(6);
ok(R().includes('Devuelto') && R().includes('2° intento: No atendió'),'panel muestra devuelto e intentos');
h='#p/'+id2+'/a'; listeners.hashchange(); await tick(6);
const ffal3 = document.getElementById('ffal'); ffal3.querySelector = (sel) => sel.includes('checked') ? {value:'rechazado'} : mk('b');
await ffal3.onsubmit({preventDefault(){}}); await tick(6);
ok(db.paquetes[id2].devolucion && db.paquetes[id2].intentos.length===1,'rechazo pasa directo a devolución');
h='#panel'; listeners.hashchange(); await tick(6);
ok(/1 Para devolver/.test(R()),'contador para devolver');
// admin corrige dirección y saca de devolución
h='#p/'+id2+'/a'; listeners.hashchange(); await tick(6);
set('cdir','Av. Corrientes 4310'); set('centre','Medrano y Pringles'); set('cbar','Almagro'); set('ctel','');
document.getElementById('creint').checked = true;
await document.getElementById('fcor').onsubmit({preventDefault(){}}); await tick(6);
ok(db.paquetes[id2].direccion==='Av. Corrientes 4310' && db.paquetes[id2].devolucion===null,'corrige dirección y vuelve a reintentar');
// vendedor ve motivo
h=''; await login('vende@gmail.com','V');
ok(R().includes('Devuelto') && R().includes('No estaba'),'vendedor ve devolución y motivo');

console.log('fin');
process.exit(process.exitCode||0);
