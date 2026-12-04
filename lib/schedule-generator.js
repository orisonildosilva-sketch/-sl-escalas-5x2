const DAY=86400000;
const iso=d=>d.toISOString().slice(0,10);
const parse=s=>new Date(s+'T00:00:00.000Z');
const add=(d,n)=>new Date(d.getTime()+n*DAY);
const mondayIndex=d=>(d.getUTCDay()+6)%7;
function generate({start,end,employees,holidays,previousTimes={},previousAssignments=[]}){
 const dates=[];for(let d=parse(start);d<=parse(end);d=add(d,1))dates.push(d);
 const holidayMap=new Map(holidays.map(h=>[String(h.holiday_date).slice(0,10),h.title]));
 const groups=new Map();
 for(const e of employees){const k=(e.schedule_mode==='propria'?'propria:':'alternada:')+e.department_id;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(e);}
 for(const list of groups.values())list.sort((a,b)=>a.full_name.localeCompare(b.full_name,'pt-BR'));
 const offsets=new Map();for(const list of groups.values())list.forEach((e,i)=>offsets.set(String(e.id),i%6));
 const priorWeeks=new Map();
 for(const a of previousAssignments){
  if(a.day_type!=='folga'||/feriado/i.test(a.notes||''))continue;
  const id=String(a.employee_id),d=parse(String(a.work_date).slice(0,10)),monday=iso(add(d,-mondayIndex(d)));
  if(!priorWeeks.has(id))priorWeeks.set(id,new Map());
  const weeks=priorWeeks.get(id);if(!weeks.has(monday))weeks.set(monday,[]);
  weeks.get(monday).push(mondayIndex(d));
 }
 const priorPatterns=new Map();
 for(const [id,weeks] of priorWeeks){
  const candidates=[...weeks.entries()].sort((a,b)=>a[0].localeCompare(b[0]));
  for(let i=candidates.length-1;i>=0;i--){
   const days=[...new Set(candidates[i][1])].sort((a,b)=>a-b);
   const pair=days.find(day=>day<6&&days.includes(day+1));
   if(pair!==undefined){priorPatterns.set(id,{baseMonday:candidates[i][0],pairStart:pair});break;}
  }
 }
 const workDays=new Map(),assignments=[],warnings=[],pending=[],timePendingEmployees=new Set();
 for(const e of employees){
  const offStart=offsets.get(String(e.id))||0,target=Number(e.weekly_hours||42),dept=String(e.department_name||'').toLowerCase();
  const timePending=/iguatu/.test(dept)||/horário individual ainda precisa de confirmação/i.test(e.notes||'');
  if(timePending){pending.push({employee:e.full_name,reason:'Confirmar horário e intervalo antes de publicar.'});timePendingEmployees.add(String(e.id));}
  const rows=[];
  for(const d of dates){
   const date=iso(d),holiday=holidayMap.get(date),weekStart=add(d,-mondayIndex(d));
   const pattern=priorPatterns.get(String(e.id));
   const weekIndex=pattern?Math.round((weekStart.getTime()-parse(pattern.baseMonday).getTime())/(7*DAY)):Math.floor((weekStart.getTime()-parse(start).getTime())/(7*DAY));
   const pairStart=pattern?((pattern.pairStart+((weekIndex%2+2)%2)*3)%6+6)%6:(offStart+((weekIndex%2+2)%2)*3)%6,wd=mondayIndex(d);
   const off=wd===pairStart||wd===(pairStart+1)%7;
   rows.push({employee_id:e.id,work_date:date,day_type:holiday?'folga':off?'folga':'trabalho',start_time:null,end_time:null,break_minutes:60,notes:holiday?'Feriado: '+holiday:null});
  }
  workDays.set(String(e.id),rows);
 }
 const finance=employees.filter(e=>String(e.department_name||'').toLowerCase()==='financeiro');let financeCursor=0;
 for(const d of dates){
  const date=iso(d),holiday=holidayMap.get(date);if(!finance.length)continue;let chosen=null;
  for(let step=0;step<finance.length;step++){const candidate=finance[(financeCursor+step)%finance.length],a=workDays.get(String(candidate.id)).find(x=>x.work_date===date);if(holiday||a.day_type==='trabalho'){chosen=candidate;financeCursor=(finance.indexOf(candidate)+1)%finance.length;break;}}
  if(chosen){const a=workDays.get(String(chosen.id)).find(x=>x.work_date===date);a.day_type='plantao';a.notes=[a.notes,holiday?'Plantão Financeiro — horário pendente de definição':'Plantão Financeiro — rodízio automático'].filter(Boolean).join(' | ');if(holiday)pending.push({employee:chosen.full_name,reason:'Plantão em feriado; horário precisa ser definido pelo RH.'});}
 }
 for(const e of employees){
  const rows=workDays.get(String(e.id)),weeks=new Map();
  for(const a of rows){if(!['trabalho','plantao'].includes(a.day_type))continue;const monday=iso(add(parse(a.work_date),-mondayIndex(parse(a.work_date))));if(!weeks.has(monday))weeks.set(monday,[]);weeks.get(monday).push(a);}
  for(const [monday,items] of weeks){
   items.sort((a,b)=>a.work_date.localeCompare(b.work_date));const target=Number(e.weekly_hours||42),longIndex=target===42&&items.length===5?4:-1;
   if(target===42&&items.length!==5&&!items.some(x=>holidayMap.has(x.work_date)))warnings.push(e.full_name+': semana iniciada em '+monday+' tem '+items.length+' dias gerados; conferir jornada de '+target+'h.');
   for(let i=0;i<items.length;i++){
    const a=items[i],base=previousTimes[String(e.id)]?.start||'08:00';
    if(timePendingEmployees.has(String(e.id))||/horário pendente/i.test(a.notes||'')){a.notes=[a.notes,'HORÁRIO PENDENTE — confirmar com RH'].filter(Boolean).join(' | ');continue;}
    const [hh,mm]=base.split(':').map(Number),startM=hh*60+mm,span=i===longIndex?660:540,endM=startM+span;
    a.start_time=base;a.end_time=String(Math.floor(endM/60)%24).padStart(2,'0')+':'+String(endM%60).padStart(2,'0');
   }
  }
  assignments.push(...rows);
 }
 const weeks=new Map();
 for(const a of assignments){const e=employees.find(x=>String(x.id)===String(a.employee_id)),monday=iso(add(parse(a.work_date),-mondayIndex(parse(a.work_date)))),k=e.id+'|'+monday;if(!weeks.has(k))weeks.set(k,{employee:e.full_name,week_start:monday,days:0,hours:0,target:Number(e.weekly_hours||42)});const w=weeks.get(k);if(['trabalho','plantao'].includes(a.day_type)){w.days++;if(a.start_time&&a.end_time){const mins=t=>{const [h,m]=t.split(':').map(Number);return h*60+m;};w.hours+=(mins(a.end_time)-mins(a.start_time)-a.break_minutes)/60;}}}
 const weeklyExceptions=[];for(const w of weeks.values())if(w.days!==5||Math.abs(w.hours-w.target)>0.1)weeklyExceptions.push({...w,hours:Number(w.hours.toFixed(1)),issue:w.days+' dia(s), '+w.hours.toFixed(1)+'h calculadas; meta '+w.target+'h. Feriados e semanas parciais exigem conferência.'});
 return{assignments,summary:{employees:employees.length,days:dates.length,assignments:assignments.length,holidays:holidayMap.size,financePlantao:assignments.filter(a=>a.day_type==='plantao').length},warnings:[...new Set(warnings)],pending,weeklyExceptions,requiresReview:true};
}
module.exports={generate};
