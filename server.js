const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

const app = express();
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL && process.env.DATABASE_URL.includes('railway') ? { rejectUnauthorized: false } : undefined
});
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET;

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '10mb' }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

function auth(req, res, next) {
  try {
    const token = req.cookies.sl_session;
    if (!token) return res.status(401).json({ error: 'Faça login para continuar.' });
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.clearCookie('sl_session');
    return res.status(401).json({ error: 'Sessão expirada. Entre novamente.' });
  }
}
function admin(req, res, next) {
  if (req.user.role !== 'admin' && req.user.role !== 'gestor') return res.status(403).json({ error: 'Sem permissão.' });
  next();
}
async function audit(userId, action, entity, entityId, details = {}) {
  await pool.query('INSERT INTO audit_logs(user_id,action,entity,entity_id,details) VALUES($1,$2,$3,$4,$5)', [userId, action, entity, entityId || null, JSON.stringify(details)]);
}

const timekeepingRouter = require('./lib/timekeeping-router');
app.use('/api/timekeeping', timekeepingRouter({ pool, auth, admin, audit }));
async function init() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL não configurada.');
  if (!JWT_SECRET || JWT_SECRET.length < 32) throw new Error('Configure JWT_SECRET com pelo menos 32 caracteres.');
  const schema = fs.readFileSync(path.join(__dirname, 'database/schema.sql'), 'utf8');
  await pool.query(schema);
  const timekeepingMigration = fs.readFileSync(path.join(__dirname, 'database/migrations/001_timekeeping.sql'), 'utf8');
  await pool.query(timekeepingMigration);
  await pool.query(`CREATE TABLE IF NOT EXISTS system_backups (
    id BIGSERIAL PRIMARY KEY,
    label TEXT NOT NULL,
    data JSONB NOT NULL,
    record_counts JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by BIGINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await pool.query('ALTER TABLE employees ADD COLUMN IF NOT EXISTS weekly_hours NUMERIC(5,2) NOT NULL DEFAULT 42');
  await pool.query('ALTER TABLE departments ADD COLUMN IF NOT EXISTS saturday_coverage SMALLINT NOT NULL DEFAULT 1 CHECK (saturday_coverage BETWEEN 0 AND 99)');
  await pool.query('ALTER TABLE departments ADD COLUMN IF NOT EXISTS sunday_coverage SMALLINT NOT NULL DEFAULT 1 CHECK (sunday_coverage BETWEEN 0 AND 99)');
  await pool.query("UPDATE departments SET saturday_coverage=0,sunday_coverage=0 WHERE LOWER(name)='dp'");
  await pool.query('ALTER TABLE employees ADD COLUMN IF NOT EXISTS cycle_mode TEXT NOT NULL DEFAULT \'alternada\'');
  await pool.query('ALTER TABLE employees ADD COLUMN IF NOT EXISTS cycle_start_date DATE');
  await pool.query('ALTER TABLE employees ADD COLUMN IF NOT EXISTS schedule_template_id BIGINT REFERENCES schedule_templates(id) ON DELETE SET NULL');
  await pool.query('ALTER TABLE employees ADD COLUMN IF NOT EXISTS weekend_rotation_order SMALLINT');
  await pool.query("ALTER TABLE schedule_templates ADD COLUMN IF NOT EXISTS rotation_mode TEXT NOT NULL DEFAULT 'fixed'");
  await pool.query("ALTER TABLE schedule_templates ADD COLUMN IF NOT EXISTS rotation_anchor_date DATE NOT NULL DEFAULT (DATE_TRUNC('week', CURRENT_DATE)::date)");
  await pool.query("ALTER TABLE schedule_templates DROP CONSTRAINT IF EXISTS schedule_templates_rotation_mode_check; ALTER TABLE schedule_templates ADD CONSTRAINT schedule_templates_rotation_mode_check CHECK (rotation_mode IN ('fixed','weekend_2x2','progressive_2day'))");
  await pool.query("ALTER TABLE employees DROP CONSTRAINT IF EXISTS employees_weekend_rotation_order_check; ALTER TABLE employees ADD CONSTRAINT employees_weekend_rotation_order_check CHECK (weekend_rotation_order IS NULL OR weekend_rotation_order BETWEEN 1 AND 4)");
  await pool.query("ALTER TABLE employees DROP CONSTRAINT IF EXISTS employees_cycle_mode_check; ALTER TABLE employees ADD CONSTRAINT employees_cycle_mode_check CHECK (cycle_mode IN ('alternada','individual'));");
  await pool.query('UPDATE employees SET weekly_hours=42 WHERE weekly_hours IS NULL');
  await pool.query('ALTER TABLE employees ALTER COLUMN weekly_hours SET DEFAULT 42');
  await pool.query('ALTER TABLE employees ALTER COLUMN weekly_hours SET NOT NULL');
  await pool.query("ALTER TABLE shift_assignments DROP CONSTRAINT IF EXISTS shift_assignments_day_type_check; ALTER TABLE shift_assignments ADD CONSTRAINT shift_assignments_day_type_check CHECK (day_type IN ('trabalho','folga','feriado','extra','ferias','plantao','pendente','falta','atestado'));");
  const defaults = [
    ['Técnica externa','alternada'], ['Suporte','alternada'], ['Comercial','propria'],
    ['N3','alternada'], ['Financeiro','alternada'], ['Vendas corporativas','propria'],
    ['DP','propria'], ['Supervisão','alternada']
  ];
  for (const item of defaults) await pool.query('INSERT INTO departments(name,schedule_mode) VALUES($1,$2) ON CONFLICT(name) DO NOTHING', item);
  // Modelos fixos iniciais para setores administrativos e equipes com folgas alternadas.
  // A criação é idempotente e não altera modelos já configurados nem vincula colaboradores automaticamente.
  const fixedTemplates = [
    ['5x2 — Financeiro (sábado e domingo)', ['trabalho','trabalho','trabalho','trabalho','trabalho','folga','folga'], '08:00', '17:00', 60, 'Modelo fixo semanal para o Financeiro. Ajuste os horários conforme a jornada aprovada.'],
    ['5x2 — Suporte (segunda e terça)', ['folga','folga','trabalho','trabalho','trabalho','trabalho','trabalho'], '08:00', '17:00', 60, 'Modelo com domingo trabalhado; use para distribuir a cobertura de domingo no Suporte.'],
    ['5x2 — Suporte (terça e quarta)', ['trabalho','folga','folga','trabalho','trabalho','trabalho','trabalho'], '08:00', '17:00', 60, 'Modelo com domingo trabalhado; use para alternar as folgas do Suporte.'],
    ['5x2 — Suporte (sábado e domingo)', ['trabalho','trabalho','trabalho','trabalho','trabalho','folga','folga'], '08:00', '17:00', 60, 'Modelo de dias úteis para alternância da equipe de Suporte.']
  ];
  for (const t of fixedTemplates) {
    await pool.query(
      `INSERT INTO schedule_templates(name,cycle_days,start_time,end_time,break_minutes,notes,rotation_mode)
       VALUES($1,$2::jsonb,$3,$4,$5,$6,'fixed')
       ON CONFLICT(name) DO UPDATE SET active=true, updated_at=NOW()`,
      [t[0], JSON.stringify(t[1]), t[2], t[3], t[4], t[5]]
    );
  }
  await pool.query(
    `INSERT INTO schedule_templates(name,cycle_days,start_time,end_time,break_minutes,notes,rotation_mode,rotation_anchor_date)
     VALUES($1,$2::jsonb,'08:00','17:00',60,$3,'progressive_2day',DATE_TRUNC('week',CURRENT_DATE)::date)
     ON CONFLICT(name) DO UPDATE SET active=true,rotation_mode='progressive_2day',updated_at=NOW()`,
    ['Técnica Externa — folgas progressivas 5x2', JSON.stringify(['folga','folga','trabalho','trabalho','trabalho','trabalho','trabalho']), 'Cada técnico folga dois dias consecutivos. O par avança dois dias a cada semana; posição 1 inicia segunda/terça, 2 quarta/quinta, 3 sexta/sábado, 4 domingo/segunda. Exige quatro técnicos com posições únicas.']
  );
  await pool.query("UPDATE employees SET department_id=(SELECT id FROM departments WHERE name='Suporte') WHERE full_name='Ana Lais' AND department_id=(SELECT id FROM departments WHERE name='Escritório - Iguatu')");
  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    const email = process.env.ADMIN_EMAIL.trim().toLowerCase();
    const hash = await bcrypt.hash(process.env.ADMIN_PASSWORD, 12);
    const exists = await pool.query('SELECT id FROM users WHERE email=$1', [email]);
    if (!exists.rowCount) {
      await pool.query('INSERT INTO users(email,password_hash,role) VALUES($1,$2,$3)', [email, hash, 'admin']);
      console.log('Conta administrativa inicial criada.');
    } else {
      await pool.query("UPDATE users SET password_hash=$1, role='admin' WHERE email=$2", [hash, email]);
      console.log('Credenciais e perfil da conta administrativa sincronizados com as variáveis ADMIN do ambiente.');
    }
  }
}
app.get('/api/health', async (_req, res) => {
  try { await pool.query('SELECT 1'); res.json({ ok: true, service: 'SL Escalas 5x2' }); }
  catch { res.status(503).json({ ok: false }); }
});
app.post('/api/login', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const result = await pool.query('SELECT id,email,password_hash,role FROM users WHERE email=$1', [email]);
  if (!result.rowCount || !(await bcrypt.compare(password, result.rows[0].password_hash))) return res.status(401).json({ error: 'E-mail ou senha inválidos.' });
  const u = result.rows[0];
  const token = jwt.sign({ id: u.id, email: u.email, role: u.role }, JWT_SECRET, { expiresIn: '8h' });
  res.cookie('sl_session', token, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', maxAge: 8 * 60 * 60 * 1000 });
  res.json({ user: { id: u.id, email: u.email, role: u.role } });
});
app.post('/api/logout', (_req, res) => { res.clearCookie('sl_session'); res.json({ ok: true }); });
app.get('/api/me', auth, (req, res) => res.json({ user: req.user }));
app.get('/api/departments', auth, async (_req, res) => {
  const r = await pool.query('SELECT d.*, count(e.id)::int AS employee_count FROM departments d LEFT JOIN employees e ON e.department_id=d.id AND e.active=true GROUP BY d.id ORDER BY d.name');
  res.json(r.rows);
});
app.post('/api/departments', auth, admin, async (req, res) => {
  const name = String(req.body.name || '').trim();
  const mode = req.body.schedule_mode === 'propria' ? 'propria' : 'alternada';
  if (!name) return res.status(400).json({ error: 'Informe o nome do setor.' });
  try {
    const r = await pool.query('INSERT INTO departments(name,schedule_mode) VALUES($1,$2) RETURNING *', [name, mode]);
    await audit(req.user.id, 'create', 'department', r.rows[0].id, r.rows[0]);
    res.status(201).json(r.rows[0]);
  } catch (e) { res.status(409).json({ error: 'Setor já cadastrado ou dados inválidos.' }); }
});
app.patch('/api/departments/:id/coverage', auth, admin, async (req,res) => {
  const id=Number(req.params.id);
  const saturday=Number(req.body.saturday_coverage), sunday=Number(req.body.sunday_coverage);
  if(!Number.isInteger(id)||id<=0)return res.status(400).json({error:'Setor inválido.'});
  if(!Number.isInteger(saturday)||!Number.isInteger(sunday)||saturday<0||saturday>99||sunday<0||sunday>99)
    return res.status(400).json({error:'Informe quantidades inteiras entre 0 e 99.'});
  const found=await pool.query('SELECT name FROM departments WHERE id=$1',[id]);
  if(!found.rowCount)return res.status(404).json({error:'Setor não encontrado.'});
  if(String(found.rows[0].name).trim().toLocaleLowerCase('pt-BR')==='dp'&&(saturday!==0||sunday!==0))
    return res.status(400).json({error:'O DP foi definido sem cobertura aos sábados e domingos.'});
  const r=await pool.query('UPDATE departments SET saturday_coverage=$1,sunday_coverage=$2 WHERE id=$3 RETURNING *',[saturday,sunday,id]);
  await audit(req.user.id,'update_weekend_coverage','department',id,{saturday_coverage:saturday,sunday_coverage:sunday});
  res.json(r.rows[0]);
});
app.delete('/api/departments/:id', auth, admin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Setor inválido.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const active = await client.query('SELECT full_name FROM employees WHERE department_id=$1 AND active=true ORDER BY full_name', [id]);
    if (active.rowCount) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Não é possível excluir: '+active.rowCount+' colaborador(es) ativo(s) ainda estão neste setor: '+active.rows.map(x=>x.full_name).join(', ')+'. Transfira os colaboradores primeiro.' });
    }
    const found = await client.query('SELECT id,name FROM departments WHERE id=$1 FOR UPDATE', [id]);
    if (!found.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Setor não encontrado.' });
    }
    await client.query('UPDATE employees SET department_id=NULL WHERE department_id=$1 AND active=false', [id]);
    await client.query('DELETE FROM departments WHERE id=$1', [id]);
    await audit(req.user.id, 'delete', 'department', id, found.rows[0]);
    await client.query('COMMIT');
    res.json({ ok: true, message: 'Setor excluído. Cadastros inativos foram preservados sem vínculo com o setor.' });
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: e.message || 'Não foi possível excluir o setor.' });
  } finally { client.release(); }
});
app.get('/api/employees', auth, async (_req, res) => {
  const r = await pool.query('SELECT e.*, d.name AS department_name FROM employees e LEFT JOIN departments d ON d.id=e.department_id ORDER BY e.full_name');
  res.json(r.rows);
});
app.post('/api/employees', auth, admin, async (req, res) => {
  const name = String(req.body.full_name || '').trim();
  const departmentId = req.body.department_id || null;
  if (!name) return res.status(400).json({ error: 'Informe o nome do colaborador.' });
  const r = await pool.query('INSERT INTO employees(full_name,department_id,notes,weekly_hours,cycle_mode,cycle_start_date) VALUES($1,$2,$3,$4,$5,$6) RETURNING *', [name, departmentId, req.body.notes || null, req.body.weekly_hours || null, req.body.cycle_mode === 'individual' ? 'individual' : 'alternada', req.body.cycle_start_date || null]);
  await audit(req.user.id, 'create', 'employee', r.rows[0].id, { full_name: name, department_id: departmentId });
  res.status(201).json(r.rows[0]);
});
app.patch('/api/employees/:id', auth, admin, async (req, res) => {
  const r = await pool.query('UPDATE employees SET full_name=COALESCE($1,full_name), department_id=COALESCE($2,department_id), active=COALESCE($3,active), notes=COALESCE($4,notes), weekly_hours=COALESCE($5,weekly_hours), cycle_mode=COALESCE($6,cycle_mode), cycle_start_date=COALESCE($7,cycle_start_date) WHERE id=$8 RETURNING *',
    [req.body.full_name || null, req.body.department_id ?? null, req.body.active ?? null, req.body.notes ?? null, req.body.weekly_hours ?? null, req.body.cycle_mode ?? null, req.body.cycle_start_date ?? null, req.params.id]);
  if (!r.rowCount) return res.status(404).json({ error: 'Colaborador não encontrado.' });
  await audit(req.user.id, 'update', 'employee', req.params.id, req.body);
  res.json(r.rows[0]);
});
app.delete('/api/employees/:id', auth, admin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Colaborador inválido.' });
  const r = await pool.query('UPDATE employees SET active=false WHERE id=$1 AND active=true RETURNING id,full_name', [id]);
  if (!r.rowCount) return res.status(404).json({ error: 'Colaborador não encontrado ou já inativo.' });
  await audit(req.user.id, 'deactivate', 'employee', id, r.rows[0]);
  res.json({ ok: true, message: 'Colaborador desativado. O histórico das escalas foi preservado.' });
});
app.get('/api/holidays', auth, async (_req, res) => {
  const r = await pool.query('SELECT * FROM holidays ORDER BY holiday_date');
  res.json(r.rows);
});
app.post('/api/holidays', auth, admin, async (req, res) => {
  if (!req.body.holiday_date || !req.body.title) return res.status(400).json({ error: 'Informe data e descrição do feriado.' });
  const r = await pool.query('INSERT INTO holidays(holiday_date,title) VALUES($1,$2) ON CONFLICT(holiday_date) DO UPDATE SET title=EXCLUDED.title RETURNING *', [req.body.holiday_date, req.body.title]);
  await audit(req.user.id, 'upsert', 'holiday', r.rows[0].id, r.rows[0]);
  res.status(201).json(r.rows[0]);
});
app.get('/api/schedules', auth, async (_req, res) => {
  const r = await pool.query('SELECT s.*, count(DISTINCT a.employee_id)::int AS employees, count(a.id)::int AS assignments FROM schedules s LEFT JOIN shift_assignments a ON a.schedule_id=s.id GROUP BY s.id ORDER BY s.start_date DESC');
  res.json(r.rows);
});
app.post('/api/schedules', auth, admin, async (req, res) => {
  const { title, start_date, end_date } = req.body;
  if (!title || !start_date || !end_date || end_date < start_date) return res.status(400).json({ error: 'Informe título e período válido.' });
  const r = await pool.query('INSERT INTO schedules(title,start_date,end_date,weekly_hours,created_by) VALUES($1,$2,$3,$4,$5) RETURNING *', [title, start_date, end_date, Number(req.body.weekly_hours || 42), req.user.id]);
  await audit(req.user.id, 'create', 'schedule', r.rows[0].id, r.rows[0]);
  res.status(201).json(r.rows[0]);
});

app.patch('/api/schedules/:id/status', auth, admin, async (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body.status || '');
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Escala inválida.' });
  if (!['rascunho','publicada','arquivada'].includes(status)) return res.status(400).json({ error: 'Status inválido.' });
  if (req.body.confirm !== true) return res.status(400).json({ error: 'Confirme a alteração de status.' });
  const r = await pool.query('UPDATE schedules SET status=$1 WHERE id=$2 RETURNING id,title,status', [status,id]);
  if (!r.rowCount) return res.status(404).json({ error: 'Escala não encontrada.' });
  await audit(req.user.id, 'change_status', 'schedule', id, { status });
  res.json({ ok: true, schedule: r.rows[0] });
});
app.delete('/api/schedules/:id', auth, admin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Escala inválida.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query('SELECT id,title,start_date,end_date FROM schedules WHERE id=$1 FOR UPDATE', [id]);
    if (!found.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Escala não encontrada.' });
    }
    await audit(req.user.id, 'delete', 'schedule', id, found.rows[0]);
    await client.query('DELETE FROM schedules WHERE id=$1', [id]);
    await client.query('COMMIT');
    res.json({ ok: true, message: 'Escala e suas marcações foram excluídas.' });
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: e.code==='23503' ? 'Não foi possível excluir: há registros vinculados à escala. Verifique solicitações de troca ou dependências.' : (e.message || 'Não foi possível excluir a escala.') });
  } finally { client.release(); }
});
app.post('/api/schedules/import-planilha', auth, admin, async (req, res) => {
  const model = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/planilha-original.json'), 'utf8'));
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const duplicate = await client.query('SELECT id FROM schedules WHERE title=$1 AND start_date=$2 AND end_date=$3', [model.title, model.start, model.end]);
    if (duplicate.rowCount) throw new Error('Este modelo já foi importado. Selecione a escala existente na lista.');
    const created = await client.query('INSERT INTO schedules(title,start_date,end_date,weekly_hours,created_by) VALUES($1,$2,$3,$4,$5) RETURNING *', [model.title, model.start, model.end, model.hours, req.user.id]);
    const scheduleId = created.rows[0].id;
    for (const holiday of (model.holidays || [])) await client.query('INSERT INTO holidays(holiday_date,title) VALUES($1,$2) ON CONFLICT(holiday_date) DO UPDATE SET title=EXCLUDED.title', [holiday.date, holiday.title]);
    const typeMap = { T:'trabalho', F:'folga', X:'extra', E:'extra', H:'feriado', V:'ferias', L:'plantao', P:'pendente' };
    const timeMap = Object.fromEntries(Object.entries(model.time_codes).map(([time, code]) => [code, time]));
    let employeesCreated = 0, assignmentsCreated = 0;
    for (const person of model.employees) {
      if (person.x.length !== 31 || person.t.length !== 31) throw new Error('Modelo de planilha inválido: quantidade de dias incorreta.');
      await client.query('INSERT INTO departments(name,schedule_mode) VALUES($1,$2) ON CONFLICT(name) DO NOTHING', [person.d, person.d === 'Comercial' ? 'propria' : 'alternada']);
      const dept = await client.query('SELECT id FROM departments WHERE name=$1', [person.d]);
      const employeeNotes = [person.note, person.roles ? 'Atuação: ' + person.roles.join(' / ') : null].filter(Boolean).join(' | ') || null;
      let employee = await client.query('SELECT id FROM employees WHERE full_name=$1 AND department_id=$2 ORDER BY id LIMIT 1', [person.n, dept.rows[0].id]);
      const weeklyHours = Number(person.weekly_hours_override || model.hours);
      if (!employee.rowCount) {
        employee = await client.query('INSERT INTO employees(full_name,department_id,notes,weekly_hours) VALUES($1,$2,$3,$4) RETURNING id', [person.n, dept.rows[0].id, employeeNotes, weeklyHours]);
        employeesCreated++;
      } else {
        await client.query('UPDATE employees SET notes=COALESCE(NULLIF(notes,\'\'),$1), weekly_hours=$2 WHERE id=$3', [employeeNotes, weeklyHours, employee.rows[0].id]);
      }
      const employeeId = employee.rows[0].id;
      for (let i=0; i<31; i++) {
        const dayType = typeMap[person.x[i]];
        if (!dayType) throw new Error('Modelo contém código de jornada desconhecido.');
        const time = timeMap[person.t[i]] || null;
        const parts = time ? time.split('-') : [null,null];
        const activeShift = ['trabalho','extra','plantao'].includes(dayType);
        const date = new Date(Date.parse(model.start + 'T00:00:00Z') + i*86400000).toISOString().slice(0,10);
        const dayNote = (person.day_notes || []).find(n => n.date === date)?.note || null;
        await client.query('INSERT INTO shift_assignments(schedule_id,employee_id,work_date,start_time,end_time,break_minutes,day_type,notes) VALUES($1,$2,($3::date + $4::int),$5,$6,60,$7,$8) ON CONFLICT(schedule_id,employee_id,work_date) DO UPDATE SET start_time=EXCLUDED.start_time,end_time=EXCLUDED.end_time,break_minutes=EXCLUDED.break_minutes,day_type=EXCLUDED.day_type,notes=EXCLUDED.notes', [scheduleId, employeeId, model.start, i, activeShift ? parts[0] : null, activeShift ? parts[1] : null, dayType, dayNote]);
        assignmentsCreated++;
      }
    }
    for (const duty of (model.finance_plantao || [])) {
      const person = await client.query("SELECT e.id FROM employees e JOIN departments d ON d.id=e.department_id WHERE d.name='Financeiro' AND e.full_name=$1 ORDER BY e.id LIMIT 1", [duty.employee]);
      if (person.rowCount) {
        const note = 'PLANTÃO FINANCEIRO — ' + duty.employee + ': ' + duty.observation;
        await client.query("UPDATE shift_assignments SET notes=concat_ws(' | ', NULLIF(notes,''), $4) WHERE schedule_id=$1 AND employee_id=$2 AND work_date=$3", [scheduleId, person.rows[0].id, duty.date, note]);
      }
    }
    await audit(req.user.id, 'import_planilha_modelo', 'schedule', scheduleId, { employees: model.employees.length, assignments: assignmentsCreated, finance_plantao: (model.finance_plantao || []).length, source: 'planilha 5x2 42h' });
    await client.query('COMMIT');
    res.status(201).json({ schedule: created.rows[0], employees: model.employees.length, created: employeesCreated, assignments: assignmentsCreated, finance_plantao: (model.finance_plantao || []).length, warnings: model.warnings || [] });
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: e.message || 'Não foi possível importar a planilha.' });
  } finally { client.release(); }
});

app.get('/api/schedules/:id/validation', auth, async (req, res) => {
  const model = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/planilha-original.json'), 'utf8'));
  const result = await pool.query('SELECT a.work_date::text, a.day_type, a.start_time::text, a.end_time::text, a.break_minutes, e.id AS employee_id, e.full_name, e.weekly_hours, d.name AS department_name FROM shift_assignments a JOIN employees e ON e.id=a.employee_id LEFT JOIN departments d ON d.id=e.department_id WHERE a.schedule_id=$1 ORDER BY e.full_name,a.work_date', [req.params.id]);
  const byPersonDate = new Map(result.rows.map(r => [r.full_name+'|'+r.work_date, r]));
  const conflicts = [];
  const splitNames = value => String(value || '').split(/\s+e\s+|,\s*/).map(x=>x.trim()).filter(Boolean);
  for (const day of (model.coverage || [])) {
    for (const field of ['technicians','support','commercial','finance','assare']) {
      const raw = String(day[field] || '');
      if (!raw || raw === 'A DEFINIR' || raw.includes('Sem expediente') || raw.includes('Sem plantão')) continue;
      for (const name of splitNames(raw)) {
        const assignment = byPersonDate.get(name+'|'+day.date);
        if (assignment && assignment.day_type === 'folga') conflicts.push({date:day.date,employee:name,area:field,issue:'Cobertura proposta, mas o calendário marca FOLGA.'});
        if (!assignment) conflicts.push({date:day.date,employee:name,area:field,issue:'Pessoa indicada na cobertura sem marcação na escala.'});
      }
    }
  }
  const weekly = [];
  for (const fromStr of ['2026-12-21','2026-12-28','2027-01-04']) {
    const from = new Date(fromStr+'T00:00:00Z');
    const to = new Date(from.getTime()+6*86400000);
    const toStr=to.toISOString().slice(0,10);
    const groups = new Map();
    for (const row of result.rows) {
      if (row.work_date < fromStr || row.work_date > toStr) continue;
      if (!groups.has(row.employee_id)) groups.set(row.employee_id,{employee:row.full_name,department:row.department_name,expected:Number(row.weekly_hours||42),days:0,hours:0});
      const g=groups.get(row.employee_id);
      if (['trabalho','extra','plantao'].includes(row.day_type)) {
        g.days++;
        if (row.start_time && row.end_time) {
          const mins=t=>{const m=String(t).match(/(\d{2}):(\d{2})/);return m?Number(m[1])*60+Number(m[2]):0;};
          let span=mins(row.end_time)-mins(row.start_time); if(span<0)span+=1440;
          g.hours+=(span-Number(row.break_minutes||0))/60;
        }
      }
    }
    for (const g of groups.values()) {
      const hourGap=Math.abs(g.hours-g.expected);
      if (g.days!==5 || hourGap>0.1) weekly.push({...g,week_start:fromStr,week_end:toStr,issue:'Previsto 5 dias e '+g.expected+'h; escala tem '+g.days+' dias e '+g.hours.toFixed(1)+'h calculadas.'});
    }
  }
  res.json({warnings:model.warnings||[],coverage_conflicts:conflicts,weekly_exceptions:weekly,finance_plantao:model.finance_plantao||[],rules:model.operational_rules||{}});
});
app.get('/api/schedules/:id/assignments', auth, async (req, res) => {
  const r = await pool.query('SELECT a.*, e.full_name, d.name AS department_name FROM shift_assignments a JOIN employees e ON e.id=a.employee_id LEFT JOIN departments d ON d.id=e.department_id WHERE a.schedule_id=$1 ORDER BY a.work_date,e.full_name', [req.params.id]);
  res.json(r.rows);
});
app.post('/api/schedules/:id/assignments', auth, admin, async (req, res) => {
  const { employee_id, work_date, day_type } = req.body;
  if (!employee_id || !work_date) return res.status(400).json({ error: 'Informe colaborador e data.' });
  const kind = ['trabalho','folga','feriado','extra','ferias','plantao','pendente','falta','atestado'].includes(day_type) ? day_type : 'trabalho';
  const r = await pool.query(`INSERT INTO shift_assignments(schedule_id,employee_id,work_date,start_time,end_time,break_minutes,day_type,notes)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8)
    ON CONFLICT(schedule_id,employee_id,work_date) DO UPDATE SET start_time=EXCLUDED.start_time,end_time=EXCLUDED.end_time,break_minutes=EXCLUDED.break_minutes,day_type=EXCLUDED.day_type,notes=EXCLUDED.notes RETURNING *`,
    [req.params.id, employee_id, work_date, req.body.start_time || null, req.body.end_time || null, Number(req.body.break_minutes ?? 60), kind, req.body.notes || null]);
  await audit(req.user.id, 'upsert', 'shift_assignment', r.rows[0].id, r.rows[0]);
  res.status(201).json(r.rows[0]);
});
app.post('/api/schedules/:id/assignments/bulk', auth, admin, async (req, res) => {
  const scheduleId = Number(req.params.id);
  const items = Array.isArray(req.body.assignments) ? req.body.assignments : [];
  if (!Number.isInteger(scheduleId) || scheduleId <= 0 || !items.length || items.length > 20000) {
    return res.status(400).json({ error: 'Envie uma escala válida e até 20.000 marcações.' });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const schedule = await client.query('SELECT start_date::text AS start_date,end_date::text AS end_date FROM schedules WHERE id=$1 FOR UPDATE', [scheduleId]);
    if (!schedule.rowCount) throw new Error('Escala não encontrada.');
    const startDate = String(schedule.rows[0].start_date).slice(0,10);
    const endDate = String(schedule.rows[0].end_date).slice(0,10);
    const allowed = new Set(['trabalho','folga','feriado','extra','ferias','plantao','pendente','falta','atestado','remover']);
    const employeeIds = new Set();
    const uniqueKeys = new Set();
    const rows = [];
    for (let index = 0; index < items.length; index++) {
      const item = items[index] || {};
      const employeeId = Number(item.employee_id);
      const date = String(item.work_date || '');
      const kind = String(item.day_type || '');
      const parsed = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(date + 'T00:00:00.000Z') : null;
      if (!Number.isInteger(employeeId) || employeeId <= 0) throw new Error('Marcação ' + (index+1) + ': colaborador inválido.');
      if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0,10) !== date) throw new Error('Marcação ' + (index+1) + ': data inválida (' + date + ').');
      if (date < startDate || date > endDate) throw new Error('Marcação ' + (index+1) + ': data fora do período da escala.');
      if (!allowed.has(kind)) throw new Error('Marcação ' + (index+1) + ': tipo inválido.');
      const key = employeeId + '|' + date;
      if (uniqueKeys.has(key)) throw new Error('Há marcações duplicadas para o mesmo colaborador e dia (' + date + ').');
      uniqueKeys.add(key);
      employeeIds.add(employeeId);
      const hasShift = ['trabalho','extra','plantao'].includes(kind);
      const breakMinutes = Number(item.break_minutes ?? 60);
      if (!Number.isInteger(breakMinutes) || breakMinutes < 0 || breakMinutes > 1440) throw new Error('Marcação ' + (index+1) + ': intervalo inválido.');
      rows.push({
        employee_id: employeeId, work_date: date, day_type: kind,
        start_time: hasShift ? String(item.start_time || '08:00') : null,
        end_time: hasShift ? String(item.end_time || '17:00') : null,
        break_minutes: breakMinutes, notes: item.notes == null ? null : String(item.notes)
      });
    }
    const activeEmployees = await client.query('SELECT id FROM employees WHERE active=true AND id=ANY($1::bigint[])', [[...employeeIds]]);
    const activeIds = new Set(activeEmployees.rows.map(row => Number(row.id)));
    const missing = [...employeeIds].filter(id => !activeIds.has(id));
    if (missing.length) throw new Error('Colaborador inativo ou inexistente: ' + missing.join(', ') + '.');
    const removals = rows.filter(row => row.day_type === 'remover');
    if (removals.length) {
      await client.query(
        'DELETE FROM shift_assignments a USING unnest($1::bigint[],$2::date[]) AS x(employee_id,work_date) WHERE a.schedule_id=$3 AND a.employee_id=x.employee_id AND a.work_date=x.work_date',
        [removals.map(x=>x.employee_id), removals.map(x=>x.work_date), scheduleId]
      );
    }
    const writes = rows.filter(row => row.day_type !== 'remover');
    if (writes.length) {
      await client.query(
        `INSERT INTO shift_assignments(schedule_id,employee_id,work_date,start_time,end_time,break_minutes,day_type,notes)
         SELECT $1,x.employee_id,x.work_date,
           NULLIF(x.start_time,'')::time,NULLIF(x.end_time,'')::time,
           x.break_minutes,x.day_type,x.notes
         FROM unnest($2::bigint[],$3::date[],$4::text[],$5::text[],$6::integer[],$7::text[],$8::text[])
         AS x(employee_id,work_date,start_time,end_time,break_minutes,day_type,notes)
         ON CONFLICT(schedule_id,employee_id,work_date) DO UPDATE SET
           start_time=EXCLUDED.start_time,end_time=EXCLUDED.end_time,
           break_minutes=EXCLUDED.break_minutes,day_type=EXCLUDED.day_type,notes=EXCLUDED.notes`,
        [scheduleId,writes.map(x=>x.employee_id),writes.map(x=>x.work_date),writes.map(x=>x.start_time||''),writes.map(x=>x.end_time||''),writes.map(x=>x.break_minutes),writes.map(x=>x.day_type),writes.map(x=>x.notes)]
      );
    }
    await audit(req.user.id, 'bulk_upsert', 'shift_assignment', scheduleId, { count: items.length, inserted_or_updated: writes.length, removed: removals.length });
    await client.query('COMMIT');
    res.json({ saved: items.length, written: writes.length, removed: removals.length, confirmed: true });
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: e.message || 'Não foi possível salvar a grade. Nenhuma alteração foi confirmada.' });
  } finally { client.release(); }
});
app.post('/api/schedules/:id/reset', auth, admin, async (req,res)=>{
  const scheduleId=Number(req.params.id);
  const employeeId=req.body.employee_id==null?null:Number(req.body.employee_id);
  if(!Number.isInteger(scheduleId)||scheduleId<=0)return res.status(400).json({error:'Escala inválida.'});
  if(req.body.confirm!==true)return res.status(400).json({error:'Confirme o reset antes de continuar.'});
  if(employeeId!==null&&(!Number.isInteger(employeeId)||employeeId<=0))return res.status(400).json({error:'Colaborador inválido.'});
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const schedule=await client.query('SELECT id,title,start_date::text,end_date::text FROM schedules WHERE id=$1 FOR UPDATE',[scheduleId]);
    if(!schedule.rowCount)throw new Error('Escala não encontrada.');
    if(employeeId!==null){
      const employee=await client.query('SELECT id,full_name FROM employees WHERE id=$1',[employeeId]);
      if(!employee.rowCount)throw new Error('Colaborador não encontrado.');
    }
    const deleted=employeeId===null
      ? await client.query('DELETE FROM shift_assignments WHERE schedule_id=$1 RETURNING id',[scheduleId])
      : await client.query('DELETE FROM shift_assignments WHERE schedule_id=$1 AND employee_id=$2 RETURNING id',[scheduleId,employeeId]);
    await audit(req.user.id,'reset_schedule_assignments','schedule',scheduleId,{employee_id:employeeId,deleted:deleted.rowCount});
    await client.query('COMMIT');
    res.json({ok:true,deleted:deleted.rowCount,employee_id:employeeId,message:employeeId===null?'Escala limpa.':'Marcações do colaborador removidas.'});
  }catch(e){
    await client.query('ROLLBACK');
    res.status(400).json({error:e.message||'Não foi possível resetar a escala.'});
  }finally{client.release();}
});

app.post('/api/schedules/generate', auth, admin, async (req,res)=>{
  const {start_date,end_date,title,action}=req.body||{};
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(start_date||''))||!/^\d{4}-\d{2}-\d{2}$/.test(String(end_date||''))||end_date<start_date)
    return res.status(400).json({error:'Informe início e fim válidos para a nova escala.'});
  const span=(Date.parse(end_date+'T00:00:00Z')-Date.parse(start_date+'T00:00:00Z'))/86400000+1;
  if(span>62)return res.status(400).json({error:'O gerador aceita períodos de até 62 dias por vez.'});
  const employeesResult=await pool.query("SELECT e.id,e.full_name,e.notes,e.weekly_hours,e.cycle_mode,e.cycle_start_date::text,e.schedule_template_id,t.cycle_days AS template_cycle_days,t.start_time::text AS template_start_time,t.end_time::text AS template_end_time,t.break_minutes AS template_break_minutes,t.rotation_mode AS template_rotation_mode,t.rotation_anchor_date::text AS template_rotation_anchor_date,e.weekend_rotation_order,d.id AS department_id,d.name AS department_name,d.schedule_mode FROM employees e LEFT JOIN departments d ON d.id=e.department_id LEFT JOIN schedule_templates t ON t.id=e.schedule_template_id AND t.active=true WHERE e.active=true ORDER BY d.name,e.full_name");
  if(!employeesResult.rowCount)return res.status(400).json({error:'Cadastre ou importe os colaboradores antes de gerar.'});
  const holidayResult=await pool.query('SELECT holiday_date::text,title FROM holidays WHERE holiday_date BETWEEN $1 AND $2 ORDER BY holiday_date',[start_date,end_date]);
  const prior=await pool.query("SELECT DISTINCT ON (a.employee_id) a.employee_id,a.start_time::text FROM shift_assignments a JOIN schedules s ON s.id=a.schedule_id WHERE s.end_date < $1 AND a.start_time IS NOT NULL ORDER BY a.employee_id,s.end_date DESC,a.work_date DESC",[start_date]);
  const previousTimes={};for(const row of prior.rows)previousTimes[String(row.employee_id)]={start:String(row.start_time).slice(0,5)};
  const previousSchedule=await pool.query("SELECT id,end_date::text FROM schedules WHERE end_date < $1 ORDER BY end_date DESC LIMIT 1",[start_date]);
  let previousAssignments=[];
  if(previousSchedule.rowCount){
    const p=await pool.query("SELECT employee_id,work_date::text,day_type,notes FROM shift_assignments WHERE schedule_id=$1 AND work_date >= ($2::date - INTERVAL '28 days') ORDER BY employee_id,work_date",[previousSchedule.rows[0].id,previousSchedule.rows[0].end_date]);
    previousAssignments=p.rows;
  }
  const generator=require('./lib/schedule-generator');
  const result=generator.generate({start:start_date,end:end_date,employees:employeesResult.rows,holidays:holidayResult.rows,previousTimes,previousAssignments,cycleOrigin:req.body.cycle_origin||start_date});
  if(action!=='create')return res.json({...result,preview:true,notice:'Prévia não salva. Revise os alertas e confirme antes de criar.'});
  if(req.body.confirm!==true)return res.status(400).json({error:'Confirme a criação após revisar a prévia.'});
  if((result.pending.length||result.weeklyExceptions.length||result.warnings.length)&&req.body.accept_warnings!==true)
    return res.status(409).json({error:'Existem pendências. Revise a prévia e confirme explicitamente que aceita criar em rascunho.',...result});
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const duplicate=await client.query("SELECT id FROM schedules WHERE start_date=$1 AND end_date=$2 AND status<>'arquivada' LIMIT 1",[start_date,end_date]);
    if(duplicate.rowCount)throw new Error('Já existe uma escala cadastrada para esse mesmo período. Abra a escala existente ou ajuste as datas.');
    const schedule=await client.query("INSERT INTO schedules(title,start_date,end_date,weekly_hours,created_by,status) VALUES($1,$2,$3,42,$4,'rascunho') RETURNING *",[String(title||'Escala automática '+start_date+' a '+end_date).slice(0,180),start_date,end_date,req.user.id]);
    const sid=schedule.rows[0].id;
    for(const a of result.assignments){
      await client.query('INSERT INTO shift_assignments(schedule_id,employee_id,work_date,start_time,end_time,break_minutes,day_type,notes) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[sid,a.employee_id,a.work_date,a.start_time,a.end_time,a.break_minutes,a.day_type,a.notes]);
    }
    await audit(req.user.id,'generate_schedule','schedule',sid,{start_date,end_date,summary:result.summary,warnings:result.warnings.length,pending:result.pending.length,weekly_exceptions:result.weeklyExceptions.length});
    await client.query('COMMIT');
    res.status(201).json({created:true,schedule:schedule.rows[0],...result});
  }catch(e){await client.query('ROLLBACK');res.status(400).json({error:e.message||'Falha ao gravar a escala gerada.'});}
  finally{client.release();}
});

app.post('/api/schedules/:id/fill-from-models', auth, admin, async (req,res)=>{
  const scheduleId=Number(req.params.id);
  if(!Number.isInteger(scheduleId))return res.status(400).json({error:'Escala inválida.'});
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const sr=await client.query("SELECT id,start_date::text,end_date::text,status FROM schedules WHERE id=$1 FOR UPDATE",[scheduleId]);
    if(!sr.rowCount)throw new Error('Escala não encontrada.');
    const schedule=sr.rows[0];
    if(schedule.status!=='rascunho')throw new Error('Só é possível preencher automaticamente uma escala em rascunho.');
    const employees=await client.query("SELECT e.id,e.full_name,e.notes,e.weekly_hours,e.cycle_mode,e.cycle_start_date::text,e.schedule_template_id,t.cycle_days AS template_cycle_days,t.start_time::text AS template_start_time,t.end_time::text AS template_end_time,t.break_minutes AS template_break_minutes,t.rotation_mode AS template_rotation_mode,t.rotation_anchor_date::text AS template_rotation_anchor_date,e.weekend_rotation_order,d.id AS department_id,d.name AS department_name,d.schedule_mode FROM employees e LEFT JOIN departments d ON d.id=e.department_id LEFT JOIN schedule_templates t ON t.id=e.schedule_template_id AND t.active=true WHERE e.active=true ORDER BY d.name,e.full_name");
    if(!employees.rowCount)throw new Error('Não há colaboradores ativos.');
    const holidays=await client.query('SELECT holiday_date::text,title FROM holidays WHERE holiday_date BETWEEN $1 AND $2',[schedule.start_date,schedule.end_date]);
    const generator=require('./lib/schedule-generator');
    const result=generator.generate({start:schedule.start_date,end:schedule.end_date,employees:employees.rows,holidays:holidays.rows,cycleOrigin:schedule.start_date});
    const removed=await client.query('DELETE FROM shift_assignments WHERE schedule_id=$1',[scheduleId]);
    let inserted=0;
    for(const a of result.assignments){
      await client.query(`INSERT INTO shift_assignments(schedule_id,employee_id,work_date,start_time,end_time,break_minutes,day_type,notes)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
        [scheduleId,a.employee_id,a.work_date,a.start_time,a.end_time,a.break_minutes,a.day_type,a.notes]);
      inserted++;
    }
    await audit(req.user.id,'regenerate_schedule_from_models','schedule',scheduleId,{inserted,removed:removed.rowCount,employees:employees.rowCount,templates:employees.rows.filter(e=>e.schedule_template_id).length});
    await client.query('COMMIT');
    res.json({ok:true,inserted,removed:removed.rowCount,preserved:0,employees:employees.rowCount,templates:employees.rows.filter(e=>e.schedule_template_id).length,warnings:result.warnings,pending:result.pending});
  }catch(e){await client.query('ROLLBACK');res.status(400).json({error:e.message||'Não foi possível preencher a escala.'});}
  finally{client.release();}
});

