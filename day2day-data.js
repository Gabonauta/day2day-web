/* Only public URL/key and the signed-in user's JWT reach the Supabase Data API. */
globalThis.Day2dayData = (() => {
 const categories=new Set(['Hogar','Trabajo fuera de casa','Gimnasio','Actividades fuera de casa','Estudio','Salud','Otros']);
 const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
 const fields='id,day,category,description,state,important,note,drawing,revision';
 const problem=(status,error)=>({status,data:{error}});
 const result=(data,status=200)=>({status,data});
 const ok=r=>r.status>=200&&r.status<300;
 const positive=v=>Number.isSafeInteger(v)&&v>0;
 const day=v=>{
   if(typeof v!=='string'||!/^(20[0-9]{2})-\d{2}-\d{2}$/.test(v))return null;
   const date=new Date(v+'T00:00:00Z');
   return !Number.isNaN(date.valueOf())&&date.toISOString().slice(0,10)===v?date:null;
 };
 const invalid=()=>problem(422,'Revisa los datos de la actividad.');
 const conflict=()=>problem(409,'Alguien cambió esta actividad. Actualiza la semana y vuelve a intentarlo.');
 function prepareEntry(body){
   if(!body||!day(body.day)||!categories.has(body.category)||!['planned','done'].includes(body.state)||typeof body.important!=='boolean')return null;
   if(typeof body.description!=='string'||typeof body.note!=='string')return null;
   const description=body.description.trim(), note=body.note.trim();
   if(!description||[...description].length>240||[...note].length>3000)return null;
   const drawing=body.drawing;
   if(!Array.isArray(drawing)||drawing.length>100)return null;
   let points=0;
   for(const line of drawing){
     if(!Array.isArray(line)||line.length===0||(points+=line.length)>5000)return null;
     if(!line.every(point=>Array.isArray(point)&&point.length===2&&point.every(n=>Number.isInteger(n)&&n>=0&&n<=1000)))return null;
   }
   return {day:body.day,category:body.category,description,state:body.state,important:body.important,note,drawing};
 }
 function standard(r){
   if(r.status===401)return problem(401,'Tu sesión expiró. Vuelve a iniciar sesión.');
   if(r.status===403)return problem(403,'Esta cuenta no tiene acceso al tablero.');
   if(r.status===429)return problem(429,'Demasiados intentos. Espera un momento y vuelve a probar.');
   if(r.status===413)return problem(413,'El dibujo es demasiado grande.');
   if(r.status===400&&['23514','22001','22P02'].includes(r.data?.code))return invalid();
   return problem(503,'No se pudo completar la operación. Intenta nuevamente.');
 }
 async function request(base,key,access,remote,path,action='GET',payload){
   const send=(endpoint,method='GET',body,query,prefer)=>{
     const suffix=query?'?'+new URLSearchParams(query):'';
     const headers={apikey:key,Authorization:'Bearer '+access};
     if(body!==undefined)headers['Content-Type']='application/json';
     if(prefer)headers.Prefer=prefer;
     return remote(base+'/rest/v1/'+endpoint+suffix,method,headers,body);
   };
   const member=await send('rpc/planner_has_access','POST',{});
   if(!ok(member))return standard(member);
   if(member.data!==true)return problem(403,'Esta cuenta no tiene acceso al tablero.');
   if(path==='session'&&action==='GET')return result({ok:true});
   if(path.startsWith('week?start=')&&action==='GET'){
     const start=path.slice(11), d=day(start);
     if(!d||d.getUTCDay()!==0)return problem(400,'Selecciona un domingo válido.');
     const end=new Date(d.valueOf()+604800000).toISOString().slice(0,10);
     const r=await send('planner_activities','GET',undefined,[['select',fields],['day','gte.'+start],['day','lt.'+end],['order','day.asc,id.asc']]);
     return ok(r)&&Array.isArray(r.data)?result({activities:r.data}):standard(r);
   }
   if(path==='alerts'&&action==='GET'){
     const r=await send('rpc/planner_get_alerts','POST',{});
     return ok(r)?r:standard(r);
   }
   if(path==='alerts/read'&&action==='POST'){
     if(!positive(payload?.id))return invalid();
     const r=await send('planner_alert_reads','POST',{alert_id:payload.id},null,'resolution=ignore-duplicates,return=minimal');
     return ok(r)||r.status===409&&r.data?.code==='23505'?result({ok:true}):standard(r);
   }
   if(path==='activities'&&action==='POST'){
     const entry=prepareEntry(payload);
     if(!entry||typeof payload.id!=='string'||!uuid.test(payload.id))return invalid();
     const data={id:payload.id.toLowerCase(),...entry};
     const r=await send('planner_activities','POST',data,{select:'id'},'return=representation');
     if(r.status===409&&r.data?.code==='23505'){
       const replay=await send('rpc/planner_matches_create','POST',{p_data:data});
       if(!ok(replay))return standard(replay);
       return replay.data===true?result({ok:true},201):problem(409,'Este registro ya cambió. Consulta la semana antes de volver a intentar.');
     }
     return ok(r)&&Array.isArray(r.data)&&r.data.length===1?result({ok:true},201):standard(r);
   }
   if(path.startsWith('activities/')&&['PATCH','DELETE'].includes(action)){
     const id=path.slice(11);
     if(!uuid.test(id)||!positive(payload?.revision))return invalid();
     const entry=action==='PATCH'?prepareEntry(payload):undefined;
     if(action==='PATCH'&&!entry)return invalid();
     const r=await send('planner_activities',action,entry,{id:'eq.'+id,revision:'eq.'+payload.revision,select:'id'},'return=representation');
     if(!ok(r)||!Array.isArray(r.data))return standard(r);
     return r.data.length===1?result({ok:true}):conflict();
   }
   return problem(404,'No se encontró la operación.');
 }
 return {request};
})();
