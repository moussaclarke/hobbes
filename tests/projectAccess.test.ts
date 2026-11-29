// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

// the helpers under test are pure; stub Nitro-dependent imports
vi.mock("~/server/utils/getEmailFromEvent", () => ({}));
vi.mock("~/server/utils/projects", () => ({}));
import {
  filterAccessible,
  findAccessible,
  normaliseEmail,
} from "../server/utils/projectAccess";

const projects: Project[] = [
  { slug: "one", calendar: "One", users: ["a@b.com"] },
  { slug: "two", calendar: "Two", users: ["aa@b.com", "a@b.com.evil"] },
  { slug: "empty", calendar: "Empty", users: [] },
];

describe("normaliseEmail", () => {
  it("trims and lowercases", () => {
    expect(normaliseEmail("  A@B.com ")).toBe("a@b.com");
  });
  it("returns null for empty/nullish", () => {
    expect(normaliseEmail("  ")).toBeNull();
    expect(normaliseEmail("")).toBeNull();
    expect(normaliseEmail(null)).toBeNull();
    expect(normaliseEmail(undefined)).toBeNull();
  });
});

describe("filterAccessible", () => {
  it("matches case-insensitively with whitespace", () => {
    expect(filterAccessible(projects, "  A@B.COM ").map((p) => p.slug)).toEqual(
      ["one"],
    );
  });
  it("returns [] for null email", () => {
    expect(filterAccessible(projects, null)).toEqual([]);
  });
  it("never matches empty users", () => {
    expect(
      filterAccessible(projects, "x@y.com").some((p) => p.slug === "empty"),
    ).toBe(false);
  });
  it("does not match partial or substring emails", () => {
    const only = [{ slug: "s", calendar: "S", users: ["a@b.com"] }];
    expect(filterAccessible(only, "aa@b.com")).toEqual([]);
    expect(filterAccessible(only, "a@b.com.evil")).toEqual([]);
    expect(filterAccessible(only, "a@b.co")).toEqual([]);
  });
});

describe("findAccessible", () => {
  it("finds a permitted project", () => {
    expect(findAccessible(projects, "A@b.com", "one")?.slug).toBe("one");
  });
  it("returns undefined for unknown slug", () => {
    expect(findAccessible(projects, "a@b.com", "nope")).toBeUndefined();
  });
  it("returns undefined for forbidden slug", () => {
    expect(findAccessible(projects, "a@b.com", "two")).toBeUndefined();
  });
  it("returns undefined for null email or missing slug", () => {
    expect(findAccessible(projects, null, "one")).toBeUndefined();
    expect(findAccessible(projects, "a@b.com", undefined)).toBeUndefined();
  });
});
