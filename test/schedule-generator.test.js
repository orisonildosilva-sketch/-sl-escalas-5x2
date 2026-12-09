const test = require('node:test');
const assert = require('node:assert/strict');
const { generate } = require('../lib/schedule-generator');

test('modelo 5x2 gera cinco dias úteis e duas folgas consecutivas', () => {
  const result = generate({
    start: '2026-12-14', end: '2026-12-20',
    employees: [{
      id: 1, full_name: 'Amanda Lais', department_id: 1,
      department_name: 'DP', schedule_mode: 'propria',
      weekly_hours: 42, cycle_mode: 'alternada',
      template_cycle_days: ['trabalho','trabalho','trabalho','trabalho','trabalho','folga','folga'],
      template_start_time: '08:00:00', template_end_time: '17:24:00',
      template_break_minutes: 60
    }],
    holidays: []
  });
  assert.equal(result.assignments.length, 7);
  assert.deepEqual(result.assignments.map(x => x.day_type),
    ['trabalho','trabalho','trabalho','trabalho','trabalho','folga','folga']);
  assert.equal(result.assignments[0].start_time, '08:00');
  assert.equal(result.assignments[0].end_time, '17:24');
  assert.equal(result.assignments[0].break_minutes, 60);
});

test('feriado mantém classificação própria e não vira folga genérica', () => {
  const result = generate({
    start: '2026-12-14', end: '2026-12-20',
    employees: [{
      id: 2, full_name: 'Colaborador', department_id: 2,
      department_name: 'DP', schedule_mode: 'propria',
      weekly_hours: 42, cycle_mode: 'alternada',
      template_cycle_days: ['trabalho','trabalho','trabalho','trabalho','trabalho','folga','folga'],
      template_start_time: '08:00:00', template_end_time: '17:00:00',
      template_break_minutes: 60
    }],
    holidays: [{holiday_date:'2026-12-16',title:'Feriado de teste'}]
  });
  const holiday = result.assignments.find(x => x.work_date === '2026-12-16');
  assert.equal(holiday.day_type, 'feriado');
  assert.match(holiday.notes, /Feriado: Feriado de teste/);
});

test('geração sem modelo continua funcionando para ciclo alternado', () => {
  const result = generate({
    start: '2026-12-16', end: '2026-12-22',
    employees: [{
      id: 3, full_name: 'Colaborador sem modelo', department_id: 3,
      department_name: 'Suporte', schedule_mode: 'alternada',
      weekly_hours: 42, cycle_mode: 'alternada', cycle_start_date: '2026-12-16'
    }],
    holidays: []
  });
  assert.equal(result.assignments.length, 7);
  assert.equal(result.assignments[0].day_type, 'trabalho');
  assert.ok(result.assignments.every(x => x.start_time === '08:00' || x.day_type === 'folga'));
});


