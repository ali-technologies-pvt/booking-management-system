CREATE TABLE `service_branches` (
	`tenant_id` text NOT NULL,
	`service_id` text NOT NULL,
	`branch_id` text NOT NULL,
	`offered` integer DEFAULT true NOT NULL,
	`price_minor` integer,
	PRIMARY KEY(`service_id`, `branch_id`),
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `branches` ADD `city` text;--> statement-breakpoint
ALTER TABLE `branches` ADD `region` text;--> statement-breakpoint
ALTER TABLE `branches` ADD `postal_code` text;--> statement-breakpoint
ALTER TABLE `branches` ADD `country` text;--> statement-breakpoint
ALTER TABLE `branches` ADD `currency` text;--> statement-breakpoint
ALTER TABLE `branches` ADD `email` text;--> statement-breakpoint
ALTER TABLE `branches` ADD `map_url` text;--> statement-breakpoint
ALTER TABLE `branches` ADD `opening_hours` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `branches` ADD `rooms` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `branches` ADD `active` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `branches` ADD `sort_order` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `branches` ADD `tax_name` text;--> statement-breakpoint
ALTER TABLE `branches` ADD `tax_rate_bps` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `branches` ADD `tax_number` text;--> statement-breakpoint
ALTER TABLE `branches` ADD `prices_include_tax` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `branches` ADD `compliance` text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE `branches` ADD `whatsapp_phone_number_id` text;--> statement-breakpoint
ALTER TABLE `branches` ADD `sms_from` text;--> statement-breakpoint
ALTER TABLE `branches` ADD `updated_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `campaigns` ADD `branch_id` text REFERENCES branches(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `clinical_notes` ADD `branch_id` text REFERENCES branches(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `memberships` ADD `branch_ids` text;--> statement-breakpoint
ALTER TABLE `plans` ADD `max_branches` integer;--> statement-breakpoint
ALTER TABLE `prescriptions` ADD `branch_id` text REFERENCES branches(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `record_photos` ADD `branch_id` text REFERENCES branches(id) ON DELETE set null;--> statement-breakpoint
CREATE INDEX `appointments_branch_time_idx` ON `appointments` (`tenant_id`,`branch_id`,`starts_at`);--> statement-breakpoint
-- Existing branches take the business's country and currency, and the privacy rules of that country.
UPDATE `branches` SET
  `country` = (SELECT `country` FROM `tenants` WHERE `tenants`.`id` = `branches`.`tenant_id`),
  `currency` = (SELECT `currency` FROM `tenants` WHERE `tenants`.`id` = `branches`.`tenant_id`),
  `updated_at` = `created_at`;--> statement-breakpoint
UPDATE `branches` SET `compliance` = CASE `country` WHEN 'US' THEN 'hipaa' WHEN 'GB' THEN 'uk_gdpr' WHEN 'PK' THEN 'pk_pdpa' ELSE 'none' END;--> statement-breakpoint
-- The first branch keeps the business address and phone it already showed clients.
UPDATE `branches` SET
  `address` = COALESCE(`address`, json_extract((SELECT `profile` FROM `tenants` WHERE `tenants`.`id` = `branches`.`tenant_id`), '$.address')),
  `phone` = COALESCE(`phone`, json_extract((SELECT `profile` FROM `tenants` WHERE `tenants`.`id` = `branches`.`tenant_id`), '$.phone')),
  `map_url` = COALESCE(`map_url`, json_extract((SELECT `profile` FROM `tenants` WHERE `tenants`.`id` = `branches`.`tenant_id`), '$.mapUrl'))
WHERE `is_default` = 1;--> statement-breakpoint
-- Branch limits on the built-in plans; the platform team can change them in Super Admin.
UPDATE `plans` SET `max_branches` = 1 WHERE `code` = 'starter';--> statement-breakpoint
UPDATE `plans` SET `max_branches` = 3 WHERE `code` = 'growth';
