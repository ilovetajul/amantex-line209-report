import assert from "node:assert/strict";
import test from "node:test";
import {
  matchesResponsibility,
  responsibilityLabel,
  type ResponsibilityGroup,
} from "../lib/responsibility-mapping";

const manager: ResponsibilityGroup = {
  id: "manager-u1",
  role: "manager",
  name: "Manager A",
  units: ["U-1"],
  lines: [],
};
const apm: ResponsibilityGroup = {
  id: "apm-multi-unit",
  role: "apm",
  name: "APM A",
  units: ["U-1", "U-2"],
  lines: [
    { unit: "U-1", line: "101" },
    { unit: "U-1", line: "102" },
    { unit: "U-2", line: "201" },
  ],
};
const chief: ResponsibilityGroup = {
  id: "chief-u1-lines",
  role: "line-chief",
  name: "Chief A",
  units: ["U-1"],
  lines: [
    { unit: "U-1", line: "101" },
    { unit: "U-1", line: "102" },
  ],
};

test("manager with no explicit line list covers the assigned unit only", () => {
  assert.equal(matchesResponsibility(manager, "U-1", "101"), true);
  assert.equal(matchesResponsibility(manager, "U-1", "999"), true);
  assert.equal(matchesResponsibility(manager, "U-2", "101"), false);
});

test("APM can cover selected lines across multiple assigned units", () => {
  assert.equal(matchesResponsibility(apm, "U-1", "101"), true);
  assert.equal(matchesResponsibility(apm, "U-1", "102"), true);
  assert.equal(matchesResponsibility(apm, "U-2", "201"), true);
  assert.equal(matchesResponsibility(apm, "U-2", "202"), false);
  assert.equal(matchesResponsibility(apm, "U-3", "101"), false);
});

test("Line Chief can cover multiple lines without extending to other lines", () => {
  assert.equal(matchesResponsibility(chief, "U-1", "101"), true);
  assert.equal(matchesResponsibility(chief, "U-1", "102"), true);
  assert.equal(matchesResponsibility(chief, "U-1", "103"), false);
});

test("invalid blank assignments never match production records", () => {
  assert.equal(matchesResponsibility({ ...apm, name: " " }, "U-1", "101"), false);
  assert.equal(matchesResponsibility({ ...apm, units: [] }, "U-1", "101"), false);
});

test("responsibility labels show all assigned units", () => {
  assert.equal(responsibilityLabel(apm), "APM A · apm · U-1, U-2");
});
