/*
 * Límites de registro y de login: Server Actions reales contra la BD.
 * `npm run test:db`
 */
import { createHash } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { login, signup } from "@/app/actions/auth";
import { signupKey } from "@/lib/signupRateLimit";
import { expectError, expectOk, prisma } from "./helpers";

const request = vi.hoisted(() => ({ ip: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": `${request.ip}, 10.0.0.1` }),
}));
// Sin cookies fuera de una petición real
vi.mock("@/lib/authUser", () => ({ createSession: async () => {}, deleteSession: async () => {} }));

const tag = `vitest-${Date.now()}`;
const email = (n: number) => `${tag}-${n}@example.test`;
const IPS = [`${tag}-ip1`, `${tag}-ip2`];
const loginKey = createHash("sha256").update(email(0)).digest("hex");

const reset = () =>
  prisma.loginAttempt.deleteMany({ where: { key: { in: [...IPS.map(signupKey), loginKey] } } });

beforeEach(async () => {
  await reset();
  request.ip = IPS[0];
});
afterAll(async () => {
  await reset();
  await prisma.user.deleteMany({ where: { email: { startsWith: tag } } });
});

describe("límite de registro", () => {
  it("admite 5 por IP, existan o no los emails", async () => {
    expectOk(await signup(email(0), "secreta"));
    for (let i = 0; i < 4; i++) {
      expectError(await signup(email(0), "secreta"), /ya está registrado/);
    }
    // Agotados: ni crea la cuenta ni dice si el email existe
    expectError(await signup(email(0), "secreta"), /Demasiados intentos de registro.*15 minutos/);
    expectError(await signup(email(1), "secreta"), /Demasiados intentos de registro/);
    expect(await prisma.user.count({ where: { email: email(1) } })).toBe(0);

    request.ip = IPS[1];
    expectOk(await signup(email(1), "secreta"));
  });

  it("los datos no válidos no cuentan", async () => {
    for (let i = 0; i < 8; i++) expectError(await signup(email(2), "123"), /al menos/);
    expectOk(await signup(email(2), "secreta"));
  });
});

describe("límite de login", () => {
  it("sigue admitiendo 5 por cuenta", async () => {
    for (let i = 0; i < 5; i++) expectError(await login(email(0), "mala"), /incorrectos/);
    expectError(await login(email(0), "secreta"), /Demasiados intentos\. .*15 minutos/);
  });
});
