// New for this repo (no upstream file): plain domain types, so domain/ never imports @devdigest/shared.
// Shapes mirror CiFile, AgentManifest and RepoRef from the shared contracts.

/** One generated file of the export (mirror of the shared `CiFile`). */
export interface GeneratedFile {
  path: string;
  contents: string;
  editable: boolean;
}

/** Owner and name of a GitHub repository. */
export interface RepoRef {
  owner: string;
  name: string;
}

/** Plain mirror of the agent manifest fields; the infrastructure serializer validates it with the shared schema. */
export interface ManifestFields {
  name: string;
  slug: string;
  version: number;
  provider: string;
  model: string;
  system_prompt: string;
  skills: string[];
  strategy: 'single-pass';
  ci_fail_on: string;
}

/** The subset of an agent needed to build a manifest. */
export interface ManifestAgentSource {
  name: string;
  provider: string;
  model: string;
  system_prompt: string;
  strategy: string;
  ci_fail_on: string;
}
