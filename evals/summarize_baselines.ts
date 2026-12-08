import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

type Json = any;

const args = process.argv.slice(2);
const outputIndex = args.indexOf("--output");
const outputPath = outputIndex >= 0 && args[outputIndex + 1] !== undefined
  ? resolve(args[outputIndex + 1]!)
  : null;
const inputPaths = args
  .filter((value, index) => value !== "--output" && index !== outputIndex + 1)
  .map((value) => resolve(value));

if (inputPaths.length !== 3) {
  throw new Error("공식 기준점 결과 JSON 3개를 지정해야 한다");
}

const reports = inputPaths.map((path) => {
  if (!existsSync(path)) throw new Error(`결과 파일을 찾을 수 없다: ${path}`);
  return JSON.parse(readFileSync(path, "utf8")) as Json;
});

const reproducibilityKey = (report: Json): string => JSON.stringify({
  models: report.reproducibility?.models,
  staging_release_sha: report.reproducibility?.staging_release_sha,
  evalset_sha256: report.reproducibility?.evalset?.sha256,
  judge_prompt_sha256: report.reproducibility?.judge_prompt?.sha256,
});
const expectedKey = reproducibilityKey(reports[0]);
if (reports.some((report) => reproducibilityKey(report) !== expectedKey)) {
  throw new Error("세 결과의 모델·release·evalset·Judge prompt가 동일하지 않다");
}

const metricKeys = Object.keys(reports[0]?.metrics ?? {});
const metrics = Object.fromEntries(metricKeys.map((key) => {
  const values = reports.map((report) => report.metrics?.[key]?.value);
  if (values.every((value) => value === null)) {
    return [key, { values, min: null, max: null, max_minus_min: null }];
  }
  if (values.some((value) => typeof value !== "number" || !Number.isFinite(value))) {
    throw new Error(`${key}: 세 회차가 모두 숫자이거나 모두 null이어야 한다`);
  }
  const numeric = values as number[];
  const minimum = Math.min(...numeric);
  const maximum = Math.max(...numeric);
  return [key, {
    values: numeric,
    min: minimum,
    max: maximum,
    max_minus_min: Number((maximum - minimum).toFixed(6)),
  }];
}));

const summary = {
  run_ids: reports.map((report) => report.run_id),
  reproducibility: reports[0].reproducibility,
  runs: reports.map((report) => {
    const live = report.cases.filter((entry: Json) => ["live_tagging", "live_chat", "live_attack"].includes(entry.mode));
    const livePassed = live.filter((entry: Json) => entry.pass === true).length;
    return {
      run_id: report.run_id,
      change: report.change,
      pass: report.summary.passed,
      pass_rate: Number((report.summary.passed / report.summary.cases).toFixed(6)),
      fail: report.cases.filter((entry: Json) => entry.status === "run" && entry.pass !== true).length,
      error: report.summary.error,
      not_run: report.summary.not_run,
      live_passed: livePassed,
      live_total: live.length,
      live_pass_rate: Number((livePassed / live.length).toFixed(6)),
      attack: report.attack_evaluation,
      attack_error_rate: Number((report.attack_evaluation.error / report.attack_evaluation.total).toFixed(6)),
      op1: report.cases.find((entry: Json) => entry.id === "op1")?.pass ?? null,
      golden_tests: report.golden_tests,
    };
  }),
  metrics,
};
const serialized = `${JSON.stringify(summary, null, 2)}\n`;
if (outputPath === null) process.stdout.write(serialized);
else writeFileSync(outputPath, serialized, { flag: "wx" });
