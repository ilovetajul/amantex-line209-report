import assert from "node:assert/strict";
import test from "node:test";
import { matchesLineSelection, matchesUnitSelection } from "../lib/filter-selection";

test("an empty unit selection includes all active units", () => {
  assert.equal(matchesUnitSelection([], "U-1"), true);
  assert.equal(matchesUnitSelection([], "U-6"), true);
});

test("multiple selected units include only the selected units", () => {
  assert.equal(matchesUnitSelection(["U-1", "U-3", "U-5"], "U-1"), true);
  assert.equal(matchesUnitSelection(["U-1", "U-3", "U-5"], "U-3"), true);
  assert.equal(matchesUnitSelection(["U-1", "U-3", "U-5"], "U-2"), false);
});

test("an empty line selection includes all lines in the selected units", () => {
  assert.equal(matchesLineSelection([], "U-1", "101"), true);
  assert.equal(matchesLineSelection([], "U-2", "209"), true);
});

test("multiple line selections remain scoped to their unit", () => {
  const selected = ["U-1::101", "U-2::209", "U-2::210"];
  assert.equal(matchesLineSelection(selected, "U-1", "101"), true);
  assert.equal(matchesLineSelection(selected, "U-2", "209"), true);
  assert.equal(matchesLineSelection(selected, "U-2", "211"), false);
  assert.equal(matchesLineSelection(selected, "U-1", "209"), false);
});
