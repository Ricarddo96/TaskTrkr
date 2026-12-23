import { describe, expect, it } from "vitest";
import { hasRole } from "@/lib/ownership";

describe("hasRole", () => {
  it("ordena owner > editor > viewer", () => {
    expect(hasRole("owner", "editor")).toBe(true);
    expect(hasRole("editor", "editor")).toBe(true);
    expect(hasRole("editor", "viewer")).toBe(true);
    expect(hasRole("viewer", "editor")).toBe(false);
    expect(hasRole("editor", "owner")).toBe(false);
  });
});
