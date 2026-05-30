import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-who-gho-indicators";
const VERSION = "0.1.0";
const SUBJECT_KIND = "who.gho_indicator";
const DEFAULT_API_URL = "https://ghoapi.azureedge.net/api";
const DEFAULT_QUERY = "Life";
const DEFAULT_LANGUAGE = "EN";

interface Config {
  apiUrl: string;
  query: string;
  language?: string;
  localQuery?: string;
  codePrefix?: string;
  limit: number;
}

interface WhoGhoIndicator {
  IndicatorCode?: string;
  IndicatorName?: string;
  Language?: string;
}

interface WhoGhoResponse {
  value?: WhoGhoIndicator[];
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).replace(/\/+$/, "");
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function listLimit(params: SubjectListParams, fallback: number): number {
  const value = params.limit;
  if (!Number.isFinite(value) || value === undefined || value < 1) return fallback;
  return Math.min(Math.trunc(value), fallback);
}

function readConfig(): Config {
  return {
    apiUrl: normalizeBaseUrl(optionalEnv("WHO_GHO_API_URL"), DEFAULT_API_URL),
    query: optionalEnv("WHO_GHO_INDICATOR_QUERY") ?? DEFAULT_QUERY,
    language: (optionalEnv("WHO_GHO_LANGUAGE") ?? DEFAULT_LANGUAGE).toUpperCase(),
    localQuery: optionalEnv("WHO_GHO_LOCAL_QUERY"),
    codePrefix: optionalEnv("WHO_GHO_CODE_PREFIX")?.toUpperCase(),
    limit: readPositiveInt(optionalEnv("WHO_GHO_LIMIT"), 50, 250),
  };
}

function encodePart(value: string): string {
  return encodeURIComponent(value);
}

function decodePart(value: string): string {
  return decodeURIComponent(value);
}

function odataString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function whoGhoIndicatorSubjectId(code: string): string {
  return `${SUBJECT_KIND}:${encodePart(code)}`;
}

function parseWhoGhoIndicatorSubjectId(id: string): string {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  const code = decodePart(raw).trim();
  if (!code) throw new Error(`expected id '${SUBJECT_KIND}:<indicator-code>', got '${id}'`);
  return code;
}

