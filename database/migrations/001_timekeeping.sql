-- SL Escalas 5x2 — base do controle de jornada (DEV)
-- Registros originais são imutáveis; correções são lançadas separadamente.
CREATE TABLE IF NOT EXISTS time_punches (
  id BIGSERIAL PRIMARY KEY,
  employee_id BIGINT NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
  punch_type TEXT NOT NULL CHECK (punch_type IN ('entrada','inicio_intervalo','fim_intervalo','saida')),
  punched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  recorded_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  source TEXT NOT NULL DEFAULT 'web' CHECK (source IN ('web','mobile','admin')),
  ip_address INET,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_time_punches_employee_time ON time_punches(employee_id,punched_at);
CREATE TABLE IF NOT EXISTS time_punch_corrections (
  id BIGSERIAL PRIMARY KEY,
  punch_id BIGINT NOT NULL REFERENCES time_punches(id) ON DELETE RESTRICT,
  requested_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  corrected_type TEXT CHECK (corrected_type IS NULL OR corrected_type IN ('entrada','inicio_intervalo','fim_intervalo','saida')),
  corrected_at TIMESTAMPTZ,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','aprovada','recusada')),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (status <> 'aprovada' OR reviewed_by IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_time_corrections_status ON time_punch_corrections(status,created_at);
CREATE TABLE IF NOT EXISTS leave_requests (
  id BIGSERIAL PRIMARY KEY,
  employee_id BIGINT NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
  leave_type TEXT NOT NULL CHECK (leave_type IN ('ferias','atestado','licenca','falta_justificada','outro')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  reason TEXT,
  document_name TEXT,
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','aprovada','recusada','cancelada')),
  requested_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_date >= start_date)
);
CREATE INDEX IF NOT EXISTS idx_leave_requests_employee_dates ON leave_requests(employee_id,start_date,end_date);
CREATE TABLE IF NOT EXISTS timekeeping_settings (
  id BIGSERIAL PRIMARY KEY,
  setting_key TEXT NOT NULL UNIQUE,
  setting_value JSONB NOT NULL,
  updated_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
