-- Preserve existing documents. For databases without the one-time Markdown
-- import, keep the original source as literal text, including any markup.
UPDATE tasks SET notes = CASE WHEN notes = '' THEN '{"type":"doc","content":[{"type":"paragraph"}]}'
  ELSE json_object('type','doc','content',json_array(json_object('type','paragraph','content',
    json_array(json_object('type','text','text',notes))))) END
WHERE CASE WHEN json_valid(notes) THEN json_extract(notes,'$.type') IS NOT 'doc' ELSE 1 END;

UPDATE projects SET notes = CASE WHEN notes = '' THEN '{"type":"doc","content":[{"type":"paragraph"}]}'
  ELSE json_object('type','doc','content',json_array(json_object('type','paragraph','content',
    json_array(json_object('type','text','text',notes))))) END
WHERE CASE WHEN json_valid(notes) THEN json_extract(notes,'$.type') IS NOT 'doc' ELSE 1 END;

UPDATE notes SET description = CASE WHEN description = '' THEN '{"type":"doc","content":[{"type":"paragraph"}]}'
  ELSE json_object('type','doc','content',json_array(json_object('type','paragraph','content',
    json_array(json_object('type','text','text',description))))) END
WHERE CASE WHEN json_valid(description) THEN json_extract(description,'$.type') IS NOT 'doc' ELSE 1 END;
