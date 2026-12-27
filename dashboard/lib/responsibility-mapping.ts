export type ResponsibilityRole = "manager" | "apm" | "line-chief";

export type ResponsibilityGroup = {
  id: string;
  role: ResponsibilityRole;
  name: string;
  unit: string;
  /** Empty lines means the whole unit and is intended for manager assignments. */
  lines: string[];
};

export function matchesResponsibility(
  group: ResponsibilityGroup,
  unit: string,
  line: string,
): boolean {
  if (!group.id.trim() || !group.name.trim() || !group.unit.trim()) return false;
  if (group.unit !== unit) return false;
  if (group.role === "manager" && group.lines.length === 0) return true;
  return group.lines.includes(line);
}

export function responsibilityLabel(group: ResponsibilityGroup): string {
  return `${group.name} · ${group.role.replace("-", " ")} · ${group.unit}`;
}