app.get('/api/schedule-templates', auth, async (_req,res)=>{
  const r=await pool.query('SELECT t.*, count(e.id)::int AS employee_count FROM schedule_templates t LEFT JOIN employees e ON e.schedule_template_id=t.id AND e.active=true WHERE t.active=true GROUP BY t.id ORDER BY t.name');
  res.json(r.rows);
});
app.post('/api/schedule-templates', auth, admin, async (req,res)=>{
  const name=String(req.body.name||'').trim();
  const days=Array.isArray(req.body.cycle_days)?req.body.cycle_days:[];
  const off=days.map((x,i)=>x==='folga'?i:-1).filter(i=>i>=0);
  const valid=days.length===7&&days.every(x=>x==='trabalho'||x==='folga')&&days.filter(x=>x==='trabalho').length===5&&off.length===2&&((off[1]-off[0]===1)||(off[0]===0&&off[1]===6));
  if(!name)return res.status(400).json({error:'Informe o nome do modelo.'});
  if(!valid)return res.status(400).json({error:'O ciclo precisa ter exatamente 5 dias de trabalho e 2 dias consecutivos de folga.'});
  const start=String(req.body.start_time||'08:00'),end=String(req.body.end_time||'17:00'),breakMinutes=Number(req.body.break_minutes??60);
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(start)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(end)||!Number.isInteger(breakMinutes)||breakMinutes<0||breakMinutes>240)
    return res.status(400).json({error:'Confira os horários e o intervalo do modelo.'});
  try{
    const r=await pool.query(`INSERT INTO schedule_templates(name,cycle_days,start_time,end_time,break_minutes,notes,rotation_mode,rotation_anchor_date) VALUES($1,$2::jsonb,$3,$4,$5,$6,$7,COALESCE($8::date,DATE_TRUNC('week',CURRENT_DATE)::date)) RETURNING *`,[name,JSON.stringify(days),start,end,breakMinutes,req.body.notes||null,['weekend_2x2','progressive_2day'].includes(req.body.rotation_mode)?req.body.rotation_mode:'fixed',req.body.rotation_anchor_date||null]);
    await audit(req.user.id,'create','schedule_template',r.rows[0].id,r.rows[0]);res.status(201).json(r.rows[0]);
  }catch(e){res.status(409).json({error:'Já existe um modelo com esse nome ou os dados são inválidos.'});}
});
app.patch('/api/schedule-templates/:id', auth, admin, async (req,res)=>{
  const days=Array.isArray(req.body.cycle_days)?req.body.cycle_days:null;
  if(days){const off=days.map((x,i)=>x==='folga'?i:-1).filter(i=>i>=0);const valid=days.length===7&&days.every(x=>x==='trabalho'||x==='folga')&&days.filter(x=>x==='trabalho').length===5&&off.length===2&&((off[1]-off[0]===1)||(off[0]===0&&off[1]===6));if(!valid)return res.status(400).json({error:'O ciclo precisa ter exatamente 5 dias de trabalho e 2 dias consecutivos de folga.'});}
  const r=await pool.query('UPDATE schedule_templates SET name=COALESCE($1,name),cycle_days=COALESCE($2::jsonb,cycle_days),start_time=COALESCE($3,start_time),end_time=COALESCE($4,end_time),break_minutes=COALESCE($5,break_minutes),notes=COALESCE($6,notes),rotation_mode=COALESCE($7,rotation_mode),rotation_anchor_date=COALESCE($8::date,rotation_anchor_date),updated_at=NOW() WHERE id=$9 AND active=true RETURNING *',
   [req.body.name||null,days?JSON.stringify(days):null,req.body.start_time||null,req.body.end_time||null,req.body.break_minutes??null,req.body.notes??null,req.body.rotation_mode||null,req.body.rotation_anchor_date||null,req.params.id]);
  if(!r.rowCount)return res.status(404).json({error:'Modelo não encontrado.'});
  await audit(req.user.id,'update','schedule_template',req.params.id,req.body);res.json(r.rows[0]);
});
app.delete('/api/schedule-templates/:id', auth, admin, async (req,res)=>{
  const id=Number(req.params.id);
  const used=await pool.query('SELECT count(*)::int AS total FROM employees WHERE schedule_template_id=$1 AND active=true',[id]);
  if(used.rows[0].total)return res.status(409).json({error:'Este modelo está associado a '+used.rows[0].total+' colaborador(es). Desvincule antes de arquivar.'});
  const r=await pool.query('UPDATE schedule_templates SET active=false,updated_at=NOW() WHERE id=$1 AND active=true RETURNING id,name',[id]);
  if(!r.rowCount)return res.status(404).json({error:'Modelo não encontrado.'});
  await audit(req.user.id,'archive','schedule_template',id,r.rows[0]);res.json({ok:true});
});
app.patch('/api/employees/:id/template', auth, admin, async (req,res)=>{
  const templateId=req.body.schedule_template_id===null?null:Number(req.body.schedule_template_id);
  const rotationOrder=req.body.weekend_rotation_order===null||req.body.weekend_rotation_order===undefined?null:Number(req.body.weekend_rotation_order);
  if(templateId!==null&&!Number.isInteger(templateId))return res.status(400).json({error:'Modelo inválido.'});
  if(rotationOrder!==null&&(!Number.isInteger(rotationOrder)||rotationOrder<1||rotationOrder>4))return res.status(400).json({error:'A posição do rodízio deve ser de 1 a 4.'});
  if(templateId!==null){
    const t=await pool.query('SELECT id,rotation_mode FROM schedule_templates WHERE id=$1 AND active=true',[templateId]);
    if(!t.rowCount)return res.status(404).json({error:'Modelo não encontrado.'});
    const owner=await pool.query('SELECT d.name AS department_name FROM employees e LEFT JOIN departments d ON d.id=e.department_id WHERE e.id=$1',[req.params.id]);if(!owner.rowCount)return res.status(404).json({error:'Colaborador não encontrado.'});const department=String(owner.rows[0].department_name||'').trim().toLocaleLowerCase('pt-BR');const isTech=['técnica externa','técnica externa reversa'].includes(department);const isFinance=department==='financeiro';if(t.rows[0].rotation_mode==='weekend_2x2'&&!isTech)return res.status(400).json({error:'O rodízio 2x2 é exclusivo da Técnica Externa.'});if(t.rows[0].rotation_mode==='progressive_2day'&&!isTech&&!isFinance)return res.status(400).json({error:'Folgas progressivas estão disponíveis para Financeiro e Técnica Externa.'});if(isTech&&['weekend_2x2','progressive_2day'].includes(t.rows[0].rotation_mode)&&rotationOrder===null)return res.status(400).json({error:'Defina a posição do técnico no rodízio (1 a 4).'});
    if(rotationOrder!==null){
      const owner=await pool.query('SELECT d.name AS department_name FROM employees e LEFT JOIN departments d ON d.id=e.department_id WHERE e.id=$1',[req.params.id]);
      const isFinance=String(owner.rows[0]?.department_name||'').trim().toLocaleLowerCase('pt-BR')==='financeiro';
      if(!isFinance){const duplicate=await pool.query('SELECT id,full_name FROM employees WHERE id<>$1 AND department_id=(SELECT department_id FROM employees WHERE id=$1) AND schedule_template_id=$2 AND weekend_rotation_order=$3 AND active=true',[req.params.id,templateId,rotationOrder]);if(duplicate.rowCount)return res.status(409).json({error:'Esta posição já está atribuída a '+duplicate.rows[0].full_name+'.'});}
    }
  } else if(rotationOrder!==null){
    const owner=await pool.query('SELECT d.name AS department_name FROM employees e LEFT JOIN departments d ON d.id=e.department_id WHERE e.id=$1',[req.params.id]);
    if(String(owner.rows[0]?.department_name||'').trim().toLocaleLowerCase('pt-BR')!=='financeiro')return res.status(400).json({error:'Grupo de domingo sem modelo só é permitido no Financeiro.'});
  }
  const r=await pool.query('UPDATE employees SET schedule_template_id=$1,weekend_rotation_order=$2 WHERE id=$3 RETURNING id,full_name,schedule_template_id,weekend_rotation_order',[templateId,rotationOrder,req.params.id]);
  if(!r.rowCount)return res.status(404).json({error:'Colaborador não encontrado.'});
  await audit(req.user.id,'assign_template','employee',req.params.id,r.rows[0]);res.json(r.rows[0]);
});
app.post('/api/swaps', auth, admin, async (req, res) => {
  const { schedule_id, requester_employee_id, target_employee_id, requester_date, target_date } = req.body;
  if (!schedule_id || !requester_employee_id || !target_employee_id || !requester_date || !target_date) return res.status(400).json({ error: 'Preencha todos os dados da troca.' });
  const r = await pool.query('INSERT INTO swap_requests(schedule_id,requester_employee_id,target_employee_id,requester_date,target_date) VALUES($1,$2,$3,$4,$5) RETURNING *', [schedule_id, requester_employee_id, target_employee_id, requester_date, target_date]);
  await audit(req.user.id, 'create', 'swap_request', r.rows[0].id, r.rows[0]);
  res.status(201).json(r.rows[0]);
});

