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

export interface CheckpointDiff {
  from: string;
  to: string | null;
  branchChanged: boolean;
  commitChanged: boolean;
  changes: Array<{
    field: 'task' | 'decision' | 'issue' | 'failed' | 'next';
    removed: string[];
    added: string[];
  }>;
}

export interface ContextPortProject {
  diff(options: { from: string; to?: string }): CheckpointDiff;
  search(options?: { query?: string; limit?: number; related?: boolean }): CheckpointSummary[];
  resume(options?: {
    id?: string;
    maxTokens?: number;
    changesOnly?: boolean;
    map?: boolean;
    encoding?: 'o200k_base' | 'cl100k_base';
  }): string;
}

export declare function openProject(directory: string): Readonly<ContextPortProject>;
