// Confere se PRD, contratos e estado contam a mesma história.
import { existsSync, readdirSync, readFileSync } from "node:fs";

const problems = [];
const check = (condition, message) => {
  if (!condition) problems.push(message);
};
const read = (file) => readFileSync(file, "utf8");

const prd = read("docs/PRD.md");
const features = [...prd.matchAll(/^\| (F\d{2}) \| [^|]+ \| [R\d, ]+ \| \d+ \|$/gm)].map(
  (m) => m[1],
);
const criteria = new Map(
  [...prd.matchAll(/^- \*\*((?:AC|CX|INT)-[\w-]+)[^*]*\*\* (.+)$/gm)].map((m) => [m[1], m[2]]),
);
const edges = [...prd.matchAll(/^\s+(F\d{2}) --> (F\d{2})$/gm)].map((m) => [m[1], m[2]]);

check(features.length >= 5, "PRD precisa de pelo menos 5 features");
check(edges.length > 0, "PRD sem grafo de dependências");
check(prd.includes("## Fora de escopo"), "PRD sem seção de fora de escopo");
for (const [from, to] of edges) {
  check(
    criteria.has(`CX-${from}-${to}`),
    `dependência ${from} -> ${to} sem critério cross-feature`,
  );
}
const criteriaText = [...criteria.values()].join("\n");
for (let n = 1; n <= 13; n++) {
  const rule = `R${String(n).padStart(2, "0")}`;
  check(criteriaText.includes(rule), `${rule} não é citada em nenhum critério`);
}

const folders = readdirSync("docs/features");
const mapped = new Set();
const state = JSON.parse(read("docs/state.json"));

for (const feature of features) {
  const folder = folders.find((name) => name.startsWith(`${feature}-`));
  if (!folder) {
    problems.push(`${feature} sem pasta em docs/features`);
    continue;
  }
  const dir = `docs/features/${folder}`;
  for (const file of ["spec.md", "plan.md", "contract.md"]) {
    check(existsSync(`${dir}/${file}`), `${dir}/${file} não existe`);
  }
  const contract = read(`${dir}/contract.md`);
  const items = new Set([...contract.matchAll(/^\| (C-F\d{2}-\d+) \|/gm)].map((m) => m[1]));
  for (const [, criterion, refs] of contract.matchAll(/^\| ((?:AC|CX|INT)-[\w-]+) \| (.+) \|$/gm)) {
    check(criteria.has(criterion), `${dir}: ${criterion} não existe no PRD`);
    const cited = refs.match(/C-F\d{2}-\d+/g) ?? [];
    check(cited.length > 0, `${dir}: ${criterion} sem item verificável`);
    for (const item of cited) check(items.has(item), `${dir}: item ${item} não existe`);
    mapped.add(criterion);
  }

  const entry = state.features?.[feature];
  if (!entry) {
    problems.push(`${feature} fora de docs/state.json`);
    continue;
  }
  const reports = existsSync(`${dir}/reports`)
    ? readdirSync(`${dir}/reports`)
        .filter((name) => name.endsWith(".md"))
        .sort()
    : [];
  if (entry.status === "concluida") {
    const latest = reports.at(-1);
    check(latest !== undefined, `${feature} concluída sem relatório`);
    check(
      entry.report === `${dir}/reports/${latest}`,
      `${feature}: estado não aponta o relatório mais recente`,
    );
    if (latest) {
      check(
        /^Veredito: APROVADO$/m.test(read(`${dir}/reports/${latest}`)),
        `${feature}: último relatório não aprova`,
      );
    }
  }
}
for (const id of criteria.keys()) check(mapped.has(id), `${id} não está em nenhum contrato`);

if (problems.length > 0) {
  console.error(problems.map((problem) => `- ${problem}`).join("\n"));
  process.exit(1);
}
console.log(
  `Artefatos ok: ${features.length} features, ${criteria.size} critérios, ${edges.length} dependências`,
);
