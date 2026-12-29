/**
 * Issue 2666: a per-project switch that leaves every merge to the person.
 * In a project with Leave merges to me on, finished work stops at a ready
 * note with its change link, and no merge card, card click, first mate call,
 * autonomous merge or stored kept approval merges anything.
 */

import { createHash } from "node:crypto";
import type { Card } from "@shared/cards";
import type { ChangePresentation, MergeCardRequest } from "@shared/changePresentation";
import type { MergeReview } from "@shared/mergeReview";
import { describe, expect, it, vi } from "vitest";
import {
  fakeCrewmate,
  fakeCrewTimersEachTest,
  intentOf,
  METER_RISK,
  type SetupExtras,
  setup,
  tick,
} from "../../../tests/helpers/crewHarness";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import { seedDelivery } from "../../../tests/helpers/taskDelivery";
import { appTool } from "../axi/appToolWords";
import { presentationCardBody, presentationContentHash, presentationMarkdown } from "../forge";
import { EMIT_CARD_TOOL } from "../pi/cardTool";
import { bindTool } from "../session/tools";
import { seedProject } from "../workspace/seedProject";
import type { CrewmateSpec } from "./crewSession";
import { leavesMergesForTask } from "./leaveMergesProject";
import type { MergeCardWalk } from "./mergeCardSteps";
import { leaveMergesStatusLine } from "./settleWords";

fakeCrewTimersEachTest();

const HEAD = "5ca2d466ee21f9733827383f23df81f3874e0d10";

const heard = (crewmate: ReturnType<typeof fakeCrewmate>) =>
  [...crewmate.promptCalls, ...crewmate.steer.mock.calls.map((call) => String(call[0]))].join("\n");

/** A direct-pr task on GitHub whose story revision 1 is ready for its merge card. */
async function ready(
  checks: "green" | "pending" | "red" = "green",
  extras: Pick<SetupExtras, "mergePullRequest"> = {},
) {
  const crewmate = fakeCrewmate();
  let story: ChangePresentation | undefined;
  let reading = checks;
  const completionPresentation = vi.fn(async (_taskId: string, revision: number) => {
    if (!story) throw new Error("No story yet");
    return {
      title: story.title,
      body: presentationCardBody(story),
      riskDeclaration: story.risk,
      requiredActions: story.requiredActions,
      pictures: story.pictures,
      revision,
    };
  });
  const next: MergeCardWalk = {
    did: ["Published the story on #7 and read it back."],
    ready: { revision: 1, title: "The meter reads true", head: HEAD },
  };
  const mergeCardSteps = vi.fn(async () => structuredClone(next));
  const at = setup(crewmate, {
    checkCi: async () => reading,
    completionPresentation,
    prepareChange: vi.fn(async () => "Prepared presentation 1."),
    openChange: vi.fn(async () => "Opened #7."),
    checkChange: async () => "Checks passed.",
    mergeCardSteps,
    ...extras,
  });
  const repoId = seedProject(at.db, {
    id: "meter",
    name: "meter",
    path: scratchDir("infinitary-meter-"),
    origin: "https://github.com/octo/meter.git",
    delivery: "direct-pr",
  }).id;
  const { taskId } = await at.supervisor.intake.commission({
    title: "Share the meter fix",
    intent: intentOf("share the meter fix"),
    repoId,
    shape: { rigor_ask: "quick" },
  });
  await tick();
  vi.spyOn(at.supervisor.facts, "taskDelivery").mockReturnValue("direct-pr");
  vi.spyOn(at.supervisor.facts, "taskAutonomy").mockReturnValue(false);
  story = {
    version: 1,
    taskId,
    revision: 1,
    destination: {
      host: "github.com",
      projectId: 1,
      fullName: "octo/meter",
      visibility: "private",
    },
    title: "The meter reads true",
    base: HEAD,
    head: HEAD,
    why: ["The meter read high."],
    whatChanged: ["The meter reads the true value."],
    before: ["The meter read high."],
    after: ["The meter reads true."],
    views: [],
    noPicture: "This changes a reading, not a view.",
    verification: ["The meter test passed."],
    risk: METER_RISK,
    requiredActions: [],
    unfinished: [],
    projectText: "",
    assets: [],
    pictures: [],
  };
  const region = presentationMarkdown(story, new Map(), "passed");
  const publication = {
    revision: 1,
    head: HEAD,
    state: "confirmed" as const,
    region,
    regionHash: createHash("sha256").update(region).digest("hex"),
    contentHash: presentationContentHash(story),
    number: 7,
  };
  at.tasks.delivery.updateChangePresentation(taskId, () => ({
    revisions: [story as ChangePresentation],
    receipts: [],
    publication,
    published: publication,
  }));
  seedDelivery(at.tasks, taskId, { headSha: HEAD, prNumber: 7, ci: checks });
  const call = (card: MergeCardRequest) => {
    const show = at.specs[0]?.onShowMergeCard;
    if (!show) throw new Error("show_merge_card is not served");
    return show({ card });
  };
  const setChecks = (now: typeof checks) => {
    reading = now;
  };
  return { ...at, crewmate, taskId, call, setChecks };
}

