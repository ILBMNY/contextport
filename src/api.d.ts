export interface CheckpointSummary {
  id?: string;
  savedAt: string;
  branch: string;
  commit?: string | null;
  task: string;
  match?: string;
  reason?: 'keyword' | 'related';
  matchedTerms?: string[];
  distance?: number;
}

export interface CheckpointDiff {
  from: string;
  to: string | null;
  branchChanged: boolean;
  commitChanged: boolean;
  revisions?: Array<{slot:number; reason:string}>;
  files?: Array<{path:string; kind:'new' | 'updated'}>;
  omitted?: number;
  changes: Array<{
    field: 'task' | 'decision' | 'issue' | 'failed' | 'next';
    removed: string[];
    added: string[];
  }>;
}

export interface HistoryFilters {
  near?: string;
  branch?: string;
  goal?: string;
  commit?: string;
  asOf?: string;
}

export interface TimelineEntry extends CheckpointSummary {
  offset: number;
  issue?: string;
  failed?: string;
  decision?: string;
  next?: string;
}

export interface ContextPortProject {
  diff(options: { from: string; to?: string; files?: boolean }): CheckpointDiff;
  timeline(options: {id:string; radius?:number; sameGoal?:boolean}): TimelineEntry[];
  search(options?: HistoryFilters & { query?: string; limit?: number; related?: boolean }): CheckpointSummary[];
  searchWithDocs(options: HistoryFilters & {
    query: string;
    documents: string[];
    limit?: number;
    related?: boolean;
  }): {checkpoints: CheckpointSummary[]; documents: Array<{path:string; line:number; text:string}>};
  resume(options?: HistoryFilters & {
    id?: string;
    maxTokens?: number;
    requirePass?: string;
    changesOnly?: boolean;
    map?: boolean;
    signatures?: boolean;
    symbol?: string;
    encoding?: 'o200k_base' | 'cl100k_base';
  }): string;
}

export declare function openProject(directory: string): Readonly<ContextPortProject>;
