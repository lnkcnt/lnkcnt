ALTER TABLE "links" ALTER COLUMN "redirect_url" SET DATA TYPE varchar(2048);--> statement-breakpoint
ALTER TABLE "urlReport" ALTER COLUMN "id" DROP NOT NULL;