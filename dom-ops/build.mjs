// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { Protocol } from "@microsoft/webui";
import {
  build as buildWebuiProtocol,
  createRuntimeDefines,
} from "@microsoft/webui/build.js";
import { transform as transformSolid } from "@solidjs/compiler";
import { compileScript as compileVueScript, parse as parseVueSfc } from "@vue/compiler-sfc";
import { build as buildEsbuild } from "esbuild";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { compile as compileSvelte } from "svelte/compiler";
import { BUILTIN_FRAMEWORKS } from "./shared/contract.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..");
const requireFromHere = createRequire(import.meta.url);

export const DEFAULT_DIST_DIR = resolve(here, ".dist");

const BANNER = Object.freeze({
  js: "// Copyright (c) Microsoft Corporation.\n// Licensed under the MIT license.",
});

const INITIAL_WEBUI_STATE = Object.freeze({
  headerText: "DOM Ops Benchmark",
  parentTick: 0,
  urgentInput: "",
  rows: [],
  deepNodes: [],
  richOpen: false,
  richItems: [],
});

function standardShellHtml(title) {
  return [
    "<!-- Copyright (c) Microsoft Corporation. -->",
    "<!-- Licensed under the MIT license. -->",
    "<!DOCTYPE html>",
    '<html lang="en">',
    "<head>",
    '  <meta charset="UTF-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0">',
    `  <title>DOM Ops Benchmark - ${title}</title>`,
    '  <link rel="stylesheet" href="/styles.css">',
    "</head>",
    "<body>",
    '  <div id="bench-root"></div>',
    '  <script type="module" src="./app.js"></script>',
    "</body>",
    "</html>",
    "",
  ].join("\n");
}

function readPackageVersion(packageName, baseRequire = requireFromHere) {
  if (!packageName) return null;
  try {
    const pkgPath = baseRequire.resolve(`${packageName}/package.json`);
    const pkg = baseRequire(pkgPath);
    return typeof pkg.version === "string" ? pkg.version : null;
  } catch {
    return null;
  }
}

