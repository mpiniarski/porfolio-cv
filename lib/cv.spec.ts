import path from "node:path";
import fs from "node:fs";
import os from "node:os";

import { expect, test } from "@playwright/test";
import yaml from "yaml";
import { deriveCv, getCvData, loadCvDataFromFile } from "./cv";

function sortDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortDeep);
  if (value != null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, entryValue]) => entryValue !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, entryValue]) => [key, sortDeep(entryValue)]),
    );
  }
  return value;
}

test("frontend variant resolves to current CV data", () => {
  const frontend = getCvData({ variant: "fe" });

  expect(frontend.cv.headline).toBe("Senior Frontend Engineer");
  expect(frontend.cv.experience?.[0]).toMatchObject({
    company: "Groundfog",
    position: "Senior Full-stack Engineer",
    start_date: "2026-08",
  });
  expect(frontend.derived).toEqual(deriveCv(frontend.cv));
});

test("unsupported or empty variant falls back to fe", () => {
  const fe = getCvData({ variant: "fe" });
  expect(sortDeep(getCvData({ variant: "unknown" }).cv)).toEqual(sortDeep(fe.cv));
  expect(sortDeep(getCvData({ variant: "" }).cv)).toEqual(sortDeep(fe.cv));
  expect(() => getCvData({ variant: " FE " })).not.toThrow();
  expect(sortDeep(getCvData({ variant: ["fe"] as unknown }).cv)).toEqual(sortDeep(fe.cv));
});

test("default variant equals explicit fe variant", () => {
  const implicit = getCvData();
  const explicit = getCvData({ variant: "fe" });

  expect(sortDeep(implicit.cv)).toEqual(sortDeep(explicit.cv));
  expect(sortDeep(implicit.derived)).toEqual(sortDeep(explicit.derived));
});

test("AI domain expert variant loads its tailored content", () => {
  const { cv } = getCvData({ variant: "ai" });
  const freelance = cv.experience?.find((item) => item.company === "Freelance Work");

  expect(cv.headline).toBe("AI Domain Expert | Software Engineering");
  expect(freelance).toMatchObject({
    company: "Freelance Work",
    position: "AI Evaluator & Open Source Contributor",
  });
  expect(freelance?.highlights?.[0]).toContain("AI validation projects");
});

test("AI software engineering domain expert variant loads its tailored content", () => {
  const { cv } = getCvData({ variant: "ai2" });
  const freelance = cv.experience?.find((item) => item.company === "Freelance Work");

  expect(cv.headline).toBe("AI Software Engineering Domain Expert");
  expect(freelance).toMatchObject({
    company: "Freelance Work",
    position: "AI Software Engineering Evaluator & Open Source Contributor",
  });
  expect(freelance?.highlights?.[0]).toContain("prompt authoring and refinement");
});

test("AfterQuery full-stack variant loads its tailored content", () => {
  const { cv } = getCvData({ variant: "aq" });
  const freelance = cv.experience?.find((item) => item.company === "Freelance Work");

  expect(cv.headline).toBe("Senior Full-Stack Engineer");
  expect(freelance).toMatchObject({
    company: "Freelance Work",
    position: "Open Source Contributor & AI Evaluator",
  });
  expect(freelance?.highlights?.[0]).toContain("Content and Mail");
  expect(freelance?.highlights?.[1]).toContain("SQL-backed task-management application");
});

function writeOverridesFixture(variantCv: Record<string, unknown>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cv-overrides-"));
  fs.writeFileSync(
    path.join(dir, "base.yml"),
    yaml.stringify({
      cv: {
        experience: [
          { company: "A", position: "Dev", location: "X", highlights: ["a1", "a2"] },
          { company: "B", position: "Dev", highlights: ["b1"] },
        ],
      },
    }),
  );
  const variantPath = path.join(dir, "variant.yml");
  fs.writeFileSync(variantPath, yaml.stringify({ based_on: "./base.yml", cv: variantCv }));
  return variantPath;
}

test("experience_overrides replaces matched entry fields and keeps the rest", () => {
  const variantPath = writeOverridesFixture({
    experience_overrides: [{ company: "A", highlights: ["a-short"] }],
  });

  const data = loadCvDataFromFile(variantPath);

  expect(data.cv.experience[0].highlights).toEqual(["a-short"]);
  expect(data.cv.experience[0].position).toBe("Dev");
  expect(data.cv.experience[0].location).toBe("X");
  expect(data.cv.experience[1].highlights).toEqual(["b1"]);
  expect(data.cv.experience_overrides).toBeUndefined();
});

test("experience_overrides with unknown company throws", () => {
  const variantPath = writeOverridesFixture({
    experience_overrides: [{ company: "Nope", highlights: ["x"] }],
  });

  expect(() => loadCvDataFromFile(variantPath)).toThrow(/no experience entry with company "Nope"/);
});