test('rodízio mensal escala um técnico por domingo e mantém 5x2', () => {
  const employees=[1,2,3,4].map(n=>({
    id:n,full_name:'Técnico '+n,department_id:9,department_name:'Técnica externa',
    schedule_mode:'alternada',weekly_hours:42,cycle_mode:'alternada',
    schedule_template_id:20,weekend_rotation_order:n,
    template_rotation_mode:'weekend_2x2',template_rotation_anchor_date:'2026-12-14',
    template_cycle_days:['trabalho','trabalho','trabalho','trabalho','trabalho','folga','folga'],
    template_start_time:'08:00:00',template_end_time:'17:00:00',template_break_minutes:60
  }));
  const result=generate({start:'2026-12-14',end:'2026-12-27',employees,holidays:[]});
  assert.equal(result.rotationErrors.length,0);
  const sundays=['2026-12-06','2026-12-13','2026-12-20','2026-12-27'].filter(d=>d>='2026-12-14');
  const sundayCounts=employees.map(e=>result.assignments.filter(a=>a.employee_id===e.id&&sundays.includes(a.work_date)&&a.day_type==='trabalho').length);
  assert.deepEqual(sundayCounts,[1,1,1,1]);
  for(const date of ['2026-12-19','2026-12-26'])assert.equal(result.assignments.filter(a=>a.work_date===date&&a.day_type==='trabalho').length,2);
  for(const date of ['2026-12-20','2026-12-27'])assert.equal(result.assignments.filter(a=>a.work_date===date&&a.day_type==='trabalho').length,2);
  for(const e of employees){
    for(const monday of ['2026-12-14','2026-12-21']){
      const end=new Date(Date.parse(monday+'T00:00:00Z')+6*86400000).toISOString().slice(0,10);
      const week=result.assignments.filter(a=>a.employee_id===e.id&&a.work_date>=monday&&a.work_date<=end);
      assert.equal(week.filter(a=>a.day_type==='trabalho').length,5);
      const off=week.map((a,i)=>a.day_type==='folga'?i:-1).filter(i=>i>=0);
      assert.equal(off.length,2);
      assert.ok(off[1]-off[0]===1||off[1]-off[0]===6, 'as duas folgas devem ser consecutivas, inclusive na virada domingo/segunda');
    }
  }
});
test('rodízio 2x2 bloqueia equipe sem quatro posições únicas', () => {
  const employees=[1,2,3].map(n=>({
    id:n,full_name:'Técnico '+n,department_id:9,department_name:'Técnica externa',
    weekly_hours: 42,schedule_template_id:20,weekend_rotation_order:n,
    template_rotation_mode:'weekend_2x2',template_rotation_anchor_date:'2026-12-14',
    template_cycle_days:['trabalho','trabalho','trabalho','trabalho','trabalho','folga','folga']
  }));
  const result=generate({start:'2026-12-14',end:'2026-12-20',employees,holidays:[]});
  assert.equal(result.rotationErrors.length,1);
  assert.ok(result.warnings.some(x=>x.includes('exatamente quatro técnicos')));
});

test('Suporte com seis colaboradores escala dois aos domingos e mantém 5x2',()=>{
 const employees=Array.from({length:6},(_,i)=>({id:20+i,full_name:'Suporte '+(i+1),department_id:30,department_name:'Suporte',schedule_mode:'alternada',weekly_hours:42,cycle_mode:'alternada'}));
 const result=generate({start:'2026-12-14',end:'2026-12-27',employees,holidays:[]});
 for(const date of ['2026-12-20','2026-12-27'])assert.equal(result.assignments.filter(a=>a.work_date===date&&a.day_type==='trabalho').length,2);
 for(const e of employees)for(const monday of ['2026-12-14','2026-12-21']){
  const end=new Date(Date.parse(monday+'T00:00:00Z')+6*86400000).toISOString().slice(0,10);
  const week=result.assignments.filter(a=>a.employee_id===e.id&&a.work_date>=monday&&a.work_date<=end);
  assert.equal(week.filter(a=>a.day_type==='trabalho').length,5);
  const off=week.map((a,i)=>a.day_type==='folga'?i:-1).filter(i=>i>=0);
  assert.equal(off.length,2);assert.ok(off[1]-off[0]===1||off[1]-off[0]===6);
 }
});


test('Financeiro respeita o modelo fixo selecionado em vez de forçar rodízio progressivo',()=>{
 const employees=[{id:101,full_name:'Stefanye',department_id:40,department_name:'Financeiro',schedule_mode:'alternada',weekly_hours:42,cycle_mode:'alternada',schedule_template_id:91,weekend_rotation_order:1,template_rotation_mode:'fixed',template_cycle_days:['folga','folga','trabalho','trabalho','trabalho','trabalho','trabalho'],template_start_time:'08:00:00',template_end_time:'17:00:00',template_break_minutes:60}];
 const result=generate({start:'2026-12-14',end:'2026-12-20',employees,holidays:[]});
 assert.deepEqual(result.assignments.map(x=>x.day_type),['folga','folga','trabalho','trabalho','trabalho','trabalho','trabalho']);
 assert.equal(result.rotationErrors.length,0);
});