function readGitShortSha(directory) {
  try {
    const sha = execFileSync("git", ["rev-parse", "--short=12", "HEAD"], {
      cwd: directory,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return sha.length > 0 ? sha : null;
  } catch {
    return null;
  }
}

export function resolveReactOverridePackagesRoot(inputDir) {
  const absDir = resolve(inputDir);
  if (!existsSync(absDir)) {
    throw new Error(`React override directory does not exist: ${absDir}`);
  }
  const candidates = [
    absDir,
    resolve(absDir, "node_modules"),
    resolve(absDir, "build", "node_modules"),
    resolve(absDir, "build", "oss-experimental"),
  ];
  for (const candidate of candidates) {
    if (
      existsSync(resolve(candidate, "react", "package.json"))
      && existsSync(resolve(candidate, "react-dom", "package.json"))
    ) {
      return candidate;
    }
  }
  throw new Error(
    `Could not find 'react/package.json' and 'react-dom/package.json' under '${absDir}' `
      + `(checked direct, node_modules, build/node_modules, build/oss-experimental)`,
  );
}

function reactOverridePlugin(packagesRoot) {
  const reactRequire = createRequire(
    resolve(packagesRoot, "react", "package.json"),
  );
  const reactDomRequire = createRequire(
    resolve(packagesRoot, "react-dom", "package.json"),
  );
  const exactTargets = new Set(["react", "react-dom", "scheduler"]);
  const prefixTargets = ["react/", "react-dom/", "scheduler/"];

  function matchesTarget(specifier) {
    if (exactTargets.has(specifier)) return true;
    return prefixTargets.some((prefix) => specifier.startsWith(prefix));
  }

  return {
    name: "dom-ops-react-override",
    setup(build) {
      build.onResolve({ filter: /^(?:react(?:-dom)?|scheduler)(?:\/.*)?$/ }, (args) => {
        if (!matchesTarget(args.path)) return null;
        const resolvers = [
          () => reactRequire.resolve(args.path, { paths: [packagesRoot] }),
          () => reactDomRequire.resolve(args.path),
          ...(args.resolveDir
            ? [() => createRequire(resolve(args.resolveDir, "package.json")).resolve(args.path)]
            : []),
        ];
        for (const attempt of resolvers) {
          try {
            return { path: attempt() };
          } catch {
            // Try next resolution root
          }
        }
        const [pkgName, ...rest] = args.path.split("/");
        const subpath = rest.length === 0 ? "index.js" : `${rest.join("/")}.js`;
        const fallback = resolve(packagesRoot, pkgName, subpath);
        if (existsSync(fallback)) {
          return { path: fallback };
        }
        throw new Error(
          `Failed to resolve '${args.path}' from React override root '${packagesRoot}'`,
        );
      });
    },
  };
}

function solidPlugin() {
  return {
    name: "dom-ops-solid",
    setup(build) {
      build.onLoad({ filter: /\.jsx$/ }, async (args) => {
        const source = await readFile(args.path, "utf8");
        const { code } = transformSolid(source, {
          filename: args.path,
          generate: "dom",
          hydratable: false,
        });
        return { contents: code, loader: "js", resolveDir: dirname(args.path) };
      });
    },
  };
}

function vueSfcPlugin() {
  return {
    name: "dom-ops-vue-sfc",
    setup(build) {
      build.onLoad({ filter: /\.vue$/ }, async (args) => {
        const source = await readFile(args.path, "utf8");
        const { descriptor, errors } = parseVueSfc(source, {
          filename: args.path,
        });
        if (errors.length > 0) {
          throw new Error(
            `Vue SFC parse error in ${args.path}: ${
              errors.map((err) => err.message).join("; ")
            }`,
          );
        }
        const id = createHash("sha256")
          .update(relative(here, args.path).replaceAll("\\", "/"))
          .digest("hex")
          .slice(0, 8);
        const compiled = compileVueScript(descriptor, {
          id,
          inlineTemplate: true,
          isProd: true,
          templateOptions: {
            ssr: false,
          },
        });
        return {
          contents: compiled.content,
          loader: "js",
          resolveDir: dirname(args.path),
        };
      });
    },
  };
}

function sveltePlugin() {
  return {
    name: "dom-ops-svelte",
    setup(build) {
      build.onLoad({ filter: /\.svelte$/ }, async (args) => {
        const source = await readFile(args.path, "utf8");
        const { js } = compileSvelte(source, {
          dev: false,
          filename: args.path,
          generate: "client",
          runes: true,
        });
        return {
          contents: js.code,
          loader: "js",
          resolveDir: dirname(args.path),
        };
      });
    },
  };
}

async function buildWebuiApp({ distDir, dom, id, stylesCss }) {
  const outDir = resolve(distDir, id);
  const stagingDir = resolve(distDir, `_staging_${id}`);
  await rm(stagingDir, { force: true, recursive: true });
  await rm(outDir, { force: true, recursive: true });
  await mkdir(outDir, { recursive: true });
  await cp(resolve(here, "apps", "webui-light", "src"), stagingDir, {
    recursive: true,
  });

  if (dom === "shadow") {
    const shadowCss = `:host {\n  display: block;\n}\n\n${stylesCss}`;
    await writeFile(
      resolve(stagingDir, "bench-app", "bench-app.css"),
      shadowCss,
      "utf8",
    );
  }

  const built = buildWebuiProtocol({
    appDir: stagingDir,
    css: "style",
    dom,
    entry: "index.html",
    minify: true,
    plugin: "webui",
  });
  if (!built.jsClientFiles || !built.jsClientEntry) {
    throw new Error("buildWebuiProtocol({ plugin: 'webui' }) did not return AOT client files");
  }
  for (const [relativePath, content] of Object.entries(built.jsClientFiles)) {
    const destination = resolve(stagingDir, relativePath);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, content, "utf8");
  }
  const clientModulePath = resolve(stagingDir, built.jsClientEntry);

  const protocol = new Protocol(built.protocol, { plugin: "webui" });
  const renderedHtml = protocol
    .render(INITIAL_WEBUI_STATE, { requestPath: "/" })
    .toString("utf8");
  await writeFile(resolve(outDir, "index.html"), renderedHtml, "utf8");

  const appDir = resolve(here, "apps", dom === "shadow" ? "webui-shadow" : "webui-light");
  const esbuildResult = await buildEsbuild({
    banner: BANNER,
    bundle: true,
    conditions: ["browser"],
    define: {
      ...createRuntimeDefines(built),
      "process.env.NODE_ENV": '"production"',
    },
    stdin: {
      contents: [
        `import { registerAotClient } from ${JSON.stringify(clientModulePath)};`,
        `import { startBenchRuntime } from "./entry.ts";`,
        "startBenchRuntime(registerAotClient);",
      ].join("\n"),
      loader: "ts",
      resolveDir: appDir,
      sourcefile: "dom-ops-webui-entry.ts",
    },
    format: "esm",
    legalComments: "none",
    metafile: true,
    minify: true,
    outfile: resolve(outDir, "app.js"),
    platform: "browser",
    target: "chrome120",
  });

  await rm(stagingDir, { force: true, recursive: true });
  const jsBytes = Object.values(esbuildResult.metafile.outputs).reduce(
    (sum, output) => sum + output.bytes,
    0,
  );
  return {
    bundleBytes: jsBytes,
    version: readPackageVersion("@microsoft/webui"),
  };
}

async function buildStandardApp({ distDir, framework }) {
  const outDir = resolve(distDir, framework.id);
  await rm(outDir, { force: true, recursive: true });
  await mkdir(outDir, { recursive: true });
  await writeFile(
    resolve(outDir, "index.html"),
    standardShellHtml(framework.label),
    "utf8",
  );

  const common = {
    banner: BANNER,
    bundle: true,
    conditions: ["browser"],
    define: {
      "process.env.NODE_ENV": '"production"',
    },
    format: "esm",
    legalComments: "none",
    metafile: true,
    minify: true,
    outfile: resolve(outDir, "app.js"),
    platform: "browser",
    target: "chrome120",
  };

  let esbuildOptions;
  let version = readPackageVersion(framework.packageName);
  let overrideMeta = null;

  if (framework.overrideDir) {
    const packagesRoot = resolveReactOverridePackagesRoot(framework.overrideDir);
    const overrideRequire = createRequire(
      resolve(packagesRoot, "react", "package.json"),
    );
    version = readPackageVersion("react", overrideRequire);
    overrideMeta = {
      packagesRoot,
      gitSha: readGitShortSha(framework.overrideDir),
      memoRows: Boolean(framework.memoRows),
    };
    esbuildOptions = {
      ...common,
      define: {
        ...common.define,
        __DOM_OPS_FRAMEWORK_ID__: JSON.stringify(framework.id),
        __DOM_OPS_REACT_MEMO_ROWS__: String(Boolean(framework.memoRows)),
      },
      entryPoints: [resolve(here, "apps", "react", "entry.jsx")],
      jsx: "automatic",
      jsxImportSource: "react",
      plugins: [reactOverridePlugin(packagesRoot)],
    };
  } else if (framework.id === "react" || framework.id === "react-memo") {
    esbuildOptions = {
      ...common,
      define: {
        ...common.define,
        __DOM_OPS_FRAMEWORK_ID__: JSON.stringify(framework.id),
        __DOM_OPS_REACT_MEMO_ROWS__: String(framework.id === "react-memo"),
      },
      entryPoints: [resolve(here, "apps", "react", "entry.jsx")],
      jsx: "automatic",
      jsxImportSource: "react",
    };
  } else if (framework.id === "preact") {
    esbuildOptions = {
      ...common,
      entryPoints: [resolve(here, "apps", "preact", "entry.jsx")],
      jsx: "automatic",
      jsxImportSource: "preact",
    };
  } else if (framework.id === "vue") {
    esbuildOptions = {
      ...common,
      define: {
        ...common.define,
        __VUE_OPTIONS_API__: "false",
        __VUE_PROD_DEVTOOLS__: "false",
        __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: "false",
      },
      entryPoints: [resolve(here, "apps", "vue", "entry.mjs")],
      plugins: [vueSfcPlugin()],
    };
  } else if (framework.id === "solid") {
    esbuildOptions = {
      ...common,
      entryPoints: [resolve(here, "apps", "solid", "entry.jsx")],
      plugins: [solidPlugin()],
    };
  } else if (framework.id === "svelte") {
    esbuildOptions = {
      ...common,
      entryPoints: [resolve(here, "apps", "svelte", "entry.mjs")],
      plugins: [sveltePlugin()],
    };
  } else if (framework.id === "vanilla") {
    esbuildOptions = {
      ...common,
      entryPoints: [resolve(here, "apps", "vanilla", "entry.mjs")],
    };
  } else {
    throw new Error(`Unsupported framework '${framework.id}'`);
  }

  const result = await buildEsbuild(esbuildOptions);
  const bundleBytes = Object.values(result.metafile.outputs).reduce(
    (sum, output) => sum + output.bytes,
    0,
  );
  return {
    bundleBytes,
    override: overrideMeta,
    version,
  };
}

export function resolveFrameworkSpecs(frameworkIds, reactOverrides = []) {
  const builtinById = new Map(BUILTIN_FRAMEWORKS.map((fw) => [fw.id, fw]));
  const overrideSpecs = reactOverrides.map(({ id, dir, memoRows = false }) => {
    if (builtinById.has(id)) {
      throw new RangeError(
        `--react-override label '${id}' collides with built-in framework ID`,
      );
    }
    return Object.freeze({
      id,
      label: `React [${id}]`,
      packageName: "react",
      overrideDir: resolve(dir),
      memoRows: Boolean(memoRows),
      concurrencyModel: "concurrent-startTransition",
    });
  });

  const overrideById = new Map(overrideSpecs.map((fw) => [fw.id, fw]));
  const specs = [];
  const seen = new Set();

  for (const id of frameworkIds) {
    if (seen.has(id)) continue;
    const spec = builtinById.get(id) ?? overrideById.get(id);
    if (!spec) {
      throw new RangeError(
        `Unknown framework '${id}'. Available built-ins: ${
          BUILTIN_FRAMEWORKS.map((fw) => fw.id).join(", ")
        }`,
      );
    }
    seen.add(id);
    specs.push(spec);
  }

  // Always include specified overrides even if caller didn't repeat their IDs in --frameworks
  for (const spec of overrideSpecs) {
    if (!seen.has(spec.id)) {
      seen.add(spec.id);
      specs.push(spec);
    }
  }

  return Object.freeze(specs);
}

export async function buildDomOpsApps(
  frameworkSpecs,
  { distDir = DEFAULT_DIST_DIR } = {},
) {
  await mkdir(distDir, { recursive: true });
  const stylesCss = await readFile(resolve(here, "shared", "styles.css"), "utf8");
  await writeFile(resolve(distDir, "styles.css"), stylesCss, "utf8");

  const artifacts = {};
  for (const framework of frameworkSpecs) {
    if (framework.id === "webui-light" || framework.id === "webui-shadow") {
      artifacts[framework.id] = await buildWebuiApp({
        distDir,
        dom: framework.id === "webui-shadow" ? "shadow" : "light",
        id: framework.id,
        stylesCss,
      });
    } else {
      artifacts[framework.id] = await buildStandardApp({
        distDir,
        framework,
      });
    }
  }

  return Object.freeze({
    artifacts,
    distDir,
    repoRoot,
  });
}
