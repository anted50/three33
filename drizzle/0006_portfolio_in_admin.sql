ALTER TABLE `products` ADD `hover_image_url` text;--> statement-breakpoint
UPDATE `products`
SET `hover_image_url` = (
	SELECT `pm`.`url`
	FROM `product_media` AS `pm`
	WHERE `pm`.`product_id` = `products`.`id`
		AND `pm`.`role` = 'hover'
	ORDER BY `pm`.`sort_order` ASC, `pm`.`id` ASC
	LIMIT 1
)
WHERE EXISTS (
	SELECT 1
	FROM `product_media` AS `pm`
	WHERE `pm`.`product_id` = `products`.`id`
		AND `pm`.`role` = 'hover'
);--> statement-breakpoint
CREATE TABLE `product_comparisons` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`before_url` text NOT NULL,
	`after_url` text NOT NULL,
	`alt` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
CREATE INDEX `product_comparisons_product_sort_idx` ON `product_comparisons` (`product_id`,`sort_order`);--> statement-breakpoint
INSERT INTO `product_comparisons` ("id", "product_id", "before_url", "after_url", "alt", "sort_order")
SELECT
	lower(
		hex(randomblob(4)) || '-' ||
		hex(randomblob(2)) || '-4' ||
		substr(hex(randomblob(2)), 2) || '-' ||
		substr('89ab', abs(random()) % 4 + 1, 1) ||
		substr(hex(randomblob(2)), 2) || '-' ||
		hex(randomblob(6))
	),
	`b`.`product_id`,
	`b`.`url`,
	`a`.`url`,
	`b`.`alt`,
	`b`.`sort_order`
FROM `product_media` AS `b`
INNER JOIN `product_media` AS `a`
	ON `a`.`product_id` = `b`.`product_id`
	AND `a`.`sort_order` = `b`.`sort_order`
	AND `a`.`role` = 'after'
	AND `a`.`viewport` <> 'mobile'
WHERE `b`.`role` = 'before'
	AND `b`.`viewport` <> 'mobile'
