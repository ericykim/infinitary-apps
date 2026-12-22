import type { CustomLinkMirror } from "@shared/customLink";
import { describe, expect, it } from "vitest";
import { signInsLine } from "./signInsLine";
import { HOME_MOVE_WORDS } from "./words";

// INA-12: the move's missing sign-ins line resolves a linked custom connection.
const HOME = "fm-custom-173241c7acccedc0";
const REMOTE = "fm-custom-88c3cd5180626d69";

const mirror: CustomLinkMirror = {
  remoteProviderId: REMOTE,
  homeProviderId: HOME,
  models: [
    {
      homeModelId: "accounts/fireworks/models/glm-5.3-flash",
      remoteModelId: "accounts/fireworks/models/deepseek-v4p1-flash-1017",
    },
  ],
};

describe("the move's missing sign-ins line for a linked custom connection", () => {
  const signedIn = {
    providers: () => [
      { id: "anthropic-claude", name: "Claude" },
      { id: HOME, name: "Team Fireworks" },
    ],
    forges: () => [],
  };
  const line = (
    chosen: string | null,
    there: { providers: string[]; forges: string[]; customLinks?: CustomLinkMirror[] } | null,
  ) =>
    signInsLine(
      { ...signedIn, firstMateProvider: () => chosen, signInsThere: async () => there },
      "mini",
      "Mac mini",
    );

  it("treats a linked home custom connection as present there when its paired connection is signed in", async () => {
    expect(await line(HOME, { providers: [REMOTE], forges: [], customLinks: [mirror] })).toEqual({
      gaps: [
        {
          id: "sign-ins",
          level: "notes",
          text: HOME_MOVE_WORDS.signInAgain("Mac mini", ["Claude"]),
        },
      ],
      missing: { providers: [{ id: "anthropic-claude", name: "Claude" }], forges: [] },
    });
  });

  it("keeps naming the home custom connection when the link is absent or its remote connection is not signed in", async () => {
    for (const there of [
      { providers: [REMOTE], forges: [] },
      { providers: [], forges: [], customLinks: [mirror] },
      { providers: ["fm-custom-0000000000000001"], forges: [], customLinks: [mirror] },
    ]) {
      expect(await line(HOME, there)).toEqual({
        gaps: [
          {
            id: "sign-ins",
            level: "notes",
            tone: "warn",
            text: `${HOME_MOVE_WORDS.signInAgain("Mac mini", ["Claude", "Team Fireworks"])} ${HOME_MOVE_WORDS.firstMateStops("Mac mini", ["Team Fireworks"])}`,
          },
        ],
        missing: {
          providers: [
            { id: "anthropic-claude", name: "Claude" },
            { id: HOME, name: "Team Fireworks" },
          ],
          forges: [],
        },
      });
    }
  });
});
