export type ResponsibilityRole = "manager" | "apm" | "line-chief";

export type ResponsibilityLine = {
  unit: string;
  line: string;
};

export type ResponsibilityGroup = {
  id: string;
  role: ResponsibilityRole;
  name: string;
  /** A responsibility may span more than one unit. */
  units: string[];
  /** Empty lines means all lines in the listed units (manager assignment). */
  lines: ResponsibilityLine[];
};

export function matchesResponsibility(
  group: ResponsibilityGroup,
  unit: string,
  line: string,
): boolean {
  if (!group.id.trim() || !group.name.trim() || group.units.length === 0) return false;
  if (!group.units.includes(unit)) return false;
  if (group.role === "manager" && group.lines.length === 0) return true;
  return group.lines.some((assignment) => assignment.unit === unit && assignment.line === line);
}

export function responsibilityLabel(group: ResponsibilityGroup): string {
  return `${group.name} · ${group.role.replace("-", " ")} · ${group.units.join(", ")}`;
}
