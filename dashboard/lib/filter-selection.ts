export function matchesUnitSelection(selectedUnits: readonly string[], unit: string): boolean {
  return selectedUnits.length === 0 || selectedUnits.includes(unit);
}

export function matchesLineSelection(
  selectedLineKeys: readonly string[],
  unit: string,
  line: string,
): boolean {
  return selectedLineKeys.length === 0 || selectedLineKeys.includes(`${unit}::${line}`);
}
