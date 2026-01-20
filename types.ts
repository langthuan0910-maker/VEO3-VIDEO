
export interface VideoTask {
  id: number;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  progress: number;
  videoUrl?: string;
  blob?: Blob;
  error?: string;
}

export interface PromptResult {
  id: string;
  prompt: string;
  tasks: VideoTask[];
  status: 'idle' | 'processing' | 'completed' | 'failed';
}

export interface AppState {
  results: PromptResult[];
  isBatchProcessing: boolean;
  apiKeySelected: boolean;
}
