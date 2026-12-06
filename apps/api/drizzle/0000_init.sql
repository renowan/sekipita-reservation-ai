CREATE TABLE "reservations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"table_id" varchar(32) NOT NULL,
	"group_id" uuid,
	"reservation_date" date NOT NULL,
	"start_time" varchar(5) NOT NULL,
	"end_time" varchar(5) NOT NULL,
	"guest_name" varchar(100) NOT NULL,
	"party_size" integer NOT NULL,
	"status" varchar(20) DEFAULT 'confirmed' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_by" varchar(16) DEFAULT 'manual' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reservations_time_format" CHECK ("reservations"."start_time" ~ '^[0-2][0-9]:[0-5][0-9]$' and "reservations"."end_time" ~ '^[0-2][0-9]:[0-5][0-9]$'),
	CONSTRAINT "reservations_time_order" CHECK ("reservations"."start_time" < "reservations"."end_time"),
	CONSTRAINT "reservations_party_size_positive" CHECK ("reservations"."party_size" > 0),
	CONSTRAINT "reservations_status_valid" CHECK ("reservations"."status" in ('confirmed', 'tentative', 'seated', 'cancelled')),
	CONSTRAINT "reservations_created_by_valid" CHECK ("reservations"."created_by" in ('manual', 'ai'))
);
--> statement-breakpoint
CREATE TABLE "restaurant_tables" (
	"id" varchar(32) PRIMARY KEY NOT NULL,
	"name" varchar(64) NOT NULL,
	"capacity" integer NOT NULL,
	"area" varchar(32) NOT NULL,
	"combinable_with" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sort_order" integer NOT NULL,
	CONSTRAINT "restaurant_tables_capacity_positive" CHECK ("restaurant_tables"."capacity" > 0),
	CONSTRAINT "restaurant_tables_area_valid" CHECK ("restaurant_tables"."area" in ('window', 'center', 'private', 'counter'))
);
--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_table_id_restaurant_tables_id_fk" FOREIGN KEY ("table_id") REFERENCES "public"."restaurant_tables"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reservations_date_table_idx" ON "reservations" USING btree ("reservation_date","table_id");