const $=id=>document.getElementById(id);
const localDay=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Guayaquil',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const dayObj=d=>new Date(d+'T12:00:00Z');
const plus=(d,n)=>new Date(dayObj(d).valueOf()+n*86400000).toISOString().slice(0,10);
const sunday=d=>plus(d,-dayObj(d).getUTCDay());
const fmt=(d,o)=>new Intl.DateTimeFormat('es-EC',{...o,timeZone:'UTC'}).format(dayObj(d));
const mk=(tag,text,cls)=>{const x=document.createElement(tag);if(text!=null)x.textContent=text;if(cls)x.className=cls;return x};
const cats=['Hogar','Trabajo fuera de casa','Gimnasio','Actividades fuera de casa','Estudio','Salud','Otros'];
cats.forEach(c=>$('category').append(mk('option',c)));
let start=sunday(localDay()), days=[], loadVersion=0, current=null, draftId=null, lines=[], pen=null, busy=false, alertsVersion=0;
const canvas=$('drawing'), ctx=canvas.getContext('2d');
const status=(id,text='')=>{$(id).textContent=text;$(id).hidden=!text};
let config, session = null, refreshing = null, authBusy = false, sessionVersion = 0;
const sessionKey = 'day2day.auth.v1';
async function remote(url, method, headers, body) {
 const result = JSON.parse(await window.day2dayFetch(url, method, JSON.stringify(headers), body===undefined?'':JSON.stringify(body)));
 if(!result.status) throw Error('Sin respuesta del servidor. Revisa tu conexión e intenta de nuevo.');
 return result;
}
const auth = (path,body,access)=>remote(config.supabase_url+'/auth/v1/'+path,'POST',{
 apikey:config.supabase_publishable_key,'Content-Type':'application/json',...(access?{Authorization:'Bearer '+access}:{})
},body);
function setSession(s, generation=sessionVersion){
 if(generation!==sessionVersion)return;
 session = s?.access_token && s?.refresh_token ? {
   access_token:s.access_token, refresh_token:s.refresh_token, expires_at:s.expires_at||Math.floor(Date.now()/1000)+(s.expires_in||3600)
 } : null;
 try{session?localStorage.setItem(sessionKey,JSON.stringify(session)):localStorage.removeItem(sessionKey)}catch{}
}
function showAuth(message=''){
 sessionVersion++;setSession(null);
 $('authPanel').hidden=false;$('planner').hidden=true;$('bell').hidden=true;$('logout').hidden=true;
 $('editor').close();$('alertsDialog').close();days=[];loadVersion++;alertsVersion++;
 $('week').replaceChildren();$('alerts').replaceChildren();$('entry').reset();lines=[];current=null;
 status('authStatus',message);
}
async function token(always=false){
 if(!session)return null;
 if(!always&&session.expires_at>Date.now()/1000+45)return session.access_token;
 if(!refreshing){
   const gen=sessionVersion, refresh=session.refresh_token;
   refreshing=(async()=>{
     const r=await auth('token?grant_type=refresh_token',{refresh_token:refresh});
     if(gen!==sessionVersion)return null;
     if(r.status>=500||r.status===429)throw Error('No se pudo renovar la sesión. Intenta nuevamente.');
     if(r.status!==200){showAuth('Tu sesión expiró. Vuelve a iniciar sesión.');return null}
     setSession(r.data,gen);return session?.access_token;
   })().finally(()=>{refreshing=null});
 }
 return refreshing;
}
async function api(path,method='GET',data){
 const generation=sessionVersion;
 const run=async access=>{
   if(!access||generation!==sessionVersion)throw Error('Vuelve a iniciar sesión.');
   return Day2dayData.request(config.supabase_url,config.supabase_publishable_key,access,remote,path,method,data);
 };
 let r=await run(await token());
 if(r.status===401)r=await run(await token(true));
 if(generation!==sessionVersion)throw Error('La sesión cambió.');
 if(r.status===401||r.status===403){const m=r.data.error||'Esta cuenta no tiene acceso.';showAuth(m);throw Error(m)}
 if(r.status>=400)throw Error(r.data.error||'No se pudo completar la operación.');
 return r.data;
}
async function openPlanner(){
 await api('session');
 $('authPanel').hidden=true;$('planner').hidden=false;$('bell').hidden=false;$('logout').hidden=false;
 load();refreshAlerts();
}
function authLock(on){
 authBusy=on;$('login').disabled=on;$('signup').disabled=on;
}
async function submitAuth(mode){
 if(authBusy||!$('authForm').reportValidity())return;
 const email=$('email').value.trim(),password=$('password').value;
 if(mode==='signup'&&password.length<8){status('authStatus','Usa al menos 8 caracteres en la contraseña.');return}
 authLock(true);status('authStatus',mode==='signup'?'Creando cuenta…':'Iniciando sesión…');
 try{
  const gen=sessionVersion;
  const path=mode==='signup'?'signup?redirect_to='+encodeURIComponent(new URL('./',location.href).href):'token?grant_type=password';
  const r=await auth(path,{email,password});
  if(r.status>=400)throw Error(r.data.error_code==='email_not_confirmed'?'Confirma tu correo antes de entrar.':
    r.status===429?'Demasiados intentos. Espera un momento y vuelve a probar.':
    mode==='signup'?'No se pudo crear la cuenta o enviar la confirmación. Contacta a quien administra el planificador.':'No se pudo iniciar sesión. Revisa tu correo y contraseña.');
  $('password').value='';
  if(gen!==sessionVersion)return;
  if(!r.data.access_token){status('authStatus','Revisa tu correo para confirmar la cuenta y luego inicia sesión aquí.');return}
  setSession(r.data,gen);
  await openPlanner();
 }catch(e){status('authStatus',e.message)}finally{authLock(false)}
}
$('authForm').onsubmit=e=>{e.preventDefault();submitAuth('login')};
$('signup').onclick=()=>submitAuth('signup');
$('logout').onclick=()=>{
 const access=session?.access_token;showAuth('');
 if(access)auth('logout?scope=local',undefined,access).catch(()=>{});
};
async function init(){
 try{
  const r=await fetch('./config.json',{cache:'no-store'});
  config=await r.json();
  const u=new URL(config.supabase_url);
  if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash||
     !/^sb_publishable_[A-Za-z0-9_-]+$/.test(config.supabase_publishable_key||''))throw Error('Configuración no válida.');
  config.supabase_url=u.origin;
  authLock(false);
  // Auth confirmation links can contain bearer tokens: discard the fragment
  // and require a normal password sign-in instead of trusting redirect data.
  if(location.hash.includes('access_token=')||location.hash.includes('error='))history.replaceState(null,'',location.pathname+location.search);
  try{session=JSON.parse(localStorage.getItem(sessionKey)||'null')}catch{}
  if(session){try{await openPlanner()}catch(e){status('authStatus',e.message)}}
  else status('authStatus','');
 }catch(e){status('authStatus',e.message)}
}
let started=false;
const startApp=()=>{if(!started){started=true;init()}};
if(window.day2dayFetch)startApp();
else window.addEventListener('day2day-transport-ready',startApp,{once:true});
setTimeout(()=>{if(!started)status('authStatus','No se pudo cargar el inicio de sesión. Recarga la página.');},25000);
function titles(){
 $('weekTitle').textContent=fmt(start,{day:'numeric',month:'short'})+' al '+fmt(plus(start,6),{day:'numeric',month:'short',year:'numeric'});
}
function paint(){
 titles();const filter=$('filter').value, today=localDay(), columns=[];
 const n=days.filter(a=>a.state==='done').length;
 $('summary').textContent=days.length?(days.length-n)+' planificadas · '+n+' realizadas':'Aún no hay actividades esta semana.';
 for(let i=0;i<7;i++){
   const date=plus(start,i), panel=mk('article',null,'day'+(date===today?' today':'')), head=mk('div',null,'dayHead');
   const title=mk('h3',fmt(date,{weekday:'short'}));title.append(mk('b',fmt(date,{day:'numeric'})));
   const add=mk('button','+');add.type='button';add.setAttribute('aria-label','Agregar actividad el '+fmt(date,{weekday:'long',day:'numeric'}));add.onclick=()=>edit(null,date);
   head.append(title,add);panel.append(head);
   const records=days.filter(a=>a.day===date&&(!filter||(filter==='important'?a.important:a.state===filter)));
   if(!records.length)panel.append(mk('p',filter?'Sin coincidencias':'Sin actividades','empty'));
   for(const a of records){
      const tile=mk('button',null,'tile'+(a.important?' marked':'')+(a.state==='done'?' done':''));tile.type='button';tile.id='activity-'+a.id;
      tile.append(mk('small',a.category),mk('strong',a.description),mk('small',(a.state==='done'?'Realizada':'Planificada')+(a.important?' · Importante':'')+(a.note||(Array.isArray(a.drawing)?a.drawing.length>0:a.drawing!=='[]')?' · Nota':'')));
      tile.onclick=()=>edit(a,a.day);panel.append(tile);
   }
   columns.push(panel);
 }
 $('week').replaceChildren(...columns);
}
async function load(clear=true){
 const version=++loadVersion,date=start;
 $('week').setAttribute('aria-busy','true');titles();
 if(clear){$('week').replaceChildren(mk('p','Cargando actividades…'));$('summary').textContent='';status('message')}
 try{const r=await api('week?start='+date);if(version!==loadVersion)return false;days=r.activities;paint();return true}
 catch(e){if(version===loadVersion){if(clear){days=[];$('week').replaceChildren()}status('message',e.message+' Usa «Esta semana» para volver a consultar.')}return false}
 finally{if(version===loadVersion)$('week').setAttribute('aria-busy','false')}
}
function jump(date){start=sunday(date);return load()}
$('prev').onclick=()=>jump(plus(start,-7));$('next').onclick=()=>jump(plus(start,7));$('today').onclick=()=>jump(localDay());
$('filter').onchange=()=>{if($('week').getAttribute('aria-busy')!=='true'&&$('week').childElementCount===7)paint()};
$('new').onclick=()=>edit(null,sunday(localDay())===start?localDay():start);
function draw(){
 ctx.clearRect(0,0,canvas.width,canvas.height);ctx.strokeStyle='#173e36';ctx.fillStyle='#173e36';ctx.lineWidth=4;ctx.lineJoin='round';ctx.lineCap='round';
 for(const line of lines){ctx.beginPath(); for(const [i,[x,y]] of line.entries()){const px=x*canvas.width/1000,py=y*canvas.height/1000;if(i)ctx.lineTo(px,py);else if(line.length===1){ctx.arc(px,py,2,0,Math.PI*2);ctx.fill()}else ctx.moveTo(px,py)}if(line.length>1)ctx.stroke()}
 $('undo').disabled=busy||!lines.length;$('clear').disabled=busy||!lines.length;
}
const locationInCanvas=e=>{const r=canvas.getBoundingClientRect();return [Math.round(Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*1000),Math.round(Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))*1000)]};
canvas.onpointerdown=e=>{if(busy||pen!==null||lines.length>=100||lines.reduce((n,l)=>n+l.length,0)>=5000)return;pen=e.pointerId;canvas.setPointerCapture(pen);lines.push([locationInCanvas(e)]);draw()};
canvas.onpointermove=e=>{if(pen!==e.pointerId||busy)return;if(lines.reduce((n,l)=>n+l.length,0)<5000){lines.at(-1).push(locationInCanvas(e));draw()}};
canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>{if(pen===e.pointerId)pen=null};
$('undo').onclick=()=>{lines.pop();pen=null;draw()};$('clear').onclick=()=>{lines=[];pen=null;draw()};
function edit(a,date){
 current=a;draftId=a?.id||crypto.randomUUID();
 $('entry').reset();$('editorTitle').textContent=a?'Editar actividad':'Nueva actividad';
 $('description').value=a?.description||'';$('day').value=date;$('category').value=a?.category||cats[0];$('state').value=a?.state||'planned';$('important').checked=Boolean(a?.important);$('note').value=a?.note||'';
 try{lines=Array.isArray(a?.drawing)?structuredClone(a.drawing):JSON.parse(a?.drawing||'[]')}catch{lines=[]}
 pen=null;$('remove').hidden=!a;status('error');draw();$('editor').showModal();
}
$('closeEditor').onclick=()=>{if(!busy)$('editor').close()};
$('editor').oncancel=e=>{if(busy)e.preventDefault()};
function locking(on){busy=on;for(const x of $('entry').querySelectorAll('button,input,select,textarea'))x.disabled=on;$('save').textContent=on?'Guardando…':'Guardar actividad';draw()}
$('entry').onsubmit=async e=>{
 e.preventDefault();if(busy)return;
 const b={id:draftId,day:$('day').value,description:$('description').value,category:$('category').value,state:$('state').value,important:$('important').checked,note:$('note').value,drawing:lines,revision:current?.revision};
 if(!b.description.trim()){status('error','Escribe una descripción.');return}
 locking(true);status('error');
 try{await api('activities'+(current?'/'+current.id:''),current?'PATCH':'POST',b);$('editor').close();await jump(b.day);refreshAlerts()}
 catch(e){status('error',e.message)}finally{locking(false)}
};
$('remove').onclick=async()=>{
 if(!current||busy||!confirm('¿Eliminar esta actividad del planificador compartido?'))return;
 locking(true);status('error');try{await api('activities/'+current.id,'DELETE',{revision:current.revision});$('editor').close();await load();refreshAlerts()}
 catch(e){status('error',e.message)}finally{locking(false)}
};
$('bell').onclick=()=>{$('alertsDialog').showModal();refreshAlerts()};
$('closeAlerts').onclick=()=>$('alertsDialog').close();
async function refreshAlerts(){
 const v=++alertsVersion;
 try{const data=await api('alerts');if(v!==alertsVersion)return;
 $('count').hidden=!data.unread;$('count').textContent=data.unread>99?'99+':String(data.unread);$('bell').setAttribute('aria-label','Avisos · '+data.unread+' sin leer');
 if(!$('alertsDialog').open)return;
 const rows=data.alerts.map(a=>{
  const b=mk('button',a.description,'alertRow');b.dataset.seen=String(Boolean(a.seen));b.append(mk('small',fmt(a.day,{weekday:'short',day:'numeric',month:'short'})+(a.seen?'':' · Sin leer')));
  b.onclick=async()=>{try{await api('alerts/read','POST',{id:a.id});$('alertsDialog').close();$('filter').value='';if(await jump(a.day)){const link=$('activity-'+a.activity_id);if(link){link.focus();link.classList.add('highlight')}}refreshAlerts()}catch(e){$('alerts').prepend(mk('p',e.message))}};
  return b});
 $('alerts').replaceChildren(...(rows.length?rows:[mk('p','Todavía no hay actividades importantes.')]));
 }catch(e){if(v===alertsVersion&&$('alertsDialog').open)$('alerts').replaceChildren(mk('p',e.message))}
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!$('planner').hidden){refreshAlerts();if(!$('editor').open)load(false)}});
setInterval(()=>{if(!document.hidden&&!$('planner').hidden){refreshAlerts();if(!$('editor').open)load(false)}},30000);
