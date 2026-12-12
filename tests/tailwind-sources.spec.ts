import { globSync, readFileSync } from "node:fs"
import { dirname, resolve, sep } from "node:path"
import { expect, test } from "@playwright/test"

test("Tailwind scans the components imported by the site", async () => {
  const css = readFileSync("app/globals.css", "utf8")
  const sources = Array.from(css.matchAll(/@source ['"](\.\.\/components\/[^'"]+)['"]/g), (match) => match[1])
  const components = new Set(globSync(sources, { cwd: "app" }).map((file) => resolve("app", file)))
  const site = globSync(["app/**/*.{ts,tsx}", "hooks/**/*.ts", "lib/**/*.ts"])
  const ts = await import("typescript")

  // Transpile first so type-only references (like the toast hook) don't pull in styles.
  for (const fileName of [...site, ...components]) {
    const { outputText } = ts.transpileModule(readFileSync(fileName, "utf8"), {
      fileName,
      compilerOptions: { module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.ESNext },
    })
    for (const dependency of ts.preProcessFile(outputText).importedFiles) {
      const path = dependency.fileName
      if (!path.startsWith("@/") && !path.startsWith(".")) continue
      const base = path.startsWith("@/") ? resolve(path.slice(2)) : resolve(dirname(fileName), path)
      if (!base.startsWith(resolve("components") + sep)) continue
      const covered = [base, base + ".tsx", base + ".ts", resolve(base, "index.tsx")].some((name) => components.has(name))
      expect(covered, `Add ${path} from ${fileName} to the @source list in app/globals.css`).toBe(true)
    }
  }
})
