const test = require('node:test');
const assert = require('node:assert/strict');
const { generate } = require('../lib/schedule-generator');

test('modelo 5x2 gera cinco dias úteis e duas folgas consecutivas', () => {
  const result = generate({
    start: '2026-12-14', end: '2026-12-20',
    employees: [{
      id: 1, full_name: 'Amanda Lais', department_id: 1,
      department_name: 'DP', schedule_mode: 'propria',
      weekly_hours: 40, cycle_mode: 'alternada',
      template_cycle_days: ['trabalho','trabalho','trabalho','trabalho','trabalho','folga','folga'],
      template_start_time: '08:00:00', template_end_time: '17:00:00',
      template_break_minutes: 60
    }],
    holidays: []
  });
  assert.equal(result.assignments.length, 7);
  assert.deepEqual(result.assignments.map(x => x.day_type),
    ['trabalho','trabalho','trabalho','trabalho','trabalho','folga','folga']);
  assert.equal(result.assignments[0].start_time, '08:00');
  assert.equal(result.assignments[0].end_time, '17:00');
  assert.equal(result.assignments[0].break_minutes, 60);
});

test('feriado mantém classificação própria e não vira folga genérica', () => {
  const result = generate({
    start: '2026-12-14', end: '2026-12-20',
    employees: [{
      id: 2, full_name: 'Colaborador', department_id: 2,
      department_name: 'DP', schedule_mode: 'propria',
      weekly_hours: 40, cycle_mode: 'alternada',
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


test('rodízio 2x2 mantém dois técnicos no sábado e dois no domingo e 5x2 semanal', () => {
  const employees=[1,2,3,4].map(n=>({
    id:n,full_name:'Técnico '+n,department_id:9,department_name:'Técnica externa',
    schedule_mode:'alternada',weekly_hours:40,cycle_mode:'alternada',
    schedule_template_id:20,weekend_rotation_order:n,
    template_rotation_mode:'weekend_2x2',template_rotation_anchor_date:'2026-12-14',
    template_cycle_days:['trabalho','trabalho','trabalho','trabalho','trabalho','folga','folga'],
    template_start_time:'08:00:00',template_end_time:'17:00:00',template_break_minutes:60
  }));
  const result=generate({start:'2026-12-14',end:'2026-12-27',employees,holidays:[]});
  assert.equal(result.rotationErrors.length,0);
  for(const date of ['2026-12-19','2026-12-20','2026-12-26','2026-12-27']){
    const working=result.assignments.filter(a=>a.work_date===date&&a.day_type==='trabalho');
    assert.equal(working.length,2,date+' deve ter exatamente dois técnicos trabalhando');
  }
  for(const e of employees){
    for(const monday of ['2026-12-14','2026-12-21']){
      const week=result.assignments.filter(a=>a.employee_id===e.id&&a.work_date>=monday&&a.work_date<=new Date(Date.parse(monday+'T00:00:00Z')+6*86400000).toISOString().slice(0,10));
      assert.equal(week.filter(a=>a.day_type==='trabalho').length,5);
      assert.equal(week.filter(a=>a.day_type==='folga').length,2);
      const off=week.map((a,i)=>a.day_type==='folga'?i:-1).filter(i=>i>=0);
      assert.equal(off.length,2);
      assert.ok(off[1]-off[0]===1 || (off[0]===0&&off[1]===6));
    }
    const sundays=result.assignments.filter(a=>a.employee_id===e.id&&new Date(a.work_date+'T00:00:00Z').getUTCDay()===0);
    assert.ok(sundays.some(a=>a.day_type==='folga'));
  }
});

test('rodízio 2x2 bloqueia equipe sem quatro posições únicas', () => {
  const employees=[1,2,3].map(n=>({
    id:n,full_name:'Técnico '+n,department_id:9,department_name:'Técnica externa',
    weekly_hours:40,schedule_template_id:20,weekend_rotation_order:n,
    template_rotation_mode:'weekend_2x2',template_rotation_anchor_date:'2026-12-14',
    template_cycle_days:['trabalho','trabalho','trabalho','trabalho','trabalho','folga','folga']
  }));
  const result=generate({start:'2026-12-14',end:'2026-12-20',employees,holidays:[]});
  assert.equal(result.rotationErrors.length,1);
  assert.ok(result.warnings.some(x=>x.includes('exatamente quatro técnicos')));
});
