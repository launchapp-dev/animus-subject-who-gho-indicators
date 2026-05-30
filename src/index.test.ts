import { describe, expect, it } from "vitest";
import {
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
  subjectFromRecord,
  whoGhoIndicatorSubjectId,
} from "./index";

const config = {
  apiUrl: "https://ghoapi.azureedge.net/api",
  query: "Life",
  language: "EN",
  limit: 50,
};

const record = {
  IndicatorCode: "WHOSIS_000001",
  IndicatorName: "Life expectancy at birth (years)",
  Language: "EN",
};

describe("WHO GHO indicator helpers", () => {
  it("builds ids and OData strings", () => {
    expect(whoGhoIndicatorSubjectId("WHOSIS_000001")).toBe("who.gho_indicator:WHOSIS_000001");
    expect(parseWhoGhoIndicatorSubjectId("who.gho_indicator:WHOSIS_000001")).toBe("WHOSIS_000001");
    expect(odataString("women's health")).toBe("'women''s health'");
    expect(indicatorListFilter(config)).toBe("contains(IndicatorName,'Life') and Language eq 'EN'");
    expect(normalized("Life expectancy")).toBe("life-expectancy");
  });

  it("maps records to subjects", () => {
    const subject = subjectFromRecord(config, record, "2026-05-30T00:00:00.000Z");
    expect(subject.id).toBe("who.gho_indicator:WHOSIS_000001");
    expect(subject.kind).toBe("who.gho_indicator");
    expect(subject.title).toBe("Life expectancy at birth (years)");
    expect(subject.status).toBe("ready");
    expect(subject.native_status).toBe("language:en");
    expect(subject.priority).toBe(1);
    expect(subject.assignee).toBe("EN");
    expect(subject.custom?.indicator_code).toBe("WHOSIS_000001");
  });

  it("labels and filters records", () => {
    expect(nativeStatus(record)).toBe("language:en");
    expect(labelsFromRecord(config, record)).toContain("prefix:whosis");
    expect(matchesConfiguredFilters({ ...config, codePrefix: "WHOSIS", localQuery: "birth" }, record)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, language: "FR" }, record)).toBe(false);
    expect(matchesFilters(config, record, { labels_all: ["who", "gho", "indicator"] })).toBe(true);
    expect(matchesFilters(config, record, { assignee: ["FR"] })).toBe(false);
    expect(listLimit({ limit: 2 }, 50)).toBe(2);
    expect(listLimit({ limit: 500 }, 50)).toBe(50);
  });

  it("prioritizes health-impact indicators", () => {
    expect(priorityFromRecord(record)).toBe(1);
    expect(priorityFromRecord({ ...record, IndicatorName: "Prevalence of tobacco use" })).toBe(2);
    expect(priorityFromRecord({ ...record, IndicatorName: "Number of facilities" })).toBe(3);
  });
});
