const DAY=86400000;
const iso=d=>d.toISOString().slice(0,10);
const parse=s=>new Date(String(s).slice(0,10)+'T00:00:00.000Z');
const add=(d,n)=>new Date(d.getTime()+n*DAY);
const mondayIndex=d=>(d.getUTCDay()+6)%7;
const mod=(n,m)=>((n%m)+m)%m;
function generate({start,end,employees,holidays,previousTimes={},previousAssignments=[],cycleOrigin=start}){
 const rotationGroups=new Map(),progressiveGroups=new Map(),rotationErrors=[],progressiveOrderByEmployee=new Map();
 for(const e of employees){
  const isFinance=String(e.department_name||'').trim().toLocaleLowerCase('pt-BR')==='financeiro';
  if(e.template_rotation_mode==='progressive_2day'){
   const pk=String(e.department_id||'sem-setor')+'|'+(isFinance?'financeiro':String(e.schedule_template_id||'sem-modelo'));
   if(!progressiveGroups.has(pk))progressiveGroups.set(pk,[]);
   progressiveGroups.get(pk).push(e);continue;
  }
  if(e.template_rotation_mode!=='weekend_2x2')continue;
  const key=String(e.department_id||'sem-setor')+'|'+String(e.schedule_template_id);
  if(!rotationGroups.has(key))rotationGroups.set(key,[]);
  rotationGroups.get(key).push(e);
 }
 const rotationByEmployee=new Map(),progressiveByEmployee=new Map();
 const technicalDepartment=name=>{const n=String(name||'').trim().toLocaleLowerCase('pt-BR');return n==='técnica externa'||n==='técnica externa reversa'||n.includes('técnica externa reversa');};
 for(const [key,list] of progressiveGroups){
  const isFinance=list.every(e=>String(e.department_name||'').trim().toLocaleLowerCase('pt-BR')==='financeiro');
  const financeOrder=['stefanye','leticia','carol','vitoria'];
  const ordered=[...list].sort((a,b)=>{if(isFinance){const norm=x=>String(x.full_name||'').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLocaleLowerCase('pt-BR');const rank=x=>{const n=norm(x);return financeOrder.findIndex(k=>n.includes(k));};const ra=rank(a),rb=rank(b);if(ra!==rb)return (ra<0?99:ra)-(rb<0?99:rb);}return a.full_name.localeCompare(b.full_name,'pt-BR');});
  const orders=ordered.map((e,i)=>Number(e.weekend_rotation_order||((isFinance)?i+1:0)));
  if(list.length!==4||new Set(orders).size!==4||orders.some(n=>n<1||n>4)||(!isFinance&&list.some(e=>!technicalDepartment(e.department_name)))){
   rotationErrors.push({group:key,issue:'O rodízio progressivo exige quatro pessoas do mesmo setor/modelo, com posições únicas de 1 a 4. No Financeiro, a ordem é definida pelo nome quando não cadastrada.'});
   continue;
  }
  ordered.forEach((e,i)=>{progressiveByEmployee.set(String(e.id),e);progressiveOrderByEmployee.set(String(e.id),orders[i]);});
 }
 for(const [key,list] of rotationGroups){
  const orders=list.map(e=>Number(e.weekend_rotation_order||0));
  if(list.length!==4||new Set(orders).size!==4||orders.some(n=>n<1||n>4)){
   rotationErrors.push({group:key,issue:'O rodízio técnico exige exatamente quatro técnicos vinculados ao mesmo modelo, com posições únicas de 1 a 4.'});
   continue;
  }
  for(const e of list)rotationByEmployee.set(String(e.id),e);
 }
 const financeSundayGroups=new Map();
 for(const e of employees){if(String(e.department_name||'').trim().toLocaleLowerCase('pt-BR')!=='financeiro')continue;const order=Number(e.weekend_rotation_order||0);if(order<1||order>4){rotationErrors.push({group:'financeiro:'+String(e.department_id||'sem-setor'),issue:'Defina o grupo de domingo (1 a 4) para cada colaborador do Financeiro.'});continue;}const k=String(e.department_id||'sem-setor')+'|'+order;if(!financeSundayGroups.has(k))financeSundayGroups.set(k,[]);financeSundayGroups.get(k).push(e);}
 const financeSundayByEmployee=new Map();for(const list of financeSundayGroups.values())for(const e of list)financeSundayByEmployee.set(String(e.id),Number(e.weekend_rotation_order));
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
   if(financeSundayByEmployee.has(id)&&!hasTemplate){
    const weekMonday=add(d,-mondayIndex(d));
    const anchorMonday=add(parse(cycleOrigin),-mondayIndex(parse(cycleOrigin)));
    const weekIndex=Math.floor((weekMonday.getTime()-anchorMonday.getTime())/DAY/7);
    const dutyGroup=mod(weekIndex,4)+1;
    const isSundayDuty=financeSundayByEmployee.get(id)===dutyGroup;
    const day=mondayIndex(d);
    off=isSundayDuty?(day===1||day===2):(day===5||day===6);
   }else if(progressiveByEmployee.has(id)){
    const weekMonday=add(d,-mondayIndex(d));
    const anchor=parse(String(e.template_rotation_anchor_date||cycleOrigin).slice(0,10));
    const anchorMonday=add(anchor,-mondayIndex(anchor));
    const weekIndex=Math.floor((weekMonday.getTime()-anchorMonday.getTime())/DAY/7);
    const order=progressiveOrderByEmployee.get(id)||Number(e.weekend_rotation_order);
    const firstOffDay=mod((order-1)*2+weekIndex*2,7);
    const weekday=mondayIndex(d);
    off=weekday===firstOffDay||weekday===mod(firstOffDay+1,7);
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
 const effectiveHours=()=>42;
 for(const e of employees){
  const hasTemplate=Array.isArray(e.template_cycle_days)&&e.template_cycle_days.length===7;
  const rows=workDays.get(String(e.id)),weeks=new Map();
  const progressiveMode=progressiveByEmployee.has(String(e.id));
  for(const a of rows){if(!['trabalho','extra'].includes(a.day_type))continue;const monday=iso(add(parse(a.work_date),-mondayIndex(parse(a.work_date))));if(!weeks.has(monday))weeks.set(monday,[]);weeks.get(monday).push(a);}
  for(const [monday,items] of weeks){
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
  let streak=0,maxStreak=0,streakStart=null,maxStart=null,maxEnd=null;
  for(const a of combined){
   if(['trabalho','extra'].includes(a.day_type)){
    if(streak===0)streakStart=String(a.work_date).slice(0,10);
    streak++;
    if(streak>maxStreak){maxStreak=streak;maxStart=streakStart;maxEnd=String(a.work_date).slice(0,10);}
   }else{streak=0;streakStart=null;}
  }
  if(maxStreak>5)streakExceptions.push({employee:e.full_name,max_consecutive_days:maxStreak,streak_start:maxStart,streak_end:maxEnd,issue:'Há sequência acima de cinco dias de trabalho; RH deve revisar a transição.'});
 }
 for(const x of streakExceptions)warnings.push(x.employee+': sequência de '+x.max_consecutive_days+' dias de trabalho ('+x.streak_start+' a '+x.streak_end+'); revisar.');
 const weeklyExceptions=[];
 for(const e of employees){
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
 return{assignments,summary:{employees:employees.length,days:dates.length,assignments:assignments.length,holidays:holidayMap.size,financePlantao:0},warnings:[...new Set(warnings)],pending,weeklyExceptions,streakExceptions,restExceptions,rotationErrors,sundayRestExceptions,requiresReview:true};
}
module.exports={generate};
