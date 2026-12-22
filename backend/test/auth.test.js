const { test, describe, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const bcrypt = require("bcryptjs");
const { app } = require("./helpers");
const users = require("../src/data/users");

afterEach(() => mock.restoreAll());

describe("POST /auth/register", () => {
  test("rejects a password shorter than 8 characters", async () => {
    const res = await request(app)
      .post("/auth/register")
      .send({ email: "a@test.com", password: "short", displayName: "A" });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /at least 8/);
  });

  test("creates an account and never returns the password hash", async () => {
    mock.method(users, "findUserByEmail", async () => null);
    mock.method(users, "createUser", async (fields) => ({ id: "u1", ...fields }));

    const res = await request(app)
      .post("/auth/register")
      .send({ email: "a@test.com", password: "password123", displayName: "A" });

    assert.equal(res.status, 201);
    assert.equal(res.body.role, "user");
    assert.equal(res.body.passwordHash, undefined);
  });

  test("refuses an email that already has an account", async () => {
    mock.method(users, "findUserByEmail", async () => ({ id: "u1" }));
    const res = await request(app)
      .post("/auth/register")
      .send({ email: "a@test.com", password: "password123", displayName: "A" });
    assert.equal(res.status, 409);
  });
});

describe("POST /auth/login", () => {
  async function fakeUser() {
    const passwordHash = await bcrypt.hash("password123", 4); // low cost: fast enough for tests
    return { id: "u1", email: "a@test.com", passwordHash, role: "user", displayName: "A" };
  }

  test("returns a token for the right password", async () => {
    const user = await fakeUser();
    mock.method(users, "findUserByEmail", async () => user);
    const res = await request(app).post("/auth/login").send({ email: "a@test.com", password: "password123" });
    assert.equal(res.status, 200);
    assert.ok(res.body.token);
  });

  test("gives the same error for a wrong password as for an unknown email", async () => {
    const user = await fakeUser();
    mock.method(users, "findUserByEmail", async () => user);
    const wrongPassword = await request(app).post("/auth/login").send({ email: "a@test.com", password: "nope12345" });

    mock.method(users, "findUserByEmail", async () => null);
    const unknownEmail = await request(app).post("/auth/login").send({ email: "b@test.com", password: "nope12345" });

    assert.equal(wrongPassword.status, 401);
    assert.equal(unknownEmail.status, 401);
    assert.equal(wrongPassword.body.error, unknownEmail.body.error);
  });
});