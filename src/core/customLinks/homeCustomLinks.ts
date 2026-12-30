import type { CustomLink } from "@shared/customLink";
import type { DeviceSignIns } from "../devices/deviceSignIns";
import type { AccountVault } from "../pi/accountVault";
import { CustomLinks } from "./customLinks";

type HomeCustomLinksDeps = {
  settings: {
    getCustomLinks: () => CustomLink[];
    setCustomLinks: (links: CustomLink[]) => void;
  };
  vault: Pick<AccountVault, "customLinkConnections">;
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
    home: () => vault.customLinkConnections(),
    devices: {
      ids: () => deviceSignIns.deviceIds(),
      said: (deviceId) => deviceSignIns.lastSaidAccounts(deviceId),
      nameOf: (deviceId) => deviceById(deviceId)?.name ?? deviceId,
      known: (deviceId) => !devices.readable() || devices.holds(deviceId),
    },
  });
}