describe("a project that leaves merges to the person (issue 2666)", () => {
  it("shows the finished change as a ready note with its change link and no merge action", async () => {
    const at = await ready("green");
    at.repos.configure("meter", { leaveMerges: true });
    seedDelivery(at.tasks, at.taskId, { prUrl: "https://github.com/octo/meter/pull/7" });
    const answer = await at.call({ id: "ready-meter" });
    await tick();
    expect(answer).toContain("This project leaves merges to the person");
    expect(answer).toContain("note with no actions");
    const card = at.cards().find((entry) => entry.title === "The meter reads true") as Card;
    expect(card.id).toContain("ready-meter");
    expect(card.actions).toEqual([]);
    expect(card.body).toContain("Ready for review");
    expect(card.body).toContain(`href="https://github.com/octo/meter/pull/7"`);
    expect(card.body).toContain("#7");
    expect(at.tasks.get(at.taskId)?.delivery?.completionOffers).toBeUndefined();
  });

  it("lets emit_card show the same ready note, and refuses any merge action", async () => {
    const at = await ready("green");
    at.repos.configure("meter", { leaveMerges: true });
    const emit = bindTool(EMIT_CARD_TOOL, at.specs.at(-1) as CrewmateSpec);
    await emit.run({
      id: "ready-note",
      title: "The meter reads true",
      presentation: 1,
      actions: [],
    });
    await tick();
    const card = at.cards().find((entry) => entry.id.includes("ready-note"));
    expect(card).toBeDefined();
    expect(card?.actions).toEqual([]);
    expect(card?.body).toContain("Ready for review");
    await expect(
      emit.run({
        id: "merge-again",
        title: "The meter reads true",
        presentation: 1,
        actions: [
          {
            id: "put-in",
            label: "Put it in",
            default: true,
            effect: { kind: "merge", after: "close" },
          },
        ],
      }),
    ).rejects.toThrow(/leaves merges to the person/i);
  });

  it("refuses every merge actor with leave-merges and sends no merge", async () => {
    const mergePullRequest = vi.fn(async () => ({ ok: true, text: "merged" }));
    const at = await ready("green", { mergePullRequest });
    at.repos.configure("meter", { leaveMerges: true });
    const record = at.tasks.get(at.taskId) as NonNullable<ReturnType<typeof at.tasks.get>>;
    for (const actor of ["captain", "firstmate", "app"] as const) {
      const refusal = at.supervisor.settling.settle.mergeRefusal(record, "merge-pr", actor);
      expect(refusal).toMatchObject({ refused: "leave-merges", ways: [] });
      expect(refusal?.text).toContain("leaves merges to the person");
    }
    at.crewmate.finishPrompt();
    await tick();
    const text = await at.supervisor.settling.settle.settleTask(
      at.taskId,
      "merge-pr",
      undefined,
      "captain",
    );
    expect(text).toContain("leaves merges to the person");
    expect(mergePullRequest).not.toHaveBeenCalled();
  });

  it("takes down open merge cards, ends kept approvals, and wakes the crewmate to show a note", async () => {
    const at = await ready("green");
    await at.call({ id: "merge-meter" });
    await tick();
    const card = at.cards().find((entry) => entry.title === "The meter reads true") as Card;
    expect(card.actions.some((action) => action.effect?.kind === "merge")).toBe(true);
    const ended = vi.spyOn(at.supervisor.settling.approvals, "endAuthorization");
    at.repos.configure("meter", { leaveMerges: true });
    at.supervisor.leaveMergesProject(
      at.repos.get("meter") as NonNullable<ReturnType<typeof at.repos.get>>,
    );
    await tick();
    expect(at.cards().some((entry) => entry.id === card.id)).toBe(false);
    expect(ended).toHaveBeenCalledWith(
      at.taskId,
      "revoked",
      "this project leaves merges to the person",
      expect.objectContaining({ holds: true, feed: true }),
    );
    expect(heard(at.crewmate)).toContain("Leave merges to me");
    expect(heard(at.crewmate)).toContain(appTool("show_merge_card"));
  });

  it("ends a pre-existing standing approval without merging", async () => {
    const mergePullRequest = vi.fn(async () => ({ ok: true, text: "merged" }));
    const at = await ready("green", { mergePullRequest });
    await at.call({ id: "merge-meter" });
    await tick();
    const card = at.cards().find((entry) => entry.title === "The meter reads true") as Card;
    at.crewmate.finishPrompt();
    await tick();
    seedDelivery(at.tasks, at.taskId, {
      mergeAuthorization: {
        version: 1,
        id: "90c79f39-4ec4-4587-80ec-1176e5ca282c",
        generation: 1,
        issuer: "captain",
        at: 1,
        card: { id: card.id, offerId: card.offerId ?? "", actionId: "merge" },
        target: {
          repoId: "meter",
          host: "github.com",
          owner: "octo",
          name: "meter",
          prNumber: 7,
          branch: at.tasks.get(at.taskId)?.branch ?? "",
          delivery: "direct-pr",
          method: "squash",
        },
        after: "close",
        approvedHead: HEAD,
        lineage: [],
        proceedWithOpen: false,
        status: "standing",
        waiting: { on: "queue", head: HEAD, at: 1 },
      },
    });
    at.repos.configure("meter", { leaveMerges: true });
    at.supervisor.leaveMergesProject(
      at.repos.get("meter") as NonNullable<ReturnType<typeof at.repos.get>>,
    );
    await at.supervisor.settling.kept.runMergeAuthorization(at.taskId);
    await tick();
    expect(mergePullRequest).not.toHaveBeenCalled();
    expect(at.tasks.get(at.taskId)?.delivery?.mergeAuthorization?.status).not.toBe("standing");
  });

  it("offers the ordinary merge card again once the setting is turned off", async () => {
    const at = await ready("green");
    at.repos.configure("meter", { leaveMerges: true });
    at.repos.configure("meter", { leaveMerges: false });
    const answer = await at.call({ id: "merge-meter" });
    await tick();
    expect(answer).toContain("Showed the merge card from story revision 1");
    const card = at.cards().find((entry) => entry.title === "The meter reads true") as Card;
    expect(card.actions.some((action) => action.effect?.kind === "merge")).toBe(true);
  });

  it("says Ready for review until the person merges it where the project lives", async () => {
    const at = await ready("green");
    at.repos.configure("meter", { leaveMerges: true });
    seedDelivery(at.tasks, at.taskId, { prUrl: "https://github.com/octo/meter/pull/7" });
    await at.call({ id: "ready-meter" });
    await tick();
    const card = at.cards().find((entry) => entry.title === "The meter reads true") as Card;
    // The pull request merged on GitHub, read by the check watch: no
    // Infinitary merge ran, and the note's line changes to say so.
    seedDelivery(at.tasks, at.taskId, { ci: "merged" });
    at.supervisor.cards.refreshSettleFacts([at.taskId]);
    await tick();
    const merged = at.cards().find((entry) => entry.id === card.id);
    expect(merged?.body).toContain("Merged where the project lives");
    expect(merged?.body).toContain(`href="https://github.com/octo/meter/pull/7"`);
    const record = at.tasks.get(at.taskId);
    expect(record?.delivery?.mergeAuthorization).toBeUndefined();
    expect(leaveMergesStatusLine(record as NonNullable<typeof record>)).toContain(
      "Merged where the project lives",
    );
  });

  it("refuses a first mate merge card and takes down an open one when the setting turns on", async () => {
    const at = await ready("green");
    const mergeAction = {
      id: "merge",
      label: "Merge",
      default: true,
      effect: { kind: "merge" as const, after: "close" as const },
    };
    const id = at.supervisor.addFirstmateCard({
      taskId: at.taskId,
      title: "Merge the meter fix",
      body: "<p>The meter fix is ready.</p>",
      actions: [mergeAction],
    });
    expect(at.supervisor.cards.get(id)).toBeDefined();
    at.repos.configure("meter", { leaveMerges: true });
    const meter = at.repos.get("meter") as NonNullable<ReturnType<typeof at.repos.get>>;
    at.supervisor.leaveMergesProject(meter);
    await tick();
    expect(at.supervisor.cards.get(id)).toBeUndefined();
    expect(() =>
      at.supervisor.addFirstmateCard({
        taskId: at.taskId,
        title: "Merge the meter fix",
        body: "<p>The meter fix is ready.</p>",
        actions: [mergeAction],
      }),
    ).toThrow(/leaves merges to the person/i);
  });

  it("checks the project the merge happens in when the change lives in another managed project", async () => {
    const at = await ready("green");
    await at.call({ id: "merge-meter" });
    await tick();
    const card = at.cards().find((entry) => entry.title === "The meter reads true") as Card;
    expect(card.actions.some((action) => action.effect?.kind === "merge")).toBe(true);
    const other = seedProject(at.db, {
      id: "other",
      name: "other",
      path: scratchDir("infinitary-other-"),
      origin: "https://github.com/octo/other.git",
      delivery: "direct-pr",
    }).id;
    const review: MergeReview = {
      id: "review-other",
      repoId: other,
      kind: "github",
      host: "github.com",
      owner: "octo",
      name: "other",
      number: 7,
      headSha: HEAD,
      base: "main",
      branch: "fm/other",
      method: "squash",
      title: "The other meter reads true",
      at: 1,
    };
    seedDelivery(at.tasks, at.taskId, {
      checkTarget: review,
      prNumber: 7,
      prUrl: "https://github.com/octo/other/pull/7",
    });
    at.repos.configure("other", { leaveMerges: true });
    expect(leavesMergesForTask(at.supervisor, at.taskId)).toBe(true);
    const record = at.tasks.get(at.taskId) as NonNullable<ReturnType<typeof at.tasks.get>>;
    expect(at.supervisor.settling.settle.mergeRefusal(record, "merge-pr", "captain")).toMatchObject(
      { refused: "leave-merges", ways: [] },
    );
    const ended = vi.spyOn(at.supervisor.settling.approvals, "endAuthorization");
    const otherRepo = at.repos.get("other") as NonNullable<ReturnType<typeof at.repos.get>>;
    at.supervisor.leaveMergesProject(otherRepo);
    await tick();
    expect(at.cards().some((entry) => entry.id === card.id)).toBe(false);
    expect(ended).toHaveBeenCalledWith(
      at.taskId,
      "revoked",
      "this project leaves merges to the person",
      expect.objectContaining({ holds: true, feed: true }),
    );

    at.repos.configure("other", { leaveMerges: false });
    at.repos.configure("meter", { leaveMerges: true });
    expect(leavesMergesForTask(at.supervisor, at.taskId)).toBe(false);
    expect(
      at.supervisor.settling.settle.mergeRefusal(record, "merge-pr", "captain"),
    ).toBeUndefined();
  });
});
