import { describe, expect, it } from "vitest";
import { copyName } from "./naming";
import { filterByName } from "./search";

describe("copyName", () => {
  it("numbers further copies and does not stack suffixes", () => {
    expect(copyName("Orders", ["Orders"])).toBe("Orders (copy)");
    expect(copyName("Orders (copy)", ["Orders (copy)"])).toBe("Orders (copy 2)");
  });

  it("stays within the name limit", () => {
    expect(copyName("x".repeat(100), [])).toHaveLength(100);
  });
});

describe("filterByName", () => {
  const items = [{ name: "Customer onboarding" }, { name: "Order alerts" }];

  it("matches every word in any order, ignoring case", () => {
    expect(filterByName(items, "ONBOARD cust")).toEqual([items[0]]);
    expect(filterByName(items, "  ")).toEqual(items);
    expect(filterByName(items, "customer alerts")).toEqual([]);
  });
});
