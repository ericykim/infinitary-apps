import { isCustomApiProvider } from "@shared/customApi";
import type { CustomLink } from "@shared/customLink";
import type { DeviceSignIns } from "../devices/deviceSignIns";
import type { AccountVault } from "../pi/accountVault";
import { CustomLinks } from "./customLinks";

type HomeCustomLinksDeps = {
  settings: {
    getCustomLinks: () => CustomLink[];
    setCustomLinks: (links: CustomLink[]) => void;
  };
  vault: Pick<AccountVault, "customViews" | "list">;
  deviceSignIns: Pick<DeviceSignIns, "deviceIds" | "lastSaidAccounts">;
  deviceById: (deviceId: string) => { name?: string } | undefined;
  devices: {
    readable: () => boolean;
    holds: (deviceId: string) => boolean;
  };
};

/** The home computer's links, wired to the stores that own its connections and paired computers. */
export function homeCustomLinks({
  settings,
  vault,
  deviceSignIns,
  deviceById,
  devices,
}: HomeCustomLinksDeps): CustomLinks {
  return new CustomLinks({
    getLinks: () => settings.getCustomLinks(),
    setLinks: (links) => settings.setCustomLinks(links),
    home: () => {
      const views = vault.customViews();
      return vault
        .list()
        .filter((account) => isCustomApiProvider(account.providerId))
        .flatMap((account) => {
          const view = views.find((entry) => entry.accountId === account.id);
          return view ? [{ providerId: account.providerId, accountId: account.id, view }] : [];
        });
    },
    devices: {
      ids: () => deviceSignIns.deviceIds(),
      said: (deviceId) => deviceSignIns.lastSaidAccounts(deviceId),
      nameOf: (deviceId) => deviceById(deviceId)?.name ?? deviceId,
      known: (deviceId) => !devices.readable() || devices.holds(deviceId),
    },
  });
}
