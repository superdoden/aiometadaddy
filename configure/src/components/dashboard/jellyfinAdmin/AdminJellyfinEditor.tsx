import { useCallback, useContext, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { toast } from "sonner";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConfigContext } from "@/contexts/ConfigContext";
import { SaveContext } from "@/contexts/SaveContext";
import { JellyfinAdminContext, type StreamOption } from "@/contexts/JellyfinAdminContext";
import type { AppConfig } from "@/contexts/config";
import { householdIssue } from "@/lib/cardAccounts";
import { signRequestsAsAdmin } from "@/lib/adminRequestAuth";
import { SETTINGS_LAYOUT_NAVIGATE_EVENT } from "@/lib/settingsRoute";
import { cn } from "@/lib/utils";
import { JellyfinSettings } from "@/components/sections/JellyfinSettings";
import { PeopleSettings } from "@/components/sections/PeopleSettings";
import { ApiError, type JellyfinAdminApi } from "./api";

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
}

/** What Save compares; bookkeeping the server rewrites on every save is left out. */
function fingerprint(config: AppConfig | null): string {
  if (!config) return "";
  const { configHash: _h, configVersion: _v, lastModified: _l, ...rest } = config as AppConfig & Record<string, unknown>;
  return stableStringify(rest);
}

interface AdminJellyfinEditorProps {
  api: JellyfinAdminApi;
  uuid: string;
  name: string;
  alias: string | null;
  streamOptions: StreamOption[];
  onClose: () => void;
  onSaved: () => void;
}

/**
 * The configuration page's Jellyfin and People sections, run on another
 * configuration: they read and write through the admin routes instead of the
 * page's own config, and their requests carry the admin key.
 */
export function AdminJellyfinEditor({ api, uuid, name, alias, streamOptions, onClose, onSaved }: AdminJellyfinEditorProps) {
  const outer = useContext(ConfigContext);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [saved, setSaved] = useState<AppConfig | null>(null);
  const [version, setVersion] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("people");

  useEffect(() => signRequestsAsAdmin(api.adminKey), [api.adminKey]);

  // The sections' "Open Jellyfin" / "Open People" links ask the configuration page to switch section; here they switch tab.
  useEffect(() => {
    const go = (event: Event) => {
      const wanted = (event as CustomEvent<{ tab?: string }>).detail?.tab;
      if (wanted === "jellyfin" || wanted === "people") setTab(wanted);
    };
    window.addEventListener(SETTINGS_LAYOUT_NAVIGATE_EVENT, go);
    return () => window.removeEventListener(SETTINGS_LAYOUT_NAVIGATE_EVENT, go);
  }, []);

  useEffect(() => {
    let cancelled = false;
    api.loadConfig(uuid)
      .then((loaded) => {
        if (cancelled) return;
        setConfig(loaded.config);
        setSaved(loaded.config);
        setVersion(loaded.configVersion);
      })
      .catch((e) => {
        if (cancelled) return;
        toast.error(e instanceof Error ? e.message : "Could not load the configuration");
        onClose();
      });
    return () => { cancelled = true; };
    // Loaded once per opened configuration.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uuid]);

  const isDirty = useMemo(() => fingerprint(config) !== fingerprint(saved), [config, saved]);
  const saveBlockedBy = useMemo(() => (config ? householdIssue(config, uuid) : null), [config, uuid]);

  const save = useCallback(async (force = false) => {
    if (!config) return;
    setIsSaving(true);
    setError("");
    try {
      const result = await api.saveConfig(uuid, config, version, force);
      setConfig(result.config);
      setSaved(result.config);
      setVersion(result.configVersion);
      toast.success("Saved");
      onSaved();
    } catch (e) {
      if (e instanceof ApiError && e.code === "CONFIG_CHANGED") {
        if (window.confirm("This configuration was changed elsewhere after it was opened. Overwrite those changes?")) {
          setIsSaving(false);
          await save(true);
          return;
        }
      }
      const message = e instanceof Error ? e.message : "Save failed";
      setError(message);
      toast.error(message);
    } finally {
      setIsSaving(false);
    }
  }, [api, config, onSaved, uuid, version]);

  const setAppConfig = setConfig as Dispatch<SetStateAction<AppConfig>>;

  if (!outer || !config) return null;

  const configValue = {
    ...outer,
    config,
    setConfig: setAppConfig,
    auth: { ...outer.auth, authenticated: true, userUUID: uuid, password: null },
    setAuth: () => undefined,
  };

  const canSave = saveBlockedBy === null;
  const saveValue = {
    requestSave: () => { if (canSave) void save(); },
    isSaving,
    error,
    savedConfig: { userUUID: uuid, installUrl: "" },
    persistedConfig: saved,
    markConfigPersisted: (persisted: AppConfig) => setSaved(persisted),
    isDirty,
    canSave,
    missingKeys: [],
    saveBlockedBy,
    openInstall: () => undefined,
    installUrl: "",
  };

  const close = (open: boolean) => {
    if (open) return;
    if (isDirty && !window.confirm("Discard the unsaved changes?")) return;
    onClose();
  };

  return (
    <ConfigContext.Provider value={configValue}>
      <SaveContext.Provider value={saveValue}>
        <JellyfinAdminContext.Provider value={{ addressId: alias, streamOptions }}>
          <Dialog open onOpenChange={close}>
            <DialogContent className="max-h-[92vh] w-[min(96vw,80rem)] overflow-y-auto sm:max-w-none">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <img src="/jellyfin_icon.svg" alt="" aria-hidden="true" className="h-5 w-5 object-contain" />
                  {name}
                </DialogTitle>
                <DialogDescription>
                  The configuration page's own Jellyfin and People settings for this configuration. Changes take effect once saved.
                </DialogDescription>
              </DialogHeader>
              <Tabs value={tab} onValueChange={setTab}>
                <TabsList>
                  <TabsTrigger value="people">People</TabsTrigger>
                  <TabsTrigger value="jellyfin">Jellyfin</TabsTrigger>
                </TabsList>
                <TabsContent value="people" className="pt-4"><PeopleSettings /></TabsContent>
                <TabsContent value="jellyfin" className="pt-4"><JellyfinSettings /></TabsContent>
              </Tabs>
              <div className="sticky bottom-0 -mx-4 -mb-4 mt-6 flex flex-col gap-2 border-t bg-card px-4 py-3 sm:-mx-6 sm:-mb-6 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <p className={cn("text-xs", saveBlockedBy ? "text-destructive" : isDirty ? "text-amber-400" : "text-muted-foreground")}>
                  {saveBlockedBy ?? (isDirty ? "Unsaved changes. Clients see users, PINs and settings only once saved." : "Everything here is saved.")}
                </p>
                <Button size="sm" disabled={!canSave || isSaving || !isDirty} onClick={() => void save()} className="w-full sm:w-auto">
                  {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                  Save
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </JellyfinAdminContext.Provider>
      </SaveContext.Provider>
    </ConfigContext.Provider>
  );
}
