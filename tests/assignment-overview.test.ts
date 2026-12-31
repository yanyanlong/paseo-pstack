import assert from "node:assert/strict";
import { test } from "node:test";
import { assignmentOverview } from "../client/assignment-overview.ts";
import { PstackRoleModelsSchema } from "../shared/settings.ts";

const models = PstackRoleModelsSchema.parse({
  featureRefactoring: "profile:dev",
  judgmentProse: "profile:gone",
  perfIssue: "offline/model",
  arenaRunners: ["profile:dev", "offline/model"],
  arenaCrossJudgePool: ["inherit-parent"],
  interrogateReviewers: ["offline/model"],
});

test("shows assignment counts without flagging errors while Host data is loading", () => {
  const summary = assignmentOverview(models);
  assert.equal(summary.roles, 6);
  assert.equal(summary.seats, 4);
  assert.equal(summary.linked, 3);
  assert.deepEqual(summary.issues, []);
});

test("counts each affected role and panel seat, keeping the correct reason for each", () => {
  const summary = assignmentOverview(models, {
    profiles: [{ id: "dev", name: "Developer", provider: "ready", model: "code" }],
    providers: [
      {
        id: "ready",
        label: "A",
        status: "ready",
        available: true,
        models: [{ id: "code", label: "Code", spec: "ready/code" }],
      },
      {
        id: "offline",
        label: "B",
        status: "error",
        available: false,
        models: [],
        error: "Authentication required",
      },
    ],
  });
  assert.equal(summary.roleIssues, 2);
  assert.equal(summary.issues.find((s) => s.key === "judgmentProse")?.reason, "missing");
  assert.deepEqual(
    summary.panelIssues.map((s) => s.target),
    ["arenaRunners.1", "interrogateReviewers.0"],
  );
  assert.ok(summary.panelIssues.every((s) => s.detail === "Authentication required"));
});
