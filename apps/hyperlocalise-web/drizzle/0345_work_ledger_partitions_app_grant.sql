-- The nightly cron connects as the app's own database role, not as the owner that 0289 expected, so
-- it was refused. The app's role reads and writes tables through the built-in pg_write_all_data role.
-- Granting to that role keeps the name of a credential that can be rotated out of this file.
-- billing_svc and roles that only read are still refused.
GRANT EXECUTE ON FUNCTION ensure_work_ledger_partitions(integer) TO pg_write_all_data;
