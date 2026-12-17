CREATE TABLE "sync_clients" (
	"user_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"last_counter" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "sync_clients_user_id_client_id_pk" PRIMARY KEY("user_id","client_id")
);
--> statement-breakpoint
CREATE TABLE "sync_mutation_results" (
	"user_id" uuid NOT NULL,
	"client_id" text NOT NULL,
	"counter" bigint NOT NULL,
	"mutation_id" text NOT NULL,
	"result" text NOT NULL,
	CONSTRAINT "sync_mutation_results_user_id_client_id_counter_pk" PRIMARY KEY("user_id","client_id","counter"),
	CONSTRAINT "sync_mutation_results_user_id_client_id_mutation_id_unique" UNIQUE("user_id","client_id","mutation_id")
);
