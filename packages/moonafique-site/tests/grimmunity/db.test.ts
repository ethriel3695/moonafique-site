import { afterEach, expect, it, vi } from "vitest";
import { databaseUrl } from "../../lib/grimmunity/db";

afterEach(() => vi.unstubAllEnvs());

it.each(["prefer", "require", "verify-ca"])(
  "keeps full TLS verification for sslmode=%s",
  (mode) => {
    const base = "postgres://user:p%40ss@db.example.com:5432/grim?channel_binding=require";
    vi.stubEnv("GRIM_DATABASE_URL", `${base}&sslmode=${mode}`);
    expect(databaseUrl().href).toBe(`${base}&sslmode=verify-full`);
  },
);

it.each(["", "?sslmode=disable", "?sslmode=verify-full", "?uselibpqcompat=true&sslmode=require"])(
  "preserves explicit or default connection settings %s",
  (query) => {
    const url = `postgres://localhost/grim_test${query}`;
    vi.stubEnv("GRIM_DATABASE_URL", url);
    expect(databaseUrl().href).toBe(url);
  },
);

it.each([undefined, "postgres://user:secret@localhost:invalid/grim"])(
  "reports missing or invalid database settings without exposing credentials",
  (value) => {
    vi.stubEnv("GRIM_DATABASE_URL", value);
    expect(() => databaseUrl()).toThrow(/^storage_unavailable$/);
  },
);
