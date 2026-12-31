export interface CheckpointSummary {
  id?: string;
  savedAt: string;
  branch: string;
  commit?: string | null;
  task: string;
  match?: string;
  reason?: 'keyword' | 'related';
  matchedTerms?: string[];
}

export interface ContextPortProject {
  search(options?: { query?: string; limit?: number; related?: boolean }): CheckpointSummary[];
  resume(options?: { id?: string; maxTokens?: number; changesOnly?: boolean; map?: boolean }): string;
}

export declare function openProject(directory: string): Readonly<ContextPortProject>;
