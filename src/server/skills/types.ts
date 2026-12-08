import type { MoodType, RiskLevel, UserRole, ChatSituationCategory } from '../../types/index.js';

export type SkillId =
  | 'risk-alert'
  | 'emotion-calming'
  | 'emotion-guidance'
  | 'problem-solving'
  | 'emotion-tracking'
  | 'care-report';

export interface SkillSections {
  overview: string;
  whenToUse: string;
  executionRules: string;
  workflow: string;
  testExamples: string;
}

export interface SkillDefinition {
  id: SkillId;
  name: string;
  title: string;
  priority: number;
  roleAccess: UserRole[];
  collaboratesWith: SkillId[];
  triggers: string[];
  version: string;
  filePath: string;
  relativePath: string;
  source: 'filesystem' | 'bundled';
  rawMarkdown: string;
  sections: SkillSections;
  runtimePrompt: string;
}

export interface SkillSessionTurnLite {
  sender: 'student' | 'ai';
  text: string;
  modelDetectedEmotion?: MoodType;
  situationCategory?: ChatSituationCategory;
  riskLevel?: RiskLevel;
  aiStatus?: 'gemini' | 'error_notice' | 'safety_fallback';
  createdAt?: string;
  createdAtMs?: number;
}

export interface SkillSelectionContext {
  mode: 'student_chat' | 'teacher_care_report';
  callerRole: UserRole;
  message?: string;
  selfReportedMood?: MoodType;
  priorMessages?: SkillSessionTurnLite[];
  priorHighRiskActive?: boolean;
  hasResolvedAlerts?: boolean;
  openAlertsCount?: number;
  immediateRiskMatch?: boolean;
}

export interface RiskPreScreenResult {
  executedFirst: true;
  status: 'critical_or_active_risk' | 'resolved_boundary_standby' | 'normal_monitoring';
  immediateRiskMatch: boolean;
  acuteEmergencyMatch: boolean;
  priorHighRiskActive: boolean;
  hasResolvedBoundary: boolean;
  contradictionRiskSuspected: boolean;
  reason: string;
}

export interface SkillActivationEntry {
  id: SkillId;
  title: string;
  priority: number;
  mode: 'primary' | 'collaborative' | 'background_gate';
  reason: string;
}

export interface SkillSelectionResult {
  mode: 'student_chat' | 'teacher_care_report';
  riskPreScreen: RiskPreScreenResult;
  selectedSkills: SkillActivationEntry[];
  skillIds: SkillId[];
  loadedDefinitions: SkillDefinition[];
  collaborativeInstruction: string;
}
