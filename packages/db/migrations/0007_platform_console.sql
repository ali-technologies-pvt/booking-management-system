CREATE TABLE `plans` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`price_usd_minor` integer DEFAULT 0 NOT NULL,
	`price_gbp_minor` integer DEFAULT 0 NOT NULL,
	`price_pkr_minor` integer DEFAULT 0 NOT NULL,
	`max_staff` integer,
	`max_bookings_per_month` integer,
	`features` text NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `plans_code_unique` ON `plans` (`code`);--> statement-breakpoint
CREATE TABLE `platform_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `subscription_payments` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`currency` text NOT NULL,
	`method` text NOT NULL,
	`reference` text,
	`months` integer DEFAULT 1 NOT NULL,
	`paid_at` integer NOT NULL,
	`note` text,
	`recorded_by` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `subscription_payments_tenant_idx` ON `subscription_payments` (`tenant_id`,`paid_at`);--> statement-breakpoint
CREATE TABLE `subscriptions` (
	`tenant_id` text PRIMARY KEY NOT NULL,
	`plan_id` text NOT NULL,
	`status` text NOT NULL,
	`trial_ends_at` integer,
	`paid_until` integer,
	`note` text,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`plan_id`) REFERENCES `plans`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `support_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`ticket_id` text NOT NULL,
	`author` text NOT NULL,
	`author_name` text NOT NULL,
	`body` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`ticket_id`) REFERENCES `support_tickets`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `support_messages_ticket_idx` ON `support_messages` (`ticket_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `support_tickets` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`subject` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`priority` text DEFAULT 'normal' NOT NULL,
	`created_by_name` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `support_tickets_tenant_idx` ON `support_tickets` (`tenant_id`,`updated_at`);--> statement-breakpoint
CREATE INDEX `support_tickets_status_idx` ON `support_tickets` (`status`,`updated_at`);--> statement-breakpoint
INSERT INTO `plans` (`id`, `code`, `name`, `description`, `price_usd_minor`, `price_gbp_minor`, `price_pkr_minor`, `max_staff`, `max_bookings_per_month`, `features`, `sort_order`) VALUES
	('0000000000000000000000STRT', 'starter', 'Starter', 'For a solo practitioner or a small studio.', 2900, 2400, 499900, 3, 300, '{"onlinePayments":false,"whatsapp":false,"sms":true,"promoCodes":false,"reports":true,"teamNotifications":false}', 1),
	('0000000000000000000000GRWT', 'growth', 'Growth', 'For a busy clinic with a front desk.', 7900, 6500, 1299900, 10, 1500, '{"onlinePayments":true,"whatsapp":true,"sms":true,"promoCodes":true,"reports":true,"teamNotifications":true}', 2),
	('0000000000000000000000PR00', 'pro', 'Pro', 'Unlimited team and bookings, every feature.', 14900, 11900, 2499900, NULL, NULL, '{"onlinePayments":true,"whatsapp":true,"sms":true,"promoCodes":true,"reports":true,"teamNotifications":true}', 3);
--> statement-breakpoint
INSERT INTO `subscriptions` (`tenant_id`, `plan_id`, `status`, `note`)
	SELECT `id`, '0000000000000000000000PR00', 'active', 'Joined before plans existed' FROM `tenants`;
--> statement-breakpoint
INSERT INTO `platform_settings` (`key`, `value`) VALUES
	('console', '{"signupOpen":true,"defaultPlanId":"0000000000000000000000GRWT","trialDays":14,"supportEmail":null,"announcement":null}');
