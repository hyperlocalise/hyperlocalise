UPDATE "stored_files" AS sf
SET "content_type" = mapped.next_type
FROM (
  SELECT
    id,
    CASE lower(regexp_replace(coalesce(nullif(metadata->>'sourcePath', ''), filename), '.*\.', ''))
      WHEN 'png' THEN 'image/png'
      WHEN 'jpg' THEN 'image/jpeg'
      WHEN 'jpeg' THEN 'image/jpeg'
      WHEN 'webp' THEN 'image/webp'
      WHEN 'json' THEN 'application/json'
      WHEN 'jsonc' THEN 'application/json'
      WHEN 'arb' THEN 'application/json'
      WHEN 'xcstrings' THEN 'application/json'
      WHEN 'pdf' THEN 'application/pdf'
      WHEN 'docx' THEN 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      WHEN 'xlsx' THEN 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      WHEN 'xls' THEN 'application/vnd.ms-excel'
      WHEN 'pptx' THEN 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
      WHEN 'mp4' THEN 'video/mp4'
      WHEN 'svg' THEN 'image/svg+xml'
      WHEN 'md' THEN 'text/markdown'
      WHEN 'mdx' THEN 'text/markdown'
      WHEN 'html' THEN 'text/html'
      WHEN 'yaml' THEN 'application/yaml'
      WHEN 'yml' THEN 'application/yaml'
      WHEN 'csv' THEN 'text/csv'
      WHEN 'tsv' THEN 'text/tab-separated-values'
      WHEN 'toml' THEN 'application/toml'
      WHEN 'xml' THEN 'application/xml'
      WHEN 'txt' THEN 'text/plain; charset=utf-8'
      WHEN 'srt' THEN 'application/x-subrip'
      WHEN 'vtt' THEN 'text/vtt'
      ELSE NULL
    END AS next_type
  FROM "stored_files"
  WHERE "content_type" = 'application/octet-stream'
    AND metadata->>'uploadSurface' = 'iris'
) AS mapped
WHERE sf.id = mapped.id
  AND mapped.next_type IS NOT NULL;