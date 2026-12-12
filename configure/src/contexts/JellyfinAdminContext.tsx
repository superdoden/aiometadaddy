import { createContext, useContext } from "react";

/** An entry of the dashboard's stream addon list. */
export interface StreamOption {
  name: string;
  url: string;
}

/**
 * Jellyfin admin (fork): what the dashboard adds while it edits a configuration
 * with the configuration page's own Jellyfin sections. Outside the dashboard the
 * context is empty and those sections behave as they always did.
 */
export interface JellyfinAdminView {
  /** The alias the server address uses instead of the configuration id. */
  addressId?: string | null;
  /** The stream addon list, offered by name wherever a stream addon is picked. */
  streamOptions?: StreamOption[];
}

export const JellyfinAdminContext = createContext<JellyfinAdminView>({});

export function useJellyfinAdminView(): JellyfinAdminView {
  return useContext(JellyfinAdminContext);
}
