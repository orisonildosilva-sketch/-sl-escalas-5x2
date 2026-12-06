const DAY=86400000;
const iso=d=>d.toISOString().slice(0,10);
const parse=s=>new Date(String(s).slice(0,10)+'T00:00:00.000Z');
const add=(d,n)=>new Date(d.getTime()+n*DAY);
const mondayIndex=d=>(d.getUTCDay()+6)%7;
const mod=(n,m)=>((n%m)+m)%m;
function generate({start,end,employees,holidays,previousTimes={},previousAssignments=[],cycleOrigin=start}){
 const rotationGroups=new Map(),progressiveGroups=new Map(),rotationErrors=[];
 for(const e of employees){
  if(e.template_rotation_mode==='progressive_2day'){const pk=String(e.department_id||'sem-setor')+'|'+String(e.schedule_template_id);if(!progressiveGroups.has(pk))progressiveGroups.set(pk,[]);progressiveGroups.get(pk).push(e);continue;}
  if(e.template_rotation_mode!=='weekend_2x2')continue;
  const key=String(e.department_id||'sem-setor')+'|'+String(e.schedule_template_id);
  if(!rotationGroups.has(key))rotationGroups.set(key,[]);
  rotationGroups.get(key).push(e);
 }
 const rotationByEmployee=new Map(),progressiveByEmployee=new Map();
 const technicalDepartment=name=>{const n=String(name||'').trim().toLocaleLowerCase('pt-BR');return n==='técnica externa'||n==='técnica externa reversa'||n.includes('técnica externa reversa');};
 for(const [key,list] of progressiveGroups){
  const orders=list.map(e=>Number(e.weekend_rotation_order||0));
  if(list.length!==4||new Set(orders).size!==4||orders.some(n=>n<1||n>4)||list.some(e=>!technicalDepartment(e.department_name))){
   rotationErrors.push({group:key,issue:'O rodízio progressivo exige exatamente quatro técnicos da Técnica Externa, vinculados ao mesmo modelo, com posições únicas de 1 a 4.'});
   continue;
  }
  for(const e of list)progressiveByEmployee.set(String(e.id),e);
 }
 for(const [key,list] of rotationGroups){
  const orders=list.map(e=>Number(e.weekend_rotation_order||0));
  if(list.length!==4||new Set(orders).size!==4||orders.some(n=>n<1||n>4)){
   rotationErrors.push({group:key,issue:'O rodízio técnico exige exatamente quatro técnicos vinculados ao mesmo modelo, com posições únicas de 1 a 4.'});
   continue;
  }
  for(const e of list)rotationByEmployee.set(String(e.id),e);
 }
 const supportGroups=new Map();
 for(const e of employees){if(!/suporte/i.test(String(e.department_name||'')))continue;const k=String(e.department_id||'sem-setor');if(!supportGroups.has(k))supportGroups.set(k,[]);supportGroups.get(k).push(e);}
 const supportRoster=new Map();
 for(const [key,list] of supportGroups){list.sort((a,b)=>a.full_name.localeCompare(b.full_name,'pt-BR'));if(list.length!==6)rotationErrors.push({group:'suporte:'+key,issue:'A escala de Suporte requer seis colaboradores ativos para garantir o rodízio de dois aos domingos.'});list.forEach((e,i)=>supportRoster.set(String(e.id),{index:i,count:list.length}));}
 const dates=[];for(let d=parse(start);d<=parse(end);d=add(d,1))dates.push(d);
 const holidayMap=new Map(holidays.map(h=>[String(h.holiday_date).slice(0,10),h.title]));
 const groups=new Map();
 for(const e of employees){const k=String(e.department_id||'sem-setor');if(!groups.has(k))groups.set(k,[]);groups.get(k).push(e);}
 for(const list of groups.values())list.sort((a,b)=>a.full_name.localeCompare(b.full_name,'pt-BR'));
 const staggerOffset=new Map();
 for(const list of groups.values())list.forEach((e,i)=>staggerOffset.set(String(e.id),i%7));
 const priorByEmployee=new Map();
 for(const a of previousAssignments){const id=String(a.employee_id);if(!priorByEmployee.has(id))priorByEmployee.set(id,new Map());priorByEmployee.get(id).set(String(a.work_date).slice(0,10),a);}
 const workDays=new Map(),assignments=[],warnings=[],pending=[],timePendingEmployees=new Set();
 for(const e of employees){
  const id=String(e.id),dept=String(e.department_name||'').toLowerCase();
  const hasTemplate=Array.isArray(e.template_cycle_days)&&e.template_cycle_days.length===7;
  const ownSchedule=!hasTemplate&&(String(e.schedule_mode||'')==='propria'||dept==='comercial'||dept.includes('iguatu'));
  const individual=String(e.cycle_mode||'alternada')==='individual';
  const anchor=individual?String(e.cycle_start_date||'').slice(0,10):iso(add(parse(cycleOrigin),-Number(staggerOffset.get(id)||0)));
  const missingAnchor=!hasTemplate&&individual&&!/^\d{4}-\d{2}-\d{2}$/.test(anchor);
  const invalidRotation=(e.template_rotation_mode==='weekend_2x2'&&!rotationByEmployee.has(id))||(e.template_rotation_mode==='progressive_2day'&&!progressiveByEmployee.has(id));
  if(invalidRotation)pending.push({employee:e.full_name,reason:'Rodízio 2x2 inválido: cadastre quatro técnicos no mesmo setor/modelo e posições únicas de 1 a 4.'});
  if(missingAnchor)pending.push({employee:e.full_name,reason:'Cadastrar a data de início individual do ciclo 5x2 antes de validar a escala.'});
  const timePending=!hasTemplate&&(/iguatu/.test(dept)||/horário individual ainda precisa de confirmação/i.test(e.notes||''));
  if(timePending){pending.push({employee:e.full_name,reason:'Confirmar horário e intervalo antes de publicar.'});timePendingEmployees.add(id);}
  const rows=[];
  for(const d of dates){
   const date=iso(d),holiday=holidayMap.get(date),wd=d.getUTCDay();
   let off=false;
   if(progressiveByEmployee.has(id)){
    const weekMonday=add(d,-mondayIndex(d));
    const anchor=parse(String(e.template_rotation_anchor_date||cycleOrigin).slice(0,10));
    const anchorMonday=add(anchor,-mondayIndex(anchor));
    const weekIndex=Math.floor((weekMonday.getTime()-anchorMonday.getTime())/DAY/7);
    const firstOffAbsolute=(Number(e.weekend_rotation_order)-1)*2+weekIndex*2;
    const dayOffset=Math.round((d.getTime()-anchorMonday.getTime())/DAY);
    off=dayOffset===firstOffAbsolute||dayOffset===firstOffAbsolute+1;
   }else if(rotationByEmployee.has(id)){
    const weekMonday=add(d,-mondayIndex(d));
    const anchor=parse(String(e.template_rotation_anchor_date||cycleOrigin).slice(0,10));
    const anchorMonday=add(anchor,-mondayIndex(anchor));
    const weekIndex=Math.floor((weekMonday.getTime()-anchorMonday.getTime())/DAY/7);
    const dutyPair=mod(weekIndex,2)===0?[1,2]:[3,4];
    const isSundayDuty=dutyPair.includes(Number(e.weekend_rotation_order));
    const day=mondayIndex(d);
    off=isSundayDuty?(day===1||day===2):(day===5||day===6);
   }else if(supportRoster.has(id)&&supportRoster.get(id).count===6){
    const weekMonday=add(d,-mondayIndex(d));
    const anchorMonday=parse(start);
    const weekIndex=Math.floor((weekMonday.getTime()-add(anchorMonday,-mondayIndex(anchorMonday)).getTime())/DAY/7);
    const pairIndex=mod(weekIndex,3);
    const isSundayDuty=Math.floor(supportRoster.get(id).index/2)===pairIndex;
    const day=mondayIndex(d);
    off=isSundayDuty?(day===1||day===2):(day===5||day===6);
   }else if(hasTemplate)off=e.template_cycle_days[mondayIndex(d)]==='folga';
   else if(missingAnchor)off=false;
   else if(ownSchedule)off=wd===0||wd===6;
   else {const cycleDay=mod(Math.round((d.getTime()-parse(anchor).getTime())/DAY),7);off=cycleDay>=5;}
   const dayType=holiday?'feriado':(missingAnchor||invalidRotation)?'pendente':off?'folga':'trabalho';
   rows.push({employee_id:e.id,work_date:date,day_type:dayType,start_time:null,end_time:null,break_minutes:60,notes:holiday?'Feriado: '+holiday:missingAnchor?'DATA DO CICLO PENDENTE — cadastrar início individual':invalidRotation?'RODÍZIO 2x2 PENDENTE — conferir quatro posições':null});
  }
  workDays.set(id,rows);
 }
 const finance=employees.filter(e=>String(e.department_name||'').trim().toLocaleLowerCase('pt-BR')==='financeiro').sort((a,b)=>a.full_name.localeCompare(b.full_name,'pt-BR'));let financeCursor=0;
 for(const d of dates){
  const date=iso(d),holiday=holidayMap.get(date);if(!finance.length)continue;
  const ordered=finance.map(e=>({e,a:workDays.get(String(e.id)).find(x=>x.work_date===date)}));
  const available=ordered.filter(x=>x.a.day_type==='trabalho');
  const chosen=(available.length?available:ordered)[financeCursor%(available.length?available.length:ordered.length)];financeCursor++;
  if(chosen){chosen.a.notes=[chosen.a.notes,holiday?'Plantão Financeiro — feriado; horário pendente de definição':'Plantão Financeiro — rodízio diário'].filter(Boolean).join(' | ');
   if(holiday)pending.push({employee:chosen.e.full_name,reason:'Plantão em feriado; horário precisa ser definido pelo RH.'});
   if(!available.length)warnings.push(date+': plantonista do Financeiro cai em dia de folga; confirmar compensação e horário.');
  }
 }
 const effectiveHours=()=>42;
 for(const e of employees){
  const hasTemplate=Array.isArray(e.template_cycle_days)&&e.template_cycle_days.length===7;
  const rows=workDays.get(String(e.id)),weeks=new Map();
  const progressiveMode=progressiveByEmployee.has(String(e.id));
  for(const a of rows){if(!['trabalho','extra'].includes(a.day_type))continue;const monday=iso(add(parse(a.work_date),-mondayIndex(parse(a.work_date))));if(!weeks.has(monday))weeks.set(monday,[]);weeks.get(monday).push(a);}
  for(const [monday,items] of weeks){
   if(progressiveMode)continue;
   items.sort((a,b)=>a.work_date.localeCompare(b.work_date));
   const target=42;
   const fullWeek=monday>=start&&iso(add(parse(monday),6))<=end;
   if(fullWeek&&items.length!==5)warnings.push(e.full_name+': semana iniciada em '+monday+' tem '+items.length+' dias trabalhados; conferir a distribuição semanal de 42h.');
   const friday=items.find(a=>parse(a.work_date).getUTCDay()===5);
   const longDay=friday||items[items.length-1];
   for(let i=0;i<items.length;i++){
    const a=items[i],base=previousTimes[String(e.id)]?.start||'08:00';
    if(timePendingEmployees.has(String(e.id))||/horário pendente/i.test(a.notes||'')){a.notes=[a.notes,'HORÁRIO PENDENTE — confirmar com RH'].filter(Boolean).join(' | ');continue;}
    const shiftStart=hasTemplate?String(e.template_start_time||base).slice(0,5):base;
    const [hh,mm]=shiftStart.split(':').map(Number),startM=hh*60+mm;
    const effectiveMinutes=a===longDay?600:480;
    const span=effectiveMinutes+60,endM=startM+span;
    a.start_time=shiftStart;a.end_time=String(Math.floor(endM/60)%24).padStart(2,'0')+':'+String(endM%60).padStart(2,'0');
    a.break_minutes=60;
    a.notes=[a.notes,a===longDay?'JORNADA 10H EFETIVAS + 1H INTERVALO (preferência sexta; se folga, último dia trabalhado)':'JORNADA 8H EFETIVAS + 1H INTERVALO','Total semanal de referência: 42h; validar enquadramento e instrumento coletivo com DP'].filter(Boolean).join(' | ');
   }
  }
  assignments.push(...rows);
 }
 const streakExceptions=[];
 for(const e of employees){
  const combined=[...previousAssignments.filter(a=>String(a.employee_id)===String(e.id)&&String(a.work_date)<start&&String(a.work_date)>=iso(add(parse(start),-7))),...assignments.filter(a=>String(a.employee_id)===String(e.id))].sort((a,b)=>String(a.work_date).localeCompare(String(b.work_date)));
  let streak=0,maxStreak=0;for(const a of combined){if(['trabalho','extra'].includes(a.day_type)){streak++;maxStreak=Math.max(maxStreak,streak);}else streak=0;}
  if(maxStreak>5)streakExceptions.push({employee:e.full_name,max_consecutive_days:maxStreak,issue:'Há sequência acima de cinco dias de trabalho; RH deve revisar a transição.'});
 }
 for(const x of streakExceptions)warnings.push(x.employee+': sequência de '+x.max_consecutive_days+' dias de trabalho; revisar.');
 const weeklyExceptions=[];
 for(const e of employees){
  if(progressiveByEmployee.has(String(e.id)))continue;
  const weeks=new Map();
  for(const a of assignments.filter(x=>String(x.employee_id)===String(e.id))){
   const monday=iso(add(parse(a.work_date),-mondayIndex(parse(a.work_date))));
   if(!weeks.has(monday))weeks.set(monday,{employee:e.full_name,week_start:monday,days:0,hours:0,target:42});
   const w=weeks.get(monday);if(['trabalho','extra'].includes(a.day_type)){w.days++;if(a.start_time&&a.end_time){const mins=t=>{const [h,m]=t.split(':').map(Number);return h*60+m;};w.hours+=(mins(a.end_time)-mins(a.start_time)-a.break_minutes)/60;}}
  }
  for(const w of weeks.values())if(w.week_start>=start&&iso(add(parse(w.week_start),6))<=end&&(w.days!==5||Math.abs(w.hours-w.target)>0.1))weeklyExceptions.push({...w,hours:Number(w.hours.toFixed(1)),issue:w.days+' dia(s), '+w.hours.toFixed(1)+'h calculadas; referência '+w.target+'h. Feriado ou horário pendente exige conferência.'});
 }
 const restExceptions=[];
 for(const e of employees){
  if(progressiveByEmployee.has(String(e.id)))continue;
  const weeks=new Map();
  for(const d of dates){const monday=iso(add(d,-mondayIndex(d)));if(!weeks.has(monday))weeks.set(monday,[]);weeks.get(monday).push(iso(d));}
  for(const [monday,weekDates] of weeks){if(weekDates.length!==7)continue;const rests=assignments.filter(a=>String(a.employee_id)===String(e.id)&&weekDates.includes(a.work_date)&&['folga','feriado'].includes(a.day_type)).length;if(rests<2)restExceptions.push({employee:e.full_name,week_start:monday,rests,issue:'Menos de dois dias de repouso nesta semana-calendário; revisar ciclo/negociação coletiva.'});}
 }
 for(const x of restExceptions)warnings.push(x.employee+': '+x.week_start+' tem '+x.rests+' dia(s) de repouso; conferir regra semanal.');
 for(const x of rotationErrors)warnings.push(x.issue);
 const sundayRestExceptions=[];
 for(const e of employees.filter(x=>rotationByEmployee.has(String(x.id)))){
  const monthSundays=new Map();
  for(const a of assignments.filter(x=>String(x.employee_id)===String(e.id))){
   const d=parse(a.work_date);
   if(d.getUTCDay()===0){const month=a.work_date.slice(0,7);monthSundays.set(month,(monthSundays.get(month)||0)+(['folga','feriado'].includes(a.day_type)?1:0));}
  }
  for(const [month,rested] of monthSundays)if(rested<1)sundayRestExceptions.push({employee:e.full_name,month,issue:'Não há domingo de descanso registrado neste mês.'});
 }
 for(const x of sundayRestExceptions)warnings.push(x.employee+': '+x.month+' sem domingo de descanso.');
 return{assignments,summary:{employees:employees.length,days:dates.length,assignments:assignments.length,holidays:holidayMap.size,financePlantao:new Set(assignments.filter(a=>/Plantão Financeiro/.test(a.notes||'')).map(a=>a.work_date)).size},warnings:[...new Set(warnings)],pending,weeklyExceptions,streakExceptions,restExceptions,rotationErrors,sundayRestExceptions,requiresReview:true};
}
module.exports={generate};
