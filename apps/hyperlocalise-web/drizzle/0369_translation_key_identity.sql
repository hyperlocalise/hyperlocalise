CREATE INDEX "idx_project_translation_keys_identity" ON "project_translation_keys" USING btree ("project_id",md5(case when (coalesce("metadata"->>'contentKind', '') in ('image_url','video_url')
        or ((trim("source_text") like 'http://%' or trim("source_text") like 'https://%')
          and split_part(split_part(lower(regexp_replace(trim("source_text"), '^https?://[^/?#]+', '', 'i')), '?', 1), '#', 1) ~ '\.(png|jpe?g|webp|mp4)$'))
        then 'media:' || "id"::text
        else 'text:' || "source_text" || case when strpos("source_text", chr(30) || 'HLOXPH_') > 0 and "inline_tags" is not null
          then chr(31) || "inline_tags"::text else '' end end));