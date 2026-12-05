const express = require('express');

module.exports = function createTimekeepingRouter({ pool, auth, admin, audit }) {
  const router = express.Router();
  const validTypes = ['entrada','inicio_intervalo','fim_intervalo','saida'];

  router.get('/summary', auth, admin, async (req, res) => {
    const from = String(req.query.from || new Date().toISOString().slice(0,10));
    const to = String(req.query.to || from);
    if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(from) || !/^\\d{4}-\\d{2}-\\d{2}$/.test(to) || to < from) {
      return res.status(400).json({ error: 'Informe um período válido.' });
    }
    const result = await pool.query(
      `SELECT e.id AS employee_id,e.full_name,d.name AS department_name,
        COUNT(p.id)::int AS punches,
        MAX(p.punched_at) AS last_punch,
        COUNT(*) FILTER (WHERE p.punch_type='entrada')::int AS entries,
        COUNT(*) FILTER (WHERE p.punch_type='saida')::int AS exits
       FROM employees e LEFT JOIN departments d ON d.id=e.department_id
       LEFT JOIN time_punches p ON p.employee_id=e.id AND p.punched_at >= $1::date AND p.punched_at < ($2::date + INTERVAL '1 day')
       WHERE e.active=true GROUP BY e.id,d.name ORDER BY e.full_name`, [from,to]);
    res.json({ from, to, employees: result.rows });
  });

  router.get('/punches', auth, admin, async (req, res) => {
    const from = String(req.query.from || new Date().toISOString().slice(0,10));
    const to = String(req.query.to || from);
    const employeeId = req.query.employee_id ? Number(req.query.employee_id) : null;
    if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(from) || !/^\\d{4}-\\d{2}-\\d{2}$/.test(to) || to < from || (employeeId !== null && (!Number.isInteger(employeeId) || employeeId <= 0))) {
      return res.status(400).json({ error: 'Filtros inválidos.' });
    }
    const result = await pool.query(
      `SELECT p.id,p.employee_id,e.full_name,p.punch_type,p.punched_at,p.source,p.created_at,
        u.email AS recorded_by_email
       FROM time_punches p JOIN employees e ON e.id=p.employee_id
       LEFT JOIN users u ON u.id=p.recorded_by
       WHERE p.punched_at >= $1::date AND p.punched_at < ($2::date + INTERVAL '1 day')
         AND ($3::bigint IS NULL OR p.employee_id=$3)
       ORDER BY p.punched_at DESC,p.id DESC LIMIT 2000`, [from,to,employeeId]);
    res.json(result.rows);
  });

  router.post('/punches', auth, admin, async (req, res) => {
    const employeeId = Number(req.body.employee_id);
    const type = String(req.body.punch_type || '');
    const timestamp = req.body.punched_at ? new Date(req.body.punched_at) : new Date();
    if (!Number.isInteger(employeeId) || employeeId <= 0 || !validTypes.includes(type) || Number.isNaN(timestamp.getTime())) {
      return res.status(400).json({ error: 'Informe colaborador, tipo de marcação e data válidos.' });
    }
    const employee = await pool.query('SELECT id FROM employees WHERE id=$1 AND active=true',[employeeId]);
    if (!employee.rowCount) return res.status(404).json({ error: 'Colaborador ativo não encontrado.' });
    const result = await pool.query(
      `INSERT INTO time_punches(employee_id,punch_type,punched_at,recorded_by,source,ip_address,user_agent)
       VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [employeeId,type,timestamp.toISOString(),req.user.id,req.body.source === 'mobile' ? 'mobile' : 'admin',
       req.ip || null,String(req.get('user-agent') || '').slice(0,500)]);
    await audit(req.user.id,'register_time_punch','time_punch',result.rows[0].id,{employee_id:employeeId,punch_type:type,punched_at:result.rows[0].punched_at});
    res.status(201).json(result.rows[0]);
  });

  router.post('/punches/:id/corrections', auth, admin, async (req, res) => {
    const punchId = Number(req.params.id);
    const reason = String(req.body.reason || '').trim();
    const correctedType = req.body.corrected_type || null;
    const correctedAt = req.body.corrected_at ? new Date(req.body.corrected_at) : null;
    if (!Number.isInteger(punchId) || punchId <= 0 || reason.length < 5 ||
        (correctedType !== null && !validTypes.includes(correctedType)) ||
        (req.body.corrected_at && (!correctedAt || Number.isNaN(correctedAt.getTime())))) {
      return res.status(400).json({ error: 'Informe uma justificativa (mínimo 5 caracteres) e correção válida.' });
    }
    const original = await pool.query('SELECT id FROM time_punches WHERE id=$1',[punchId]);
    if (!original.rowCount) return res.status(404).json({ error: 'Marcação original não encontrada.' });
    const result = await pool.query(
      `INSERT INTO time_punch_corrections(punch_id,requested_by,corrected_type,corrected_at,reason)
       VALUES($1,$2,$3,$4,$5) RETURNING *`,
      [punchId,req.user.id,correctedType,correctedAt ? correctedAt.toISOString() : null,reason]);
    await audit(req.user.id,'request_time_correction','time_punch_correction',result.rows[0].id,{punch_id:punchId,reason});
    res.status(201).json(result.rows[0]);
  });

  router.get('/corrections', auth, admin, async (_req, res) => {
    const result = await pool.query(
      `SELECT c.*,p.employee_id,e.full_name,p.punch_type AS original_type,p.punched_at AS original_at,
        u.email AS requested_by_email,reviewer.email AS reviewed_by_email
       FROM time_punch_corrections c JOIN time_punches p ON p.id=c.punch_id
       JOIN employees e ON e.id=p.employee_id LEFT JOIN users u ON u.id=c.requested_by
       LEFT JOIN users reviewer ON reviewer.id=c.reviewed_by
       ORDER BY CASE WHEN c.status='pendente' THEN 0 ELSE 1 END,c.created_at DESC LIMIT 1000`);
    res.json(result.rows);
  });

  router.patch('/corrections/:id/review', auth, admin, async (req, res) => {
    const id = Number(req.params.id);
    const status = String(req.body.status || '');
    if (!Number.isInteger(id) || id <= 0 || !['aprovada','recusada'].includes(status)) {
      return res.status(400).json({ error: 'Revisão inválida.' });
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const correction = await client.query('SELECT * FROM time_punch_corrections WHERE id=$1 FOR UPDATE',[id]);
      if (!correction.rowCount) throw new Error('Solicitação não encontrada.');
      if (correction.rows[0].status !== 'pendente') throw new Error('Esta solicitação já foi analisada.');
      const result = await client.query(
        `UPDATE time_punch_corrections SET status=$1,reviewed_by=$2,reviewed_at=NOW()
         WHERE id=$3 RETURNING *`,[status,req.user.id,id]);
      await audit(req.user.id,'review_time_correction','time_punch_correction',id,{status});
      await client.query('COMMIT');
      res.json(result.rows[0]);
    } catch (error) {
      await client.query('ROLLBACK');
      res.status(400).json({ error: error.message || 'Não foi possível revisar a solicitação.' });
    } finally { client.release(); }
  });

  router.get('/leave-requests', auth, admin, async (_req, res) => {
    const result = await pool.query(
      `SELECT l.*,e.full_name,d.name AS department_name,u.email AS requested_by_email
       FROM leave_requests l JOIN employees e ON e.id=l.employee_id
       LEFT JOIN departments d ON d.id=e.department_id LEFT JOIN users u ON u.id=l.requested_by
       ORDER BY CASE WHEN l.status='pendente' THEN 0 ELSE 1 END,l.start_date DESC LIMIT 1000`);
    res.json(result.rows);
  });

  router.post('/leave-requests', auth, admin, async (req, res) => {
    const employeeId = Number(req.body.employee_id);
    const type = String(req.body.leave_type || '');
    const start = String(req.body.start_date || '');
    const end = String(req.body.end_date || '');
    if (!Number.isInteger(employeeId) || employeeId <= 0 ||
        !['ferias','atestado','licenca','falta_justificada','outro'].includes(type) ||
        !/^\\d{4}-\\d{2}-\\d{2}$/.test(start) || !/^\\d{4}-\\d{2}-\\d{2}$/.test(end) || end < start) {
      return res.status(400).json({ error: 'Confira colaborador, tipo e período do afastamento.' });
    }
    const result = await pool.query(
      `INSERT INTO leave_requests(employee_id,leave_type,start_date,end_date,reason,document_name,requested_by)
       VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [employeeId,type,start,end,String(req.body.reason || '').slice(0,2000) || null,
       String(req.body.document_name || '').slice(0,255) || null,req.user.id]);
    await audit(req.user.id,'create_leave_request','leave_request',result.rows[0].id,result.rows[0]);
    res.status(201).json(result.rows[0]);
  });

  router.patch('/leave-requests/:id/review', auth, admin, async (req, res) => {
    const id = Number(req.params.id), status = String(req.body.status || '');
    if (!Number.isInteger(id) || id <= 0 || !['aprovada','recusada','cancelada'].includes(status)) {
      return res.status(400).json({ error: 'Revisão inválida.' });
    }
    const result = await pool.query(
      `UPDATE leave_requests SET status=$1,reviewed_by=$2,reviewed_at=NOW()
       WHERE id=$3 AND status='pendente' RETURNING *`,[status,req.user.id,id]);
    if (!result.rowCount) return res.status(409).json({ error: 'Solicitação não encontrada ou já analisada.' });
    await audit(req.user.id,'review_leave_request','leave_request',id,{status});
    res.json(result.rows[0]);
  });

  return router;
};
