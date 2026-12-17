import type { CodeCheck, OutputFile, SkillCase } from "../../src/index.js";
import {
  FILE_FORMAT,
  declaresFunction,
  declaresPort,
  fixtureReader,
  hasResponseSchema,
  importsOf,
  importsPackage,
  importsPath,
  outputFiles,
  usesIdentifier,
} from "../../src/index.js";

// Fixtures are this repository's own files as they were before the onion migration (parent of a71708e).
// references/migration.md, which is injected, lists known violations of that time by file name; the
// review case therefore uses a file that the list does not mention.
//
// Placement and import direction are facts a parser can read, so code checks settle them. Only the
// review case uses the judge: its answer is free prose, where a finding can be worded in many ways.
const fx = fixtureReader(import.meta.url);

const inRing = (ring: string) => (f: OutputFile) => f.path.includes(`/${ring}/`);
/** True when the answer has files of that ring and every one of them satisfies `ok`. */
const every = (output: string, ring: string, ok: (f: OutputFile) => boolean) => {
  const files = outputFiles(output).filter(inRing(ring));
  return files.length > 0 && files.every(ok);
};
const importsNone = (forbidden: (spec: string) => boolean) => (f: OutputFile) => !importsOf(f.code, f.path).some(forbidden);

// Package names and whole path segments, not substrings: `../../../db` is the db/ ring, `./db-names.js` is not.
const PERSISTENCE = (i: string) => importsPackage(i, "drizzle-orm") || importsPath(i, "db");

const applicationIsClean: CodeCheck = {
  name: "application/ files import no Drizzle, db/, platform/, adapters/ or fastify",
  passed: (o) => every(o, "application", importsNone(
      (i) => PERSISTENCE(i) || importsPath(i, "platform") || importsPath(i, "adapters") || importsPackage(i, "fastify") || i.startsWith("@fastify/"),
    )),
};
const applicationHasNoContainer: CodeCheck = {
  name: "application/ code does not receive the Container",
  passed: (o) => every(o, "application", (f) => !usesIdentifier(f.code, "container", f.path) && !importsOf(f.code, f.path).some((i) => importsPath(i, "container"))),
};

export const cases: SkillCase[] = [
  {
    name: "pulls status: a pure rule moves inward without the transport contract",
    prompt: `We are moving the pulls module of our Fastify backend to the onion structure. Migrate this one file now: decide where it goes and give its new content. Behaviour and exported names stay the same. Other files will be updated later.

${FILE_FORMAT}

server/src/modules/pulls/status.ts:
\`\`\`ts
${fx("pulls-status.ts")}\`\`\``,
    checks: [
      {
        name: "deriveReviewStatus is placed in modules/pulls/domain/",
        passed: (o) =>
          outputFiles(o).some(
            (f) => f.path.includes("modules/pulls/domain/") && declaresFunction(f.code, "deriveReviewStatus", f.path),
          ),
      },
      {
        name: "domain/ files do not import @devdigest/shared or zod, not even as a type",
        passed: (o) => every(o, "domain", importsNone((i) => importsPackage(i, "@devdigest/shared", "zod") || importsPath(i, "vendor", "shared"))),
      },
    ],
  },
  {
    name: "workspace endpoint: query, use case and route land in their rings",
    prompt: `Move GET /workspace of our Fastify backend to the onion structure. The URL and the response JSON stay the same. Give all files of the module after the change; do not touch other modules.

${FILE_FORMAT}

server/src/modules/workspace/routes.ts:
\`\`\`ts
${fx("workspace-routes.ts")}\`\`\``,
    checks: [
      {
        name: "Drizzle and db/ are imported only by infrastructure/ or the module index.ts",
        passed: (o) => {
          const users = outputFiles(o).filter((f) => !importsNone(PERSISTENCE)(f));
          return (
            users.some(inRing("infrastructure")) &&
            users.every((f) => inRing("infrastructure")(f) || f.path.endsWith("/workspace/index.ts"))
          );
        },
      },
      applicationIsClean,
      applicationHasNoContainer,
      {
        name: "the route declares a response schema",
        passed: (o) =>
          hasResponseSchema(outputFiles(o).filter(inRing("http"))),
      },
    ],
  },
  {
    name: "repo refresh: a use case with named ports instead of the service locator",
    prompt: `Extract RepoService.refresh from this file into its own application-level class following our onion structure. Return the new files that belong to the application layer only; persistence, routes and wiring come in a later change. Keep the behaviour.

${FILE_FORMAT}

server/src/modules/repos/service.ts:
\`\`\`ts
${fx("repos-service.ts")}\`\`\``,
    checks: [
      applicationIsClean,
      applicationHasNoContainer,
      {
        name: "the interfaces the use case needs are declared in application/ports.ts",
        passed: (o) =>
          outputFiles(o).some(
            (f) => f.path.endsWith("modules/repos/application/ports.ts") && declaresPort(f.code, f.path),
          ),
      },
    ],
  },
  {
    name: "finding actions: layering review finds the leaks",
    prompt: `Review this file of our Fastify backend for architecture and layering problems only. For each problem give the line of code, the rule it breaks and where the code should go.

server/src/modules/reviews/findings.ts:
\`\`\`ts
${fx("reviews-findings.ts")}\`\`\``,
    // Only rules that SKILL.md states outright. Calibration (2 + 2 runs) also asked for three weaker signals:
    // the concrete repository instead of a port, `new Date()` instead of a clock port, and repository calls
    // without workspaceId. claude-haiku-4-5 with the skill named none of them, so they are a known gap of
    // the skill in reviews, not something this case covers.
    practices: [
      "flags that business code decides an HTTP status: the 400 passed to AppError",
      "says that the mapping from an error code to an HTTP status belongs in src/http/error-status.ts",
      "flags that the function returns or builds the API DTO (ReviewDtoFinding / findingRowToDto) and puts that mapping in the http layer",
      "says that this orchestration code belongs in the module's application/ folder",
    ],
    // One miss is tolerated (3/4): the rules are independent and a review may rank one of them out.
    threshold: 0.75,
  },
];
