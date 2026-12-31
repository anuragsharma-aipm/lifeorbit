// Checks that every language has the same messages, that they are all valid, and that every message the code asks for exists.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "@formatjs/icu-messageformat-parser";

const root = new URL("..", import.meta.url).pathname;
const files = readdirSync(join(root, "messages")).filter((f) => f.endsWith(".json"));
const all = Object.fromEntries(files.map((f) => [f, JSON.parse(readFileSync(join(root, "messages", f), "utf8"))]));
const problems = [];
const flat = (o) => new Map(Object.entries(o).flatMap(([ns, keys]) => Object.entries(keys).map(([k, v]) => [`${ns}.${k}`, v])));
const base = flat(all["en-GB.json"]);

const args = (nodes, out = new Set()) => {
  for (const n of nodes) {
    if (n.type >= 1 && n.type <= 6) out.add(n.value);
    if (n.options) Object.values(n.options).forEach((o) => args(o.value, out));
  }
  return out;
};
for (const [f, messages] of Object.entries(all)) {
  const mine = flat(messages);
  for (const k of base.keys()) if (!mine.has(k)) problems.push(`${f}: missing ${k}`);
  for (const [k, v] of mine) {
    if (!base.has(k)) { problems.push(`${f}: ${k} is not in en-GB`); continue; }
    if (!v.trim()) problems.push(`${f}: ${k} is empty`);
    try {
      const a = [...args(parse(v))].sort().join(), b = [...args(parse(base.get(k)))].sort().join();
      if (a !== b) problems.push(`${f}: ${k} uses {${a}}, and en-GB uses {${b}}`);
    } catch (e) { problems.push(`${f}: ${k} is not valid (${e.message})`); }
  }
}

const walk = (d) => readdirSync(join(root, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : /\.tsx?$/.test(e.name) ? [join(d, e.name)] : []));
const used = new Set(), patterns = [];
for (const file of ["app", "components", "lib"].flatMap(walk)) {
  const src = readFileSync(join(root, file), "utf8");
  // A name belongs to the nearest declaration above it.
  const names = [...src.matchAll(/const (\w+) = useTranslations\("(\w+)"\)/g)].map((m) => ({ name: m[1], ns: m[2], at: m.index }));
  const owner = (name, at) => names.filter((n) => n.name === name && n.at < at).pop()?.ns;
  for (const m of src.matchAll(/\b(\w+)(?:\.has)?\(\s*(?=["`]|[^()]{1,80}\?\s*["`])/g)) {
    const ns = owner(m[1], m.index);
    if (!ns) continue;
    // Reads the first argument, up to a comma or the closing bracket at the same depth.
    let i = m.index + m[0].length, depth = 0, quote = "", end = i;
    for (; end < src.length; end++) {
      const c = src[end];
      if (quote) { if (c === quote) quote = ""; continue; }
      if ("\"`".includes(c)) quote = c;
      else if ("([{".includes(c)) depth++;
      else if (")]}".includes(c)) { if (!depth) break; depth--; } else if (c === "," && !depth) break;
    }
    // The values a call passes must be the ones the message uses.
    const plain = /^"(\w+)"$/.exec(src.slice(i, end).replace(/ as never/g, "").trim());
    if (plain && base.has(`${ns}.${plain[1]}`)) {
      const need = [...args(parse(base.get(`${ns}.${plain[1]}`)))];
      const rest = src.slice(end, src.indexOf("\n", end));
      const passed = src[end] === "," ? rest : "";
      if (need.length && !passed) problems.push(`${file}: ${ns}.${plain[1]} needs {${need}}`);
      else if (/^,\s*\{/.test(passed)) for (const a of need) if (!new RegExp(`[{,]\\s*${a}\\b`).test(passed)) problems.push(`${file}: ${ns}.${plain[1]} needs {${a}}`);
    }
    const arg = src.slice(i, end).replace(/ as never/g, "");
    const branches = arg.includes("?") && !arg.startsWith("`") ? arg.slice(arg.indexOf("?") + 1) : arg;
    for (const s of branches.matchAll(/"([\w]+)"/g)) { const k = `${ns}.${s[1]}`; used.add(k); if (!base.has(k)) problems.push(`${file}: ${k} does not exist`); }
    for (const s of branches.matchAll(/`([^`]+)`/g)) {
      const re = new RegExp(`^${ns}\\.${s[1].replace(/\$\{[^}]+\}/g, "\\w+")}$`);
      patterns.push(re);
      if (![...base.keys()].some((k) => re.test(k))) problems.push(`${file}: nothing matches ${ns}.${s[1]}`);
    }
  }
}
const spare = [...base.keys()].filter((k) => !used.has(k) && !patterns.some((r) => r.test(k)) && !/^(errors|dimensions|kinds|money|scopes)\./.test(k));
if (process.argv.includes("--unused")) console.log(spare.join("\n"));
if (problems.length) { console.error([...new Set(problems)].join("\n")); process.exit(1); }
console.log(`${files.length} languages, ${base.size} messages each. No problems.`);
