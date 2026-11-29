// @vitest-environment node
import { describe, expect, it } from "vitest";
import { parseProjects } from "../server/utils/parseProjects";

const p = (o: object[]) => JSON.stringify(o);
const base = { slug: "acme", calendar: "Acme", users: ["a@x.com"] };

describe("parseProjects", () => {
  it("returns [] for empty/whitespace", () => {
    expect(parseProjects("", "")).toEqual([]);
    expect(parseProjects("  \n", "")).toEqual([]);
  });

  it("parses a valid config", () => {
    const r = parseProjects(p([{ ...base, notificationEmail: "n@x.com" }]), "");
    expect(r).toEqual([{ ...base, notificationEmail: "n@x.com" }]);
  });

  it("normalises and de-duplicates emails", () => {
    const r = parseProjects(
      p([{ ...base, users: [" A@X.com ", "a@x.com", "B@x.com"] }]),
      "",
    );
    expect(r[0].users).toEqual(["a@x.com", "b@x.com"]);
  });

  it("allows empty users", () => {
    expect(parseProjects(p([{ ...base, users: [] }]), "")[0].users).toEqual([]);
  });

  it("merges prompts", () => {
    const r = parseProjects(
      p([base, { slug: "b", calendar: "B", users: [] }]),
      JSON.stringify({ acme: "hello" }),
    );
    expect(r[0].prompt).toBe("hello");
    expect(r[1].prompt).toBeUndefined();
  });

  it("rejects bad JSON", () => {
    expect(() => parseProjects("{", "")).toThrow();
    expect(() => parseProjects(p([base]), "{")).toThrow();
  });

  it("rejects non-array and non-object entries", () => {
    expect(() => parseProjects("{}", "")).toThrow();
    expect(() => parseProjects("[1]", "")).toThrow();
  });

  it("rejects missing fields", () => {
    expect(() => parseProjects(p([{ ...base, slug: "" }]), "")).toThrow();
    expect(() => parseProjects(p([{ ...base, calendar: "" }]), "")).toThrow();
    expect(() =>
      parseProjects(p([{ slug: "a", calendar: "A" }]), ""),
    ).toThrow();
    expect(() => parseProjects(p([{ ...base, users: [1] }]), "")).toThrow();
  });

  it("rejects bad slugs", () => {
    expect(() =>
      parseProjects(p([{ ...base, slug: "Bad Slug" }]), ""),
    ).toThrow();
    expect(() =>
      parseProjects(p([{ ...base, slug: "a".repeat(65) }]), ""),
    ).toThrow();
  });

  it("rejects reserved slugs", () => {
    for (const slug of ["api", "_nuxt", "cdn-cgi"]) {
      expect(() => parseProjects(p([{ ...base, slug }]), "")).toThrow();
    }
  });

  it("rejects duplicate slug and calendar", () => {
    expect(() =>
      parseProjects(p([base, { ...base, calendar: "Other" }]), ""),
    ).toThrow(/duplicate slug/);
    expect(() =>
      parseProjects(p([base, { ...base, slug: "other" }]), ""),
    ).toThrow(/duplicate calendar/);
  });

  it("rejects unknown prompt keys and non-string prompts", () => {
    expect(() =>
      parseProjects(p([base]), JSON.stringify({ nope: "x" })),
    ).toThrow();
    expect(() =>
      parseProjects(p([base]), JSON.stringify({ acme: 1 })),
    ).toThrow();
    expect(() => parseProjects(p([base]), "[]")).toThrow();
  });

  it("rejects bad emails without leaking them", () => {
    let msg = "";
    try {
      parseProjects(p([{ ...base, users: ["secret-no-at"] }]), "");
    } catch (e) {
      msg = (e as Error).message;
    }
    expect(msg).not.toBe("");
    expect(msg).not.toContain("secret-no-at");
    expect(() =>
      parseProjects(p([{ ...base, notificationEmail: "nope" }]), ""),
    ).toThrow();
  });
});
