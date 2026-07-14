export type ThemeId = 'cosmic-dark' | 'cosmic-light' | 'high-contrast';
export type MotionPreference = 'system' | 'reduce' | 'allow';
export type RailMode = 'auto' | 'expanded' | 'compact';

export interface RouteReference {
  destination: string;
  params: Record<string, string>;
}

export interface SettingsV2 {
  schema: 'sortilune.settings';
  schema_version: 2;
  route: RouteReference;
  navigation?: {
    rail_mode: RailMode;
  };
  theme: ThemeId;
  entropy: {
    preferred_source: string;
    enabled_sources: Record<string, boolean>;
  };
  visual: {
    starfield: boolean;
    reduce_motion: MotionPreference;
  };
  archive?: {
    search_diary_body: boolean;
    on_this_day: boolean;
  };
  chambers: {
    last_used_deck: 'tarot' | 'i-ching' | 'runes' | 'cosmic';
  };
}