function normalized(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  return trimmed.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function nativeStatus(record: WhoGhoIndicator): string {
  return record.Language ? `language:${record.Language.toLowerCase()}` : "available";
}

function statusFromRecord(_record: WhoGhoIndicator): SubjectStatus {
  return "ready";
}

function priorityFromRecord(record: WhoGhoIndicator): number {
  const name = record.IndicatorName?.toLowerCase() ?? "";
  if (/(life expectancy|mortality|death|daly|burden)/.test(name)) return 1;
  if (/(incidence|prevalence|rate|coverage|risk)/.test(name)) return 2;
  return 3;
}

function indicatorCodePrefix(record: WhoGhoIndicator): string | undefined {
  const code = record.IndicatorCode?.trim();
  return code?.split("_")[0]?.toLowerCase();
}

function labelsFromRecord(config: Config, record: WhoGhoIndicator): string[] {
  const labels = new Set<string>(["who", "gho", "indicator", `query:${normalized(config.query) ?? "all"}`]);
  if (record.IndicatorCode) labels.add(`code:${record.IndicatorCode}`);
  if (record.Language) labels.add(`language:${record.Language.toLowerCase()}`);
  const prefix = indicatorCodePrefix(record);
  if (prefix) labels.add(`prefix:${prefix}`);
  return [...labels];
}

function subjectFromRecord(config: Config, record: WhoGhoIndicator, fetchedAt = new Date().toISOString()): Subject {
  const code = record.IndicatorCode ?? "";
  return {
    id: whoGhoIndicatorSubjectId(code),
    kind: SUBJECT_KIND,
    title: record.IndicatorName?.trim() || `WHO GHO indicator ${code}`,
    description: `WHO Global Health Observatory indicator ${code}`,
    status: statusFromRecord(record),
    created_at: fetchedAt,
    updated_at: fetchedAt,
    labels: labelsFromRecord(config, record),
    assignee: record.Language,
    url: code ? `${config.apiUrl}/Indicator?$filter=${encodeURIComponent(`IndicatorCode eq ${odataString(code)}`)}&$top=1` : undefined,
    native_status: nativeStatus(record),
    priority: priorityFromRecord(record),
    custom: {
      indicator_code: code,
      indicator_name: record.IndicatorName,
      language: record.Language,
      raw: record,
    },
  };
}

function matchesConfiguredFilters(config: Config, record: WhoGhoIndicator): boolean {
  if (!record.IndicatorCode) return false;
  if (config.language && record.Language !== config.language) return false;
  if (config.codePrefix && !record.IndicatorCode.toUpperCase().startsWith(config.codePrefix)) return false;
  if (!config.localQuery) return true;
  const needle = config.localQuery.toLowerCase();
  const haystack = [record.IndicatorCode, record.IndicatorName, record.Language].filter(Boolean).join(" ").toLowerCase();
  return haystack.includes(needle);
}

function matchesFilters(config: Config, record: WhoGhoIndicator, params: SubjectListParams): boolean {
  if (!matchesConfiguredFilters(config, record)) return false;
  const subject = subjectFromRecord(config, record);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((labelName) => labels.has(labelName))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((labelName) => labels.has(labelName))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

function indicatorListFilter(config: Config): string {
  const clauses = [`contains(IndicatorName,${odataString(config.query)})`];
  if (config.language) clauses.push(`Language eq ${odataString(config.language)}`);
  return clauses.join(" and ");
}

class WhoGhoClient {
  constructor(private readonly config: Config) {}

  async requestJson<T>(path: string, query: Record<string, string | number | undefined> = {}): Promise<T> {
    const url = new URL(`${this.config.apiUrl}${path}`);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME}; mailto:opensource@launchapp.dev)`,
      },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`WHO GHO API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    return JSON.parse(text) as T;
  }

  async list(): Promise<WhoGhoIndicator[]> {
    const response = await this.requestJson<WhoGhoResponse>("/Indicator", {
      "$filter": indicatorListFilter(this.config),
      "$top": this.config.limit,
    });
    return response.value ?? [];
  }

  async get(code: string): Promise<WhoGhoIndicator> {
    const response = await this.requestJson<WhoGhoResponse>("/Indicator", {
      "$filter": `IndicatorCode eq ${odataString(code)}`,
      "$top": 1,
    });
    const record = response.value?.[0];
    if (!record?.IndicatorCode) throw new Error(`WHO GHO indicator not found: ${code}`);
    return record;
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: WhoGhoClient; config: Config } | null = null;
  const runtime = (): { client: WhoGhoClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new WhoGhoClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const records = await client.list();
      return {
        subjects: records
          .filter((record) => matchesFilters(config, record, params))
          .map((record) => subjectFromRecord(config, record))
          .slice(0, listLimit(params, config.limit)),
        next_cursor: null,
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client, config } = runtime();
      return subjectFromRecord(config, await client.get(parseWhoGhoIndicatorSubjectId(params.id)));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: false,
        native_status_values: ["available", "language:en", "language:fr", "language:es", "language:ru", "language:ar", "language:zh"],
        status_dispatch_hints: [{ native_status: "language:en", status: "ready" }],
        custom_fields: ["indicator_code", "indicator_name", "language", "raw"],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        await client.list();
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  WhoGhoClient,
  indicatorListFilter,
  labelsFromRecord,
  listLimit,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  normalized,
  odataString,
  parseWhoGhoIndicatorSubjectId,
  priorityFromRecord,
  statusFromRecord,
  subjectFromRecord,
  whoGhoIndicatorSubjectId,
};

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "WHO Global Health Observatory indicator subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "WHO_GHO_INDICATOR_QUERY", description: `Optional WHO GHO indicator-name search. Defaults to ${DEFAULT_QUERY}.`, required: false },
    { name: "WHO_GHO_LANGUAGE", description: `Optional WHO GHO language filter. Defaults to ${DEFAULT_LANGUAGE}.`, required: false },
    { name: "WHO_GHO_CODE_PREFIX", description: "Optional local indicator-code prefix filter applied after fetch.", required: false },
    { name: "WHO_GHO_API_URL", description: `Optional WHO GHO OData API base URL. Defaults to ${DEFAULT_API_URL}.`, required: false },
    { name: "WHO_GHO_LOCAL_QUERY", description: "Optional local text query applied to WHO GHO indicators after fetch.", required: false },
    { name: "WHO_GHO_LIMIT", description: "Optional maximum indicator count from 1 to 250. Defaults to 50.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
