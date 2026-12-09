CREATE TABLE `notification_setups` (
	`tenant_id` text PRIMARY KEY NOT NULL,
	`status` text DEFAULT 'requested' NOT NULL,
	`details` text NOT NULL,
	`requested_by` text,
	`admin_note` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`requested_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
