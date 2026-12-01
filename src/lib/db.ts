import { PrismaClient } from "@prisma/client";

// The database allows 45 connections for this user, shared by every Vercel instance and every local dev
// server pointed at it. Prisma's default pool (2 × CPUs + 1 per instance, kept open while idle) used them
// all up, and pages failed with "too many connections". So one connection per instance, unless
// DATABASE_URL sets connection_limit itself.
function url() {
  const raw = process.env.DATABASE_URL;
  if (!raw) return undefined; // build time: Prisma reports the missing variable on first query
  const u = new URL(raw);
  if (!u.searchParams.has("connection_limit")) u.searchParams.set("connection_limit", "1");
  return u.toString();
}

// Reuse one client across dev hot reloads.
const g = globalThis as unknown as { prisma?: PrismaClient };
export const db = g.prisma ?? new PrismaClient({ datasourceUrl: url() });
if (process.env.NODE_ENV !== "production") g.prisma = db;
