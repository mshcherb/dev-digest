import type { ManifestSerializer, WorkflowValidator } from '../application/ports.js';
import { serializeAgentManifestYaml } from './manifest-yaml.js';
import { assertWorkflowValid } from './workflow-yaml.js';

/** Adapters of the existing YAML helpers to the application ports. */
export const yamlManifestSerializer: ManifestSerializer = { yaml: serializeAgentManifestYaml };
export const yamlWorkflowValidator: WorkflowValidator = { assertValid: assertWorkflowValid };
