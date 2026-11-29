#!/bin/sh
# Brings the database schema up to date, then seeds the first admin (safe to re-run).
set -e

echo "Applying migrations..."
if ! out=$(npx prisma migrate deploy 2>&1); then
  echo "$out"
  case "$out" in
    *P3005*)
      # A database made before migrations existed (by `prisma db push`) has the tables but no
      # history. Its tables are the 0_init baseline, so record that as applied, then apply the rest.
      echo "Existing database without migration history: marking baseline 0_init as applied..."
      npx prisma migrate resolve --applied 0_init
      npx prisma migrate deploy
      ;;
    *) exit 1 ;;
  esac
else
  echo "$out"
fi

echo "Seeding..."
npx prisma db seed
