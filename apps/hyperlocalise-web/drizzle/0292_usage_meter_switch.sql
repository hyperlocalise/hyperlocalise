CREATE TABLE "usage_meter_switch" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"mode" text DEFAULT 'off' NOT NULL,
	"organization_ids" uuid[],
	"last_recording_mode" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usage_meter_switch_one_row_check" CHECK ("usage_meter_switch"."id" = 1),
	CONSTRAINT "usage_meter_switch_mode_check" CHECK ("usage_meter_switch"."mode" IN ('off', 'shadow', 'live')),
	CONSTRAINT "usage_meter_switch_last_recording_mode_check" CHECK ("usage_meter_switch"."last_recording_mode" IN ('shadow', 'live'))
);
--> statement-breakpoint
ALTER TABLE "usage_events" ADD COLUMN "meter_mode" text;--> statement-breakpoint

-- Written by hand from here on: Drizzle cannot express it.
INSERT INTO usage_meter_switch (id, mode) VALUES (1, 'off');--> statement-breakpoint

-- The billing service charges every record it receives, and cannot tell a shadow record from a live
-- one. So usage recorded in one mode must be delivered before the other mode starts.
CREATE FUNCTION usage_meter_switch_guard() RETURNS trigger AS $$
DECLARE
    undelivered bigint;
BEGIN
    IF TG_OP <> 'UPDATE' THEN
        RAISE EXCEPTION 'usage_meter_switch always has one row: % refused', TG_OP
            USING HINT = 'Set mode to off instead.';
    END IF;

    NEW.updated_at := now();
    NEW.last_recording_mode := OLD.last_recording_mode;
    IF NEW.mode = 'off' THEN
        RETURN NEW;
    END IF;

    IF OLD.mode <> 'off' AND OLD.mode <> NEW.mode THEN
        RAISE EXCEPTION 'usage_meter_switch cannot go from % to % directly', OLD.mode, NEW.mode
            USING HINT = 'Set mode to off, and wait until usage_outbox is delivered.';
    END IF;
    IF OLD.last_recording_mode <> NEW.mode THEN
        SELECT count(*) INTO undelivered FROM usage_outbox WHERE status IN ('pending', 'unknown', 'failed');
        IF undelivered > 0 THEN
            RAISE EXCEPTION 'usage_outbox still has % undelivered rows from % mode', undelivered, OLD.last_recording_mode
                USING HINT = 'Wait until they are sent. Delete rows that can never be sent.';
        END IF;
    END IF;
    NEW.last_recording_mode := NEW.mode;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER usage_meter_switch_guard BEFORE UPDATE OR DELETE ON usage_meter_switch
    FOR EACH ROW EXECUTE FUNCTION usage_meter_switch_guard();--> statement-breakpoint
CREATE TRIGGER usage_meter_switch_block_truncate BEFORE TRUNCATE ON usage_meter_switch
    FOR EACH STATEMENT EXECUTE FUNCTION usage_meter_switch_guard();
