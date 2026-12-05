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
