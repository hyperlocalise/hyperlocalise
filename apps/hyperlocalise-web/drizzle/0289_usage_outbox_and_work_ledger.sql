-- Written by drizzle-kit, then edited by hand: PARTITION BY on work_ledger, and everything after the
-- indexes. Drizzle cannot express those parts, so `db:generate` neither sees nor removes them.
CREATE TABLE "usage_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"operation_key" text NOT NULL,
	"organization_id" uuid NOT NULL,
	"payload" jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"amount_usd" numeric(20, 9),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usage_outbox_status_check" CHECK ("usage_outbox"."status" IN ('pending', 'sent', 'unknown', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "work_ledger" (
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"operation_key" text NOT NULL,
	"organization_id" uuid NOT NULL,
	"project_id" text,
	"resource_type" text,
	"resource_id" text,
	"job_id" text,
	"interaction_id" uuid,
	"actor_user_id" uuid,
	"api_key_id" uuid,
	"line_item_id" text NOT NULL,
	"quantity" numeric NOT NULL,
	"unit" text NOT NULL,
	"model_id" text,
	"credential_source" text,
	"cost_usd" numeric(20, 9) NOT NULL,
	"cost_source" text NOT NULL,
	"price_version" text NOT NULL,
	"included_quantity" numeric DEFAULT '0' NOT NULL,
	"amount_usd" numeric(20, 9) NOT NULL,
	"period_start" timestamp with time zone,
	"period_end" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "work_ledger_id_created_at_pk" PRIMARY KEY("id","created_at"),
	CONSTRAINT "work_ledger_period_check" CHECK (("work_ledger"."period_start" IS NULL AND "work_ledger"."period_end" IS NULL) OR ("work_ledger"."period_start" IS NOT NULL AND "work_ledger"."period_end" IS NOT NULL AND "work_ledger"."period_start" < "work_ledger"."period_end"))
) PARTITION BY RANGE ("created_at");
--> statement-breakpoint
CREATE UNIQUE INDEX "usage_outbox_operation_key_key" ON "usage_outbox" USING btree ("operation_key");--> statement-breakpoint
CREATE INDEX "idx_usage_outbox_status_created_at" ON "usage_outbox" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "work_ledger_operation_key_created_at_key" ON "work_ledger" USING btree ("operation_key","created_at");--> statement-breakpoint
CREATE INDEX "idx_work_ledger_org_created_at" ON "work_ledger" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_work_ledger_job_id" ON "work_ledger" USING btree ("job_id") WHERE "work_ledger"."job_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_work_ledger_interaction_id" ON "work_ledger" USING btree ("interaction_id") WHERE "work_ledger"."interaction_id" IS NOT NULL;--> statement-breakpoint

-- work_ledger is append-only. The triggers also bind the table owner, which grants do not.
CREATE FUNCTION work_ledger_block_change() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'work_ledger is append-only: % refused', TG_OP
        USING HINT = 'Record a correction as a new line with negative amounts.';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
-- PostgreSQL copies this row trigger to every partition, including ones created later.
CREATE TRIGGER work_ledger_block_change BEFORE UPDATE OR DELETE ON work_ledger
    FOR EACH ROW EXECUTE FUNCTION work_ledger_block_change();--> statement-breakpoint
-- TRUNCATE triggers are not copied, so each partition gets its own below.
CREATE TRIGGER work_ledger_block_truncate BEFORE TRUNCATE ON work_ledger
    FOR EACH STATEMENT EXECUTE FUNCTION work_ledger_block_change();--> statement-breakpoint
REVOKE UPDATE, DELETE, TRUNCATE ON work_ledger FROM CURRENT_USER;--> statement-breakpoint

-- Catches lines outside every monthly partition, so a billed line is never refused. Expected to
-- stay empty: a month cannot get its own partition while the default holds lines for it.
CREATE TABLE work_ledger_default PARTITION OF work_ledger DEFAULT;--> statement-breakpoint
CREATE TRIGGER work_ledger_block_truncate BEFORE TRUNCATE ON work_ledger_default
    FOR EACH STATEMENT EXECUTE FUNCTION work_ledger_block_change();--> statement-breakpoint
REVOKE UPDATE, DELETE, TRUNCATE ON work_ledger_default FROM CURRENT_USER;--> statement-breakpoint

-- Creates the missing monthly partitions (UTC) from this month to `months_ahead` months later, and
-- returns how many it created. Safe to run again. Runs as the owner, because only the owner of
-- work_ledger can add partitions. Adding one briefly locks the table; lock_timeout makes the call
-- fail rather than hold up writers behind a long query, and the next run tries again.
CREATE FUNCTION ensure_work_ledger_partitions(months_ahead integer) RETURNS integer AS $$
DECLARE
    -- Without a time zone, so that adding months does not depend on the session's.
    first_month timestamp := date_trunc('month', now() AT TIME ZONE 'UTC');
    month_start timestamp;
    partition_name text;
    created integer := 0;
BEGIN
    IF months_ahead IS NULL OR months_ahead NOT BETWEEN 0 AND 60 THEN
        RAISE EXCEPTION 'months_ahead must be between 0 and 60, got %', months_ahead;
    END IF;

    FOR i IN 0..months_ahead LOOP
        month_start := first_month + make_interval(months => i);
        partition_name := 'work_ledger_' || to_char(month_start, 'YYYY_MM');
        CONTINUE WHEN to_regclass('public.' || partition_name) IS NOT NULL;

        EXECUTE format(
            'CREATE TABLE public.%I PARTITION OF public.work_ledger FOR VALUES FROM (%L) TO (%L)',
            partition_name,
            month_start AT TIME ZONE 'UTC',
            (month_start + interval '1 month') AT TIME ZONE 'UTC'
        );
        EXECUTE format(
            'CREATE TRIGGER work_ledger_block_truncate BEFORE TRUNCATE ON public.%I '
            'FOR EACH STATEMENT EXECUTE FUNCTION public.work_ledger_block_change()',
            partition_name
        );
        EXECUTE format('REVOKE UPDATE, DELETE, TRUNCATE ON public.%I FROM CURRENT_USER', partition_name);
        created := created + 1;
    END LOOP;
    RETURN created;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET lock_timeout = '5s';--> statement-breakpoint
-- PostgreSQL lets every role execute a new function. This one runs as the owner and locks the
-- ledger until the caller's transaction ends, so only the owner, which the cron connects as, may.
REVOKE EXECUTE ON FUNCTION ensure_work_ledger_partitions(integer) FROM PUBLIC;--> statement-breakpoint
SELECT ensure_work_ledger_partitions(12);--> statement-breakpoint

-- The billing service's privileges. A group role without a login: the login user and its password
-- are created outside this repository and granted membership. Roles belong to the whole server, so
-- it may already exist. If the migration user cannot create roles, an admin must create it first.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'billing_svc') THEN
        CREATE ROLE billing_svc NOLOGIN;
    END IF;
END;
$$;--> statement-breakpoint
-- SELECT finds rows by operation key and adds up past usage. Only delivery state can be updated.
GRANT SELECT ON usage_outbox TO billing_svc;--> statement-breakpoint
GRANT UPDATE (status, attempts, last_error, amount_usd, updated_at) ON usage_outbox TO billing_svc;--> statement-breakpoint
GRANT SELECT, INSERT ON work_ledger TO billing_svc;
