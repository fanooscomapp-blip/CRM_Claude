-- AI assistant: the latest assessment of a WhatsApp conversation (the company's own Claude key lives in tenant_settings 'ai').
ALTER TABLE conversations
  ADD COLUMN ai_rating text CHECK (ai_rating IN ('hot', 'warm', 'cold')),
  ADD COLUMN ai_summary text,
  ADD COLUMN ai_next_step text,
  ADD COLUMN ai_evaluated_at timestamptz;
