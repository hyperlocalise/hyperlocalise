-- How large the files are that people open in the editor (HL-1138). A Harmonia scope is one file on
-- one branch in one locale, and holds every key of the file. Reads only, and returns IDs and
-- numbers, never text. Run it on a replica if there is one:
--   psql "$READ_REPLICA_URL" -X -f production-sizes.sql
begin transaction read only;
set local statement_timeout = '5min';

-- 1. How file sizes are spread. Scans project_translation_keys once.
with files as (
  select repository_source_file_id, branch_name, count(*) as keys
  from project_translation_keys
  where repository_source_file_id is not null
  group by 1, 2
)
select count(*) as files,
  percentile_disc(0.5) within group (order by keys) as p50,
  percentile_disc(0.95) within group (order by keys) as p95,
  percentile_disc(0.99) within group (order by keys) as p99,
  max(keys) as largest,
  count(*) filter (where keys > 10000) as over_10k,
  count(*) filter (where keys > 25000) as over_25k,
  count(*) filter (where keys > 50000) as over_50k,
  count(*) filter (where keys > 100000) as over_100k
from files;

-- 2. The 20 largest files, with the average bytes that a key brings to a snapshot.
with largest as (
  select repository_source_file_id as file_id, branch_name, count(*) as keys
  from project_translation_keys
  where repository_source_file_id is not null
  group by 1, 2
  order by keys desc
  limit 20
)
select l.file_id, l.branch_name, l.keys,
  round(avg(octet_length(k.key))) as name_bytes,
  round(avg(octet_length(k.source_text))) as source_bytes,
  round(avg(coalesce(octet_length(k.context), 0))) as context_bytes,
  max(octet_length(k.source_text)) as longest_source_bytes
from largest l
join project_translation_keys k
  on k.repository_source_file_id = l.file_id and k.branch_name = l.branch_name
group by 1, 2, 3
order by l.keys desc;

-- 3. The five largest files by locale.
with largest as (
  select repository_source_file_id as file_id, branch_name, count(*) as keys
  from project_translation_keys
  where repository_source_file_id is not null
  group by 1, 2
  order by keys desc
  limit 5
)
select l.file_id, l.branch_name, l.keys, t.target_locale,
  count(*) as translations,
  round(avg(octet_length(t.text))) as text_bytes
from largest l
join project_translation_keys k
  on k.repository_source_file_id = l.file_id and k.branch_name = l.branch_name
join project_translations t on t.translation_key_id = k.id
group by 1, 2, 3, 4
order by l.keys desc, translations desc;

rollback;
