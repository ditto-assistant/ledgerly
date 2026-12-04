import { describe, expect, it } from "vitest";
import { formatCents, formatDate, initials, parseAmountToCents } from "@/lib/format";
import { AVATAR_COLORS, randomAvatarColor } from "@/lib/random";

describe("format", () => {
  it.each([
    ["1250", 125000],
    ["$1,250.50", 125050],
    ["0.5", 50],
    ["0", null],
    ["-5", null],
    ["12.345", null],
    ["abc", null],
  ])("parseAmountToCents(%s) = %s", (input, cents) => expect(parseAmountToCents(input)).toBe(cents));

  it("formats money and calendar dates without timezone drift", () => {
    expect(formatCents(395000)).toBe("$3,950.00");
    expect(formatDate("2027-01-01")).toBe("Jan 1, 2027");
  });

  it("builds initials", () => {
    expect(initials("Harbor & Pine Architects")).toBe("HP");
    expect(initials("Bluefin")).toBe("B");
  });

  it("picks avatar colors from Math.random (or an injected source)", () => {
    expect(randomAvatarColor(() => 0)).toBe(AVATAR_COLORS[0]);
    expect(randomAvatarColor(() => 0.999)).toBe(AVATAR_COLORS.at(-1));
  });
});
