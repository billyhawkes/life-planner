-- One consistent read. Exclude engine state, expired upload intents and generated search vectors.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL TIME ZONE 'UTC';
SELECT json_build_object(
  'activeUploads', (SELECT count(*) FROM asset_upload_intents WHERE expires_at > now()),
  'notes', (SELECT json_agg(n ORDER BY id) FROM notes n),
  'projects', (SELECT json_agg(p ORDER BY id) FROM projects p),
  'tasks', (SELECT json_agg(t ORDER BY id) FROM tasks t),
  'time_blocks', (SELECT json_agg(b ORDER BY id) FROM time_blocks b),
  'habits', (SELECT json_agg(h ORDER BY id) FROM habits h),
  'habit_completions', (SELECT json_agg(c ORDER BY habit_id, date) FROM habit_completions c),
  'workouts', (SELECT json_agg(to_jsonb(w) - 'created_at' ORDER BY id) FROM workouts w),
  'assets', (SELECT json_agg(a ORDER BY id) FROM assets a),
  'asset_processings', (SELECT json_agg(p ORDER BY id) FROM asset_processings p),
  'asset_chunks', (SELECT json_agg(to_jsonb(c) - 'search_en' - 'search_fr' ORDER BY id) FROM asset_chunks c),
  'budget_accounts', (SELECT json_agg(a ORDER BY id) FROM budget_accounts a),
  'budget_transactions', (SELECT json_agg(t ORDER BY id) FROM budget_transactions t)
);
COMMIT;
