DROP INDEX `appointments_booking_no_key`;--> statement-breakpoint
DROP INDEX `appointments_qpay_payment_id_key`;--> statement-breakpoint
CREATE INDEX `appointments_booking_no_idx` ON `appointments` (`booking_no`);--> statement-breakpoint
CREATE INDEX `appointments_qpay_payment_id_idx` ON `appointments` (`qpay_payment_id`) WHERE qpay_payment_id is not null;