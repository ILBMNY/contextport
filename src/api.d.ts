export interface CheckpointSummary {
  id?: string;
  savedAt: string;
  branch: string;
  commit?: string | null;
  task: string;
  match?: string;
}

export interface ContextPortProject {
  search(options?: { query?: string; limit?: number }): CheckpointSummary[];
  resume(options?: { id?: string; maxTokens?: number; changesOnly?: boolean }): string;
}

export declare function openProject(directory: string): Readonly<ContextPortProject>;
