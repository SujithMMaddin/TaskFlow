export type WoodlandMood = 'curious'|'focused'|'content'|'sad'|'excited';
export type WoodlandPhase = 'ready'|'active'|'clear';
export type JourneyStage = 'departure'|'travelling'|'arrival'|'rest';
export type WorldTheme = 'light'|'dark';
export type WorldAccent = 'sage'|'teal'|'blue';
export const JOURNEY_LOCATIONS:Record<JourneyStage,string>={departure:'Fernwood Camp',travelling:'Silverwater Crossing',arrival:'Sunspire Heights',rest:'Moonfern Glade'};
export interface WoodlandState {
 chapter: number;
 phase: WoodlandPhase;
 stage: JourneyStage;
 theme: WorldTheme;
 accent: WorldAccent;
 mood: WoodlandMood;
 revision: number;
 delta: number;
 greet: number;
 compact: boolean;
}
