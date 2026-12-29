import { readFile, writeFile } from "node:fs/promises";
import { type CustomLinkMirror, customLinkMirrorSchema } from "@shared/customLink";
import { z } from "zod";

const savedLinksSchema = z.object({ links: z.array(customLinkMirrorSchema).max(32) });

/** The inverse links a computer that runs work keeps; a missing or unreadable file holds none. */
export type CustomLinkMirrorStore = {
  read(): Promise<CustomLinkMirror[]>;
  write(links: readonly CustomLinkMirror[]): Promise<void>;
};

/**
 * The links in a file of their own under the work computer's data folder,
 * which has no settings store. This store is the file's one writer.
 */
export function customLinkMirrorFile(path: string): CustomLinkMirrorStore {
  // Links the file refused to take, answered from here until a write lands.
  let unsaved: CustomLinkMirror[] | undefined;
  return {
    async read() {
      if (unsaved) return unsaved;
      try {
        const parsed = savedLinksSchema.safeParse(JSON.parse(await readFile(path, "utf8")));
        return parsed.success ? parsed.data.links : [];
      } catch {
        return [];
      }
    },
    async write(links) {
      try {
        await writeFile(path, JSON.stringify({ links }), { mode: 0o600 });
        unsaved = undefined;
      } catch {
        unsaved = [...links];
      }
    },
  };
}
