/** The model layer, evaluator and notation of the DCB Playground, see vite.config.ts. */
declare module 'virtual:playground' {
  interface TagParameter {
    name: string;
    tagType: string;
  }
  export interface ProjectionDefinition {
    arguments?: { name: string }[];
    valueType: string;
    isList: boolean;
    initialValue?: unknown;
    [member: string]: unknown;
  }
  export interface TypeDefinition {
    isTag?: boolean;
    tagSchema?: string;
    schema?: { type?: string };
    /** Of a record. */
    properties?: { name: string }[];
  }
  interface ParsedSource {
    collections: {
      'custom-type-definition': Record<string, TypeDefinition>;
      'event-definition': Record<string, unknown>;
      'entity-definition': Record<string, unknown>;
      'projection-definition': Record<string, ProjectionDefinition>;
      'command-definition': Record<string, unknown>;
    };
    diagnostics: { severity: string; message: string; line: number }[];
  }
  export type Model = Record<string, unknown>;
  export interface StoredEvent {
    type: string;
    data: unknown;
    tags: string[];
  }
  export interface ResumableFold {
    query: { types: string[]; tags: string[] }[];
    start: unknown[];
    step(state: unknown[], event: StoredEvent): unknown[];
    value(state: unknown[]): unknown;
  }
  export class EvaluationError extends Error {}
  export function parseModelSource(text: string): ParsedSource;
  export function resumableFold(model: Model, projection: string, parameters: Record<string, string>): ResumableFold;
  export function projectionTagParams(projection: ProjectionDefinition): TagParameter[];
  export function scriptOf(projection: ProjectionDefinition): unknown;
  export const SOURCE_KEYWORDS: string[];
}
