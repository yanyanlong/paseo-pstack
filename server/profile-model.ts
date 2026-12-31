import type { ProviderModelOption, ProviderSummary } from "../shared/rpc";

function parseModel(spec: string) {
  const path = spec.slice(0, spec.lastIndexOf("/") + 1);
  const name = spec.slice(path.length);
  const match = /^([a-z][a-z._-]*)(\d{1,2}(?:[.-]\d{1,2})*)([-_][a-z].*|\[.+\])?$/i.exec(name);
  if (!match) return { path };
  return {
    path,
    series: match[1] + "#" + (match[3] ?? ""),
    version: match[2].split(/[.-]/).map(Number),
  };
}

function compareVersion(a: number[], b: number[]) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const delta = (a[i] ?? 0) - (b[i] ?? 0);
    if (delta) return delta;
  }
  return 0;
}

export function recommendProfileModel(
  provider: ProviderSummary,
  current: ProviderModelOption,
  reserved: ReadonlySet<string>,
): ProviderModelOption {
  const original = parseModel(current.spec);
  let best = current;
  let bestVersion = original.version;
  const alternatives = new Map<string, ProviderModelOption>();
  for (const model of provider.models) {
    if (model.legacy || reserved.has(model.spec) || model.spec === current.spec) continue;
    const candidate = parseModel(model.spec);
    if (candidate.path !== original.path) continue;
    if (candidate.version && original.version && candidate.series === original.series) {
      if (compareVersion(candidate.version, original.version) < 0) continue;
      if (bestVersion && compareVersion(candidate.version, bestVersion) > 0) {
        best = model;
        bestVersion = candidate.version;
      }
    }
    if (current.legacy) alternatives.set(model.id, model);
  }
  if (best !== current || !current.legacy) return best;
  const preferred = [...alternatives.values()].find((m) => m.isDefault);
  if (preferred) return preferred;
  for (const id of provider.shownModels ?? []) {
    const model = alternatives.get(id);
    if (model) return model;
  }
  return current;
}