const BACKUP_TABLES=['departments','schedule_templates','employees','users','holidays','schedules','shift_assignments','swap_requests','audit_logs','time_punches','time_punch_corrections','leave_requests','timekeeping_settings'];
app.get('/api/backups',auth,admin,async(_req,res)=>{
 const r=await pool.query('SELECT id,label,record_counts,created_at,created_by FROM system_backups ORDER BY created_at DESC LIMIT 100');
 res.json(r.rows);
});
app.post('/api/backups',auth,admin,async(req,res)=>{
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  const data={},counts={};
  for(const table of BACKUP_TABLES){
   const r=await client.query('SELECT * FROM '+table+' ORDER BY id');
   data[table]=r.rows;counts[table]=r.rowCount;
  }
  const label=String(req.body.label||'Backup manual').slice(0,120);
  const saved=await client.query('INSERT INTO system_backups(label,data,record_counts,created_by) VALUES($1,$2::jsonb,$3::jsonb,$4) RETURNING id,label,record_counts,created_at,created_by',[label,JSON.stringify(data),JSON.stringify(counts),req.user.id]);
  await client.query('COMMIT');
  res.status(201).json(saved.rows[0]);
 }catch(e){await client.query('ROLLBACK');res.status(500).json({error:'Não foi possível criar o backup: '+e.message});}
 finally{client.release();}
});
app.delete('/api/backups/:id',auth,admin,async(req,res)=>{
 const id=Number(req.params.id);
 if(!Number.isInteger(id)||id<=0)return res.status(400).json({error:'Backup inválido.'});
 const r=await pool.query('DELETE FROM system_backups WHERE id=$1 RETURNING id,label',[id]);
 if(!r.rowCount)return res.status(404).json({error:'Backup não encontrado.'});
 await audit(req.user.id,'delete','system_backup',id,{label:r.rows[0].label});
 res.json({ok:true,message:'Backup #'+id+' excluído com sucesso.'});
});
app.get('/api/backups/:id/download',auth,admin,async(req,res)=>{
 const r=await pool.query('SELECT id,label,data,record_counts,created_at FROM system_backups WHERE id=$1',[req.params.id]);
 if(!r.rowCount)return res.status(404).json({error:'Backup não encontrado.'});
 const b=r.rows[0],payload={product:'SL Escalas 5x2',format_version:1,backup_id:b.id,label:b.label,created_at:b.created_at,record_counts:b.record_counts,data:b.data};
 res.setHeader('Content-Type','application/json; charset=utf-8');
 res.setHeader('Content-Disposition','attachment; filename="sl-escalas-backup-'+b.id+'.json"');
 res.send(JSON.stringify(payload,null,2));
});
app.post('/api/backups/:id/restore',auth,admin,async(req,res)=>{
 if(req.body.confirm!==true)return res.status(400).json({error:'Confirme a restauração.'});
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  const found=await client.query('SELECT data,record_counts FROM system_backups WHERE id=$1 FOR SHARE',[req.params.id]);
  if(!found.rowCount)throw new Error('Backup não encontrado.');
  const data=found.rows[0].data;
  for(const table of BACKUP_TABLES)if(!Array.isArray(data[table]))throw new Error('Backup inválido ou incompleto: '+table+'.');
  await client.query('TRUNCATE '+BACKUP_TABLES.join(',')+' RESTART IDENTITY CASCADE');
  for(const table of BACKUP_TABLES){
   const rows=data[table];
   if(rows.length)await client.query('INSERT INTO '+table+' SELECT * FROM json_populate_recordset(NULL::'+table+',$1::json)',[JSON.stringify(rows)]);
  }
  for(const table of BACKUP_TABLES){
   const seq=await client.query('SELECT pg_get_serial_sequence($1,\'id\') AS seq',[table]);
   if(seq.rows[0].seq){const max=await client.query('SELECT COALESCE(MAX(id),0)::bigint AS max,COUNT(*)::int AS n FROM '+table);await client.query('SELECT setval($1,$2,$3)',[seq.rows[0].seq,Math.max(1,Number(max.rows[0].max)),Number(max.rows[0].n)>0]);}
  }
  await client.query('COMMIT');
  res.json({ok:true,record_counts:found.rows[0].record_counts,message:'Restauração concluída. Os dados atuais foram substituídos pelos dados do backup.'});
 }catch(e){await client.query('ROLLBACK');res.status(400).json({error:'Restauração cancelada: '+e.message});}
 finally{client.release();}
});

app.get('/api/audit', auth, admin, async (_req, res) => {
  const r = await pool.query('SELECT a.*,u.email FROM audit_logs a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.created_at DESC LIMIT 200');
  res.json(r.rows);
});
app.use((err, _req, res, _next) => { console.error(err); res.status(500).json({ error: 'Erro interno. Consulte os logs do sistema.' }); });

init().then(() => app.listen(PORT, () => console.log(`SL Escalas 5x2 ativo na porta ${PORT}`)))
  .catch(err => { console.error('Falha ao iniciar:', err.message); process.exit(1); });
