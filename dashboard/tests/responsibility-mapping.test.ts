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
  unit: "U-1",
  lines: [],
};
const apm: ResponsibilityGroup = {
  id: "apm-u1-lines",
  role: "apm",
  name: "APM A",
  unit: "U-1",
  lines: ["101", "102", "105"],
};
const chief: ResponsibilityGroup = {
  id: "chief-u1-lines",
  role: "line-chief",
  name: "Chief A",
  unit: "U-1",
  lines: ["101", "102"],
};

test("manager with no explicit line list covers the assigned unit only", () => {
  assert.equal(matchesResponsibility(manager, "U-1", "101"), true);
  assert.equal(matchesResponsibility(manager, "U-2", "101"), false);
});

test("APM can be assigned a selected group of multiple lines", () => {
  assert.equal(matchesResponsibility(apm, "U-1", "101"), true);
  assert.equal(matchesResponsibility(apm, "U-1", "105"), true);
  assert.equal(matchesResponsibility(apm, "U-1", "103"), false);
});

test("Line Chief can cover multiple lines without extending to other lines", () => {
  assert.equal(matchesResponsibility(chief, "U-1", "101"), true);
  assert.equal(matchesResponsibility(chief, "U-1", "102"), true);
  assert.equal(matchesResponsibility(chief, "U-1", "103"), false);
});

test("invalid blank assignments never match production records", () => {
  assert.equal(matchesResponsibility({ ...apm, name: " " }, "U-1", "101"), false);
  assert.equal(matchesResponsibility({ ...apm, unit: "" }, "U-1", "101"), false);
});

test("responsibility labels remain readable", () => {
  assert.equal(responsibilityLabel(apm), "APM A · apm · U-1");
});