test('Financeiro pode usar folgas progressivas quando esse modelo estiver selecionado',()=>{
 const names=['Stefanye','Leticia','Carol','Vitoria'];
 const employees=names.map((name,i)=>({id:111+i,full_name:name,department_id:41,department_name:'Financeiro',schedule_mode:'alternada',weekly_hours:42,cycle_mode:'alternada',schedule_template_id:92,template_rotation_mode:'progressive_2day',template_rotation_anchor_date:'2026-12-14',template_cycle_days:['trabalho','trabalho','trabalho','trabalho','trabalho','folga','folga'],template_start_time:'08:00:00',template_end_time:'17:00:00',template_break_minutes:60}));
 const result=generate({start:'2026-12-14',end:'2026-12-20',employees,holidays:[]});
 assert.equal(result.rotationErrors.length,0);
 for(const e of employees){const days=result.assignments.filter(a=>a.employee_id===e.id);assert.equal(days.filter(a=>a.day_type==='folga').length,2);}
});

test('Financeiro alterna grupos 1 a 4 nos domingos e aceita vários colaboradores no mesmo grupo',()=>{
 const employees=[
  {id:201,full_name:'Financeiro A',department_id:50,department_name:'Financeiro',schedule_mode:'alternada',weekly_hours:42,weekend_rotation_order:1},
  {id:202,full_name:'Financeiro B',department_id:50,department_name:'Financeiro',schedule_mode:'alternada',weekly_hours:42,weekend_rotation_order:1},
  {id:203,full_name:'Financeiro C',department_id:50,department_name:'Financeiro',schedule_mode:'alternada',weekly_hours:42,weekend_rotation_order:2},
  {id:204,full_name:'Financeiro D',department_id:50,department_name:'Financeiro',weekly_hours:42,weekend_rotation_order:3},
  {id:205,full_name:'Financeiro E',department_id:50,department_name:'Financeiro',weekly_hours:42,weekend_rotation_order:4}
 ];
 const result=generate({start:'2026-12-14',end:'2027-01-10',employees,holidays:[]});
 assert.equal(result.rotationErrors.length,0);
 const sundays=['2026-12-20','2026-12-27','2027-01-03','2027-01-10'];
 const expected=[[201,202],[203],[204],[205]];
 sundays.forEach((date,i)=>{const working=result.assignments.filter(a=>a.work_date===date&&a.day_type==='trabalho').map(a=>a.employee_id).sort();assert.deepEqual(working,expected[i].slice().sort());});
 for(const e of employees)for(const monday of ['2026-12-14','2026-12-21','2026-12-28','2027-01-04']){const end=new Date(Date.parse(monday+'T00:00:00Z')+6*86400000).toISOString().slice(0,10);const week=result.assignments.filter(a=>a.employee_id===e.id&&a.work_date>=monday&&a.work_date<=end);assert.equal(week.filter(a=>a.day_type==='trabalho').length,5);assert.equal(week.filter(a=>a.day_type==='folga').length,2);}
});


test('alerta de sequência informa o intervalo exato de dias consecutivos',()=>{
 const employees=[{id:301,full_name:'Daniel Freitas',department_id:70,department_name:'Técnica externa',schedule_mode:'propria',weekly_hours:42,cycle_mode:'individual',cycle_start_date:'2026-12-14'}];
 const previousAssignments=['2026-12-12','2026-12-13'].map(work_date=>({employee_id:301,work_date,day_type:'trabalho'}));
 const result=generate({start:'2026-12-14',end:'2026-12-18',employees,holidays:[],previousAssignments});
 const warning=result.streakExceptions.find(x=>x.employee==='Daniel Freitas');
 assert.equal(warning.max_consecutive_days,7);
 assert.equal(warning.streak_start,'2026-12-12');
 assert.equal(warning.streak_end,'2026-12-18');
 assert.ok(result.warnings.some(x=>x.includes('2026-12-12 a 2026-12-18')));
});