ORDER BY `b`.`product_id` ASC, `b`.`sort_order` ASC;--> statement-breakpoint
CREATE TABLE `__new_product_content` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`kind` text NOT NULL,
	`locale` text DEFAULT 'en' NOT NULL,
	`title` text,
	`body_html` text,
	`icon_svg` text,
	`image_url` text,
	`link_url` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "product_content_kind_check" CHECK("__new_product_content"."kind" in ('description', 'details', 'how_to_use', 'ingredients', 'explainer', 'feature', 'style')),
	CONSTRAINT "product_content_locale_check" CHECK("__new_product_content"."locale" in ('en', 'mn'))
);--> statement-breakpoint
INSERT INTO `__new_product_content`("id", "product_id", "kind", "locale", "title", "body_html", "icon_svg", "image_url", "link_url", "sort_order")
SELECT `pc`.`id`, `pc`.`product_id`, `pc`.`kind`, `pc`.`locale`, `pc`.`title`, `pc`.`body_html`, `pc`.`icon_svg`, `pm`.`url`, `pc`.`link_url`, `pc`.`sort_order`
FROM `product_content` AS `pc`
LEFT JOIN `product_media` AS `pm` ON `pm`.`id` = `pc`.`media_id`;--> statement-breakpoint
DROP TABLE `product_content`;--> statement-breakpoint
ALTER TABLE `__new_product_content` RENAME TO `product_content`;--> statement-breakpoint
CREATE INDEX `product_content_product_kind_idx` ON `product_content` (`product_id`,`kind`,`sort_order`);--> statement-breakpoint
CREATE TABLE `__new_product_images` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`kind` text DEFAULT 'image' NOT NULL,
	`url` text NOT NULL,
	`poster_url` text,
	`alt` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "product_images_kind_check" CHECK("__new_product_images"."kind" in ('image', 'video')),
	CONSTRAINT "product_images_poster_check" CHECK("__new_product_images"."kind" = 'video' or "__new_product_images"."poster_url" is null)
);--> statement-breakpoint
INSERT INTO `__new_product_images`("id", "product_id", "kind", "url", "poster_url", "alt", "sort_order")
SELECT `id`, `product_id`, 'image', `url`, NULL, `alt`, `sort_order`
FROM `product_images`;--> statement-breakpoint
WITH
`existing_stats` AS (
	SELECT `product_id`, COUNT(*) AS `cnt`, MAX(`sort_order`) AS `max_sort`
	FROM `product_images`
	GROUP BY `product_id`
),
`existing_files` AS (
	SELECT
		`product_id`,
		lower(
			substr(
				substr(`url`, 1, instr(`url` || '?', '?') - 1),
				length(rtrim(
					substr(`url`, 1, instr(`url` || '?', '?') - 1),
					replace(substr(`url`, 1, instr(`url` || '?', '?') - 1), '/', '')
				)) + 1
			)
		) AS `file_name`
	FROM `product_images`
),
`gallery_ranked` AS (
	SELECT
		`pm`.`product_id`,
		`pm`.`kind`,
		`pm`.`url`,
		`pm`.`poster_url`,
		`pm`.`alt`,
		`pm`.`sort_order`,
		`pm`.`id`,
		ROW_NUMBER() OVER (PARTITION BY `pm`.`product_id` ORDER BY `pm`.`sort_order` ASC, `pm`.`id` ASC) AS `pos`,
		lower(
			substr(
				substr(`pm`.`url`, 1, instr(`pm`.`url` || '?', '?') - 1),
				length(rtrim(
					substr(`pm`.`url`, 1, instr(`pm`.`url` || '?', '?') - 1),
					replace(substr(`pm`.`url`, 1, instr(`pm`.`url` || '?', '?') - 1), '/', '')
				)) + 1
			)
		) AS `file_name`
	FROM `product_media` AS `pm`
	WHERE `pm`.`role` = 'gallery'
		AND `pm`.`viewport` <> 'mobile'
),
`gallery_kept` AS (
	SELECT
		`gr`.`product_id`,
		`gr`.`kind`,
		`gr`.`url`,
		`gr`.`poster_url`,
		`gr`.`alt`,
		COALESCE(`es`.`max_sort`, -1) + ROW_NUMBER() OVER (PARTITION BY `gr`.`product_id` ORDER BY `gr`.`sort_order` ASC, `gr`.`id` ASC) AS `sort_order`
	FROM `gallery_ranked` AS `gr`
	LEFT JOIN `existing_stats` AS `es` ON `es`.`product_id` = `gr`.`product_id`
	WHERE (COALESCE(`es`.`cnt`, 0) = 0 OR `gr`.`pos` > 1)
		AND NOT EXISTS (
			SELECT 1
			FROM `existing_files` AS `ef`
			WHERE `ef`.`product_id` = `gr`.`product_id`
				AND `ef`.`file_name` = `gr`.`file_name`
		)
)
INSERT INTO `__new_product_images`("id", "product_id", "kind", "url", "poster_url", "alt", "sort_order")
SELECT
	lower(
		hex(randomblob(4)) || '-' ||
		hex(randomblob(2)) || '-4' ||
		substr(hex(randomblob(2)), 2) || '-' ||
		substr('89ab', abs(random()) % 4 + 1, 1) ||
		substr(hex(randomblob(2)), 2) || '-' ||
		hex(randomblob(6))
	),
	`product_id`,
	`kind`,
	`url`,
	`poster_url`,
	`alt`,
	`sort_order`
FROM `gallery_kept`;--> statement-breakpoint
DROP TABLE `product_images`;--> statement-breakpoint
ALTER TABLE `__new_product_images` RENAME TO `product_images`;--> statement-breakpoint
CREATE INDEX `product_images_product_id_idx` ON `product_images` (`product_id`);--> statement-breakpoint
DROP TABLE `product_media`;
