import { channelById } from "@bolo/shared";
import type { TFunction } from "i18next";

/** The translated name where we have one, else the portal's own name from the channel list. */
export const portalName = (t: TFunction, id: string): string => t(`portal.${id}`, { defaultValue: channelById(id)?.name ?? id });
