CREATE TABLE `product_content` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`kind` text NOT NULL,
	`locale` text DEFAULT 'en' NOT NULL,
	`title` text,
	`body_html` text,
	`icon_svg` text,
	`media_id` text,
	`link_url` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`source_url` text NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`media_id`) REFERENCES `product_media`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "product_content_kind_check" CHECK("product_content"."kind" in ('description', 'details', 'how_to_use', 'ingredients', 'explainer', 'feature', 'style'))
);
--> statement-breakpoint
CREATE INDEX `product_content_product_kind_idx` ON `product_content` (`product_id`,`kind`,`sort_order`);--> statement-breakpoint
CREATE TABLE `product_media` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`role` text NOT NULL,
	`kind` text DEFAULT 'image' NOT NULL,
	`url` text NOT NULL,
	`poster_url` text,
	`alt` text,
	`width` integer,
	`height` integer,
	`viewport` text DEFAULT 'all' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`source_url` text NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "product_media_role_check" CHECK("product_media"."role" in ('gallery', 'hover', 'before', 'after', 'style')),
	CONSTRAINT "product_media_kind_check" CHECK("product_media"."kind" in ('image', 'video')),
	CONSTRAINT "product_media_viewport_check" CHECK("product_media"."viewport" in ('all', 'mobile', 'desktop')),
	CONSTRAINT "product_media_poster_check" CHECK("product_media"."kind" = 'video' or "product_media"."poster_url" is null)
);
--> statement-breakpoint
CREATE INDEX `product_media_product_role_idx` ON `product_media` (`product_id`,`role`,`sort_order`);