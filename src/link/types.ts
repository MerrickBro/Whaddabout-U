// --== TYPES ==--
export interface MoodMessage {
  type: 'update';
  from: string;
  values: number[];
  ts: number;
}

export interface Link {
  readonly self: string;
  send(values: number[]): Promise<void>;
  onUpdate(handler: (msg: MoodMessage) => void): void;
}
