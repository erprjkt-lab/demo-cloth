# Migrations

Every change to `prisma/schema.prisma` ships with a migration folder here, in the same commit.
The full rules are in `CLAUDE.md` ("Database schema changes").

Do not put anything else in this folder except migration folders, `migration_lock.toml`, and this file.
Prisma runs **every subfolder** as a migration, so an example or scratch folder here would be applied
to real databases.

## Commands

| When | Command |
| --- | --- |
| You changed the schema (development) | `npm run db:migrate -- --name <short_snake_case_description>` |
| You need to edit the SQL first (backfills) | `npm run db:migrate -- --name <name> --create-only`, edit, then `npm run db:migrate` |
| Deploy, Docker, another machine | `npx prisma migrate deploy` (never generates SQL) |
| Check what is applied | `npx prisma migrate status` |
| Seed the admin user after a reset | `npx prisma db seed` |

Never use `prisma db push`, `prisma migrate reset`, or `--force-reset` unless the user asks for it.
Never edit a migration that is committed or applied. Fix mistakes with a new migration.
If `migrate dev` reports drift or offers to reset the database, stop and ask.

## Example: a simple change

1. Edit `prisma/schema.prisma`, for example add an optional field to `Jobber`:
   ```prisma
   gstNumber String?
   ```
2. Run `npm run db:migrate -- --name add_jobber_gst_number`.
3. Prisma writes `prisma/migrations/<timestamp>_add_jobber_gst_number/migration.sql`:
   ```sql
   ALTER TABLE "Jobber" ADD COLUMN "gstNumber" TEXT;
   ```
4. Commit the schema change and the new folder together.

## Example: a required column on a table that already has rows

Either give the field a `@default(...)`, or backfill it by hand:

1. Edit the schema (e.g. `code String` on `Jobber`).
2. `npm run db:migrate -- --name add_jobber_code --create-only` (creates the SQL, does not apply it).
3. Edit the generated `migration.sql` to: add the column nullable, fill existing rows, then require it:
   ```sql
   ALTER TABLE "Jobber" ADD COLUMN "code" TEXT;
   UPDATE "Jobber" SET "code" = 'J-' || substr("id", 1, 8) WHERE "code" IS NULL;
   ALTER TABLE "Jobber" ALTER COLUMN "code" SET NOT NULL;
   ```
4. `npm run db:migrate` to apply it, then commit.

A real example of this pattern is `20261129120000_masters_lists/migration.sql`: it moves the old
part and catalogue-type enums into `MasterItem` and remaps every existing row before dropping the old
columns. Data changes like that belong in a migration, not in a separate script run before `db push`.

## Existing database with no migration history

A database made earlier with `db push` has the tables but no history (`migrate deploy` fails with P3005).
Mark the baseline as applied, then deploy the rest. `docker/migrate.sh` does this automatically:

```
npx prisma migrate resolve --applied 0_init
npx prisma migrate deploy
```
