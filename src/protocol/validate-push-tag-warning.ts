import type { DesktopCommandName } from "./generated-desktop-protocol.ts";
import { assert, isStringArray, record } from "./desktop-result-validation-primitives.ts";

export function assertPushTagWarning(value: unknown, command: DesktopCommandName): void {
  const { branchUpdated, published, rejected, rejectedNames } = record(value, command);
  assert(
    command === "push_current" && typeof branchUpdated === "boolean" &&
    typeof published === "number" && Number.isSafeInteger(published) && published >= 0 &&
    typeof rejected === "number" && Number.isSafeInteger(rejected) && rejected > 0 &&
    published + rejected <= 1000 && isStringArray(rejectedNames) &&
    rejectedNames.length === Math.min(8, rejected) &&
    rejectedNames.every((name) => name.length > 0 && [...name].length <= 256 && !/[\x00-\x1f\x7f]/.test(name)),
    command,
    "expected a bounded push tag warning",
  );
}
