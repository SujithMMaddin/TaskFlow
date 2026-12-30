export type WoodlandMood = 'curious'|'focused'|'content'|'sad'|'excited';
export type WoodlandPhase = 'ready'|'active'|'clear';
export interface WoodlandState {
 chapter: number;
 phase: WoodlandPhase;
 mood: WoodlandMood;
 revision: number;
 delta: number;
 greet: number;
 compact: boolean;
}
