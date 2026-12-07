import { describe, expect, it } from "vitest";
import { safeRedirectPath } from "../runtime/server";

describe("safeRedirectPath", () => {
  it("keeps same-origin paths", () => {
    expect(safeRedirectPath("/invoices")).toBe("/invoices");
    expect(safeRedirectPath("/invoices?status=sent")).toBe("/invoices?status=sent");
  });
  it("refuses protocol-relative and absolute targets", () => {
    for (const to of ["//evil.example", "/\\evil.example", "https://evil.example", "evil.example", ""]) {
      expect(safeRedirectPath(to)).toBe("/");
    }
  });
});
