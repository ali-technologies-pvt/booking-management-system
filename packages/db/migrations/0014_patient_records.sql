CREATE TABLE `clinical_notes` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`client_id` text NOT NULL,
	`appointment_id` text,
	`author_user_id` text,
	`author_name` text NOT NULL,
	`body_encrypted` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`appointment_id`) REFERENCES `appointments`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`author_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `clinical_notes_client_idx` ON `clinical_notes` (`tenant_id`,`client_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `prescription_designs` (
	`tenant_id` text PRIMARY KEY NOT NULL,
	`letterhead_key` text,
	`letterhead_type` text,
	`letterhead_name` text,
	`letterhead_at` integer,
	`margin_top_mm` integer DEFAULT 45 NOT NULL,
	`margin_bottom_mm` integer DEFAULT 25 NOT NULL,
	`margin_side_mm` integer DEFAULT 18 NOT NULL,
	`doctor_line` text,
	`footer` text,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `prescriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`client_id` text NOT NULL,
	`appointment_id` text,
	`prescriber_user_id` text,
	`prescriber_name` text NOT NULL,
	`prescriber_title` text,
	`data_encrypted` text NOT NULL,
	`follow_up_on` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`appointment_id`) REFERENCES `appointments`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`prescriber_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `prescriptions_client_idx` ON `prescriptions` (`tenant_id`,`client_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `record_photos` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`client_id` text NOT NULL,
	`appointment_id` text,
	`storage_key` text NOT NULL,
	`caption` text,
	`author_user_id` text,
	`author_name` text NOT NULL,
	`consent_at` integer NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`appointment_id`) REFERENCES `appointments`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`author_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `record_photos_client_idx` ON `record_photos` (`tenant_id`,`client_id`,`created_at`);