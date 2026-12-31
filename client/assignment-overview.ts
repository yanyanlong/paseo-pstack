import { bindingIssue, roleSlots } from "../shared/profile-routing";
import type { PaseoProfileSummary, ProviderSummary } from "../shared/rpc";
import type { PstackRoleModels } from "../shared/settings";

export function assignmentOverview(
  models: PstackRoleModels,
  catalog?: { providers: ProviderSummary[]; profiles: PaseoProfileSummary[] },
) {
  const slots = roleSlots(models);
  const seats = slots.filter((slot) => slot.index !== undefined);
  const issues = slots.flatMap((slot) => {
    if (!catalog) return [];
    const reason = bindingIssue(slot.spec, catalog.providers, catalog.profiles);
    if (!reason) return [];
    const provider = slot.spec.startsWith("profile:")
      ? catalog.profiles.find((p) => p.id === slot.spec.slice(8))?.provider
      : slot.spec.split("/")[0];
    const detail = catalog.providers.find((p) => p.id === provider)?.error;
    return [{ ...slot, reason, detail }];
  });
  const panelIssues = issues.filter((issue) => issue.index !== undefined);
  return {
    roles: slots.length - seats.length,
    seats: seats.length,
    linked: slots.filter((slot) => slot.spec.startsWith("profile:")).length,
    roleIssues: issues.length - panelIssues.length,
    panelIssues,
    issues,
  };
}
