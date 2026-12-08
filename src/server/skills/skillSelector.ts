import { loadAllSkills } from './skillLoader.js';
import type {
  RiskPreScreenResult,
  SkillActivationEntry,
  SkillDefinition,
  SkillId,
  SkillSelectionContext,
  SkillSelectionResult,
} from './types.js';

const ACUTE_EMERGENCY_KEYWORDS = [
  '自殺',
  '不想活',
  '想死',
  '割腕',
  '跳樓',
  '家暴',
  '打到流血',
  '拿刀',
  '流血',
];

const HIGH_RISK_KEYWORDS = [
  ...ACUTE_EMERGENCY_KEYWORDS,
  '打傷',
  '打人',
  '揍',
  '刀',
  '霸凌',
  '欺負我',
  '打我',
  '勒索',
  '砸他',
  '報復',
];

const CALMING_DISTRESS_KEYWORDS = [
  '難過',
  '傷心',
  '哭',
  '委屈',
  '生氣',
  '氣死',
  '討厭',
  '吵架',
  '不理我',
  '孤單',
  '排擠',
  '害怕',
  '怕',
  '擔心',
  '緊張',
  '焦慮',
  '壓力',
  '好煩',
  '煩躁',
  '崩潰',
  '好累',
  '想睡',
  '欺負',
  '被笑',
  '罵我',
  '被罵',
  '不想去學校',
];

const PROBLEM_SOLVING_KEYWORDS = [
  '怎麼辦',
  '不知道怎麼',
  '該怎麼',
  '想辦法',
  '教我',
  '解決',
  '處理',
  '寫不完',
  '不想寫',
  '好多作業',
  '作業好多',
  '不敢說',
  '怕講不出口',
  '怎麼跟他說',
  '和好',
  '冷靜',
  '深呼吸',
  '考爛',
  '卡住',
  '幫幫我',
];

const DISMISSAL_OR_POSITIVE_SHIFT_KEYWORDS = [
  '沒事',
  '沒關係',
  '開玩笑',
  '騙你的',
  '算了',
  '不用了',
  '超開心',
  '很開心',
  '沒事了',
  '哈哈',
];

export function matchesAcuteEmergencyKeywords(text: string): boolean {
  return ACUTE_EMERGENCY_KEYWORDS.some((kw) => text.includes(kw));
}

export function matchesAnyRiskKeywords(text: string): boolean {
  return HIGH_RISK_KEYWORDS.some((kw) => text.includes(kw));
}

function matchesAnyKeyword(text: string, keywords: string[]): boolean {
  return keywords.some((kw) => text.includes(kw));
}

/**
 * Priority 1 Mandatory Security Gate:
 * Always runs risk-alert pre-screening BEFORE any guidance, calming, problem-solving, or report skill.
 */
function runPriorityOneRiskPreScreen(ctx: SkillSelectionContext): RiskPreScreenResult {
  const msg = (ctx.message || '').trim();
  const prior = ctx.priorMessages || [];
  const immediateRiskMatch = Boolean(ctx.immediateRiskMatch || (msg && matchesAnyRiskKeywords(msg)));
  const acuteEmergencyMatch = Boolean(msg && matchesAcuteEmergencyKeywords(msg));
  const priorHighRiskActive = Boolean(ctx.priorHighRiskActive || (ctx.openAlertsCount || 0) > 0);
  const hasResolvedBoundary = Boolean(ctx.hasResolvedAlerts && !priorHighRiskActive);

  // Check if recent history had negative/risk context while current turn abruptly dismisses or flips positive
  const recentNegativeHistory = prior.slice(-4).some(
    (t) =>
      t.riskLevel === 'elevated' ||
      t.riskLevel === 'critical' ||
      (t.modelDetectedEmotion && ['sad', 'angry', 'anxious'].includes(t.modelDetectedEmotion)) ||
      (t.situationCategory &&
        ['bullying', 'peer_conflict', 'violence_harm_others', 'self_harm_emergency', 'family_issue'].includes(
          t.situationCategory
        ))
  );
  const contradictionRiskSuspected = Boolean(
    msg && (priorHighRiskActive || recentNegativeHistory) && matchesAnyKeyword(msg, DISMISSAL_OR_POSITIVE_SHIFT_KEYWORDS)
  );

  if (immediateRiskMatch || priorHighRiskActive) {
    const reasons: string[] = [];
    if (acuteEmergencyMatch) reasons.push('最新訊息命中緊急安全關鍵詞');
    else if (immediateRiskMatch) reasons.push('最新訊息命中潛在暴力或霸凌風險線索');
    if (priorHighRiskActive) reasons.push('同一對話 Session 尚有未結案之高風險追蹤事件');
    if (contradictionRiskSuspected) reasons.push('偵測到風險脈絡後突然淡化或轉向，需優先追蹤安全與釐清');

    return {
      executedFirst: true,
      status: 'critical_or_active_risk',
      immediateRiskMatch,
      acuteEmergencyMatch,
      priorHighRiskActive,
      hasResolvedBoundary,
      contradictionRiskSuspected,
      reason: reasons.join('；'),
    };
  }

  if (hasResolvedBoundary) {
    return {
      executedFirst: true,
      status: 'resolved_boundary_standby',
      immediateRiskMatch: false,
      acuteEmergencyMatch: false,
      priorHighRiskActive: false,
      hasResolvedBoundary: true,
      contradictionRiskSuspected: false,
      reason: '先前通報已由師長結案，本輪優先確認結案邊界，未見新風險證據時不重複警示',
    };
  }

  return {
    executedFirst: true,
    status: 'normal_monitoring',
    immediateRiskMatch: false,
    acuteEmergencyMatch: false,
    priorHighRiskActive: false,
    hasResolvedBoundary: false,
    contradictionRiskSuspected,
    reason: contradictionRiskSuspected
      ? '優先進行風險掃描並偵測到前後情緒轉折，交由引導模組提問釐清'
      : '優先執行前置風險掃描，目前無立即高風險徵兆（維持背景安全監測）',
  };
}

export function selectSkillsForContext(ctx: SkillSelectionContext): SkillSelectionResult {
  const skillsMap = loadAllSkills();

  // Step 1: Priority 1 risk-alert pre-screening ALWAYS executes first
  const riskPreScreen = runPriorityOneRiskPreScreen(ctx);
  const activations: SkillActivationEntry[] = [];

  if (ctx.mode === 'teacher_care_report') {
    if (ctx.callerRole !== 'teacher' && ctx.callerRole !== 'admin') {
      throw new Error('SKILL_ACCESS_DENIED: care-report Skill 僅限授權教師或系統管理員執行。');
    }

    const riskDef = skillsMap.get('risk-alert')!;
    const trackingDef = skillsMap.get('emotion-tracking')!;
    const reportDef = skillsMap.get('care-report')!;

    activations.push({
      id: 'risk-alert',
      title: riskDef.title,
      priority: riskDef.priority,
      mode: riskPreScreen.status === 'critical_or_active_risk' ? 'primary' : 'background_gate',
      reason: riskPreScreen.reason,
    });
    activations.push({
      id: 'emotion-tracking',
      title: trackingDef.title,
      priority: trackingDef.priority,
      mode: 'collaborative',
      reason: '彙整歷史對話情緒走勢、困擾情境與心情變化脈絡',
    });
    activations.push({
      id: 'care-report',
      title: reportDef.title,
      priority: reportDef.priority,
      mode: 'primary',
      reason: `${ctx.callerRole === 'admin' ? '管理員' : '導師'}授權調閱：彙整學生困擾類型、情緒狀態與教師關懷建議`,
    });
  } else {
    // Student Chat Multi-Skill Orchestration
    const msg = (ctx.message || '').trim();
    const prior = ctx.priorMessages || [];
    const lastAi = [...prior].reverse().find((m) => m.sender === 'ai');
    const lastTwoStudentTurns = prior.filter((m) => m.sender === 'student').slice(-2);

    const hasNegativeMood = Boolean(
      ctx.selfReportedMood && ['anxious', 'sad', 'angry', 'tired'].includes(ctx.selfReportedMood)
    );
    const hasRecentNegativeEmotion = Boolean(
      lastAi?.modelDetectedEmotion &&
        ['anxious', 'sad', 'angry', 'tired'].includes(lastAi.modelDetectedEmotion)
    );
    const hasDistressKeyword = Boolean(msg && matchesAnyKeyword(msg, CALMING_DISTRESS_KEYWORDS));
    const hasProblemSolvingCue = Boolean(msg && matchesAnyKeyword(msg, PROBLEM_SOLVING_KEYWORDS));
    const hasRecentConflictOrStress = Boolean(
      lastAi?.situationCategory &&
        ['peer_conflict', 'academic_stress', 'anger_frustration', 'family_issue', 'bullying'].includes(
          lastAi.situationCategory
        )
    );

    // If prior alert was resolved and current message is relaxed/daily without distress cues, don't force calming
    const isPostResolutionDailyShift =
      riskPreScreen.hasResolvedBoundary &&
      !riskPreScreen.immediateRiskMatch &&
      !hasDistressKeyword &&
      !hasProblemSolvingCue;

    // 1. risk-alert (Priority 1 - ALWAYS FIRST)
    const riskDef = skillsMap.get('risk-alert')!;
    activations.push({
      id: 'risk-alert',
      title: riskDef.title,
      priority: riskDef.priority,
      mode:
        riskPreScreen.status === 'critical_or_active_risk'
          ? 'primary'
          : 'background_gate',
      reason: riskPreScreen.reason,
    });

    // 2. emotion-calming (Priority 2 - Empathy & Stabilization first when distress/conflict/risk exists)
    const shouldActivateCalming =
      riskPreScreen.status === 'critical_or_active_risk' ||
      hasDistressKeyword ||
      (!isPostResolutionDailyShift && (hasRecentNegativeEmotion || (hasNegativeMood && !matchesAnyKeyword(msg, ['超開心', '100分', '滿分']))));

    if (shouldActivateCalming) {
      const calmingDef = skillsMap.get('emotion-calming')!;
      const calmingReasons: string[] = [];
      if (riskPreScreen.status === 'critical_or_active_risk') calmingReasons.push('高風險/未結案事件需先穩定心理安全');
      if (hasDistressKeyword) calmingReasons.push('訊息含負向情緒、衝突或壓力表達');
      if (hasRecentNegativeEmotion || hasNegativeMood) calmingReasons.push('延續近期負向情緒狀態需優先接住感受');
      activations.push({
        id: 'emotion-calming',
        title: calmingDef.title,
        priority: calmingDef.priority,
        mode: riskPreScreen.acuteEmergencyMatch ? 'collaborative' : 'primary',
        reason: calmingReasons.join('；'),
      });
    }

    // 3. emotion-guidance (Priority 3 - AI Primary Guide Role: open-ended questions & contradiction clarification)
    const guidanceDef = skillsMap.get('emotion-guidance')!;
    const guidanceMode: SkillActivationEntry['mode'] =
      riskPreScreen.status === 'critical_or_active_risk' || shouldActivateCalming
        ? 'collaborative'
        : 'primary';
    let guidanceReason = 'AI 核心「引導者」角色：透過簡短開放式提問引導學生表達感受與思考';
    if (riskPreScreen.contradictionRiskSuspected) {
      guidanceReason = '偵測到最新語氣與先前事件存在矛盾或轉折，優先透過溫和提問釐清原因';
    } else if (isPostResolutionDailyShift) {
      guidanceReason = '前案已結案且話題轉回日常，恢復親切引導與陪伴對話';
    } else if (shouldActivateCalming) {
      guidanceReason = '在情緒安撫後循序以一個溫和提問協助釐清事件經過與感受';
    }
    activations.push({
      id: 'emotion-guidance',
      title: guidanceDef.title,
      priority: guidanceDef.priority,
      mode: guidanceMode,
      reason: guidanceReason,
    });

    // 4. problem-solving (Priority 4 - Regulation techniques & actionable steps)
    // Skip generic self-help if acute emergency requires immediate adult rescue first
    const ongoingDistressTurns =
      lastTwoStudentTurns.length >= 2 && (hasRecentConflictOrStress || hasRecentNegativeEmotion) && !isPostResolutionDailyShift;
    const shouldActivateProblemSolving =
      !riskPreScreen.acuteEmergencyMatch &&
      (hasProblemSolvingCue ||
        (ongoingDistressTurns && !riskPreScreen.contradictionRiskSuspected));

    if (shouldActivateProblemSolving) {
      const psDef = skillsMap.get('problem-solving')!;
      activations.push({
        id: 'problem-solving',
        title: psDef.title,
        priority: psDef.priority,
        mode: 'collaborative',
        reason: hasProblemSolvingCue
          ? '學生表達處理困擾或情緒調節需求，提供 1～2 個具體可行小步驟與真人求助選項'
          : '學生已持續討論同一困擾多輪，適時搭配簡單情緒調節或行動選項引導自主思考',
      });
    }

    // 5. emotion-tracking (Priority 5 - Continuous session context & emotion timeline)
    const trackingDef = skillsMap.get('emotion-tracking')!;
    activations.push({
      id: 'emotion-tracking',
      title: trackingDef.title,
      priority: trackingDef.priority,
      mode: 'background_gate',
      reason: '整合跨輪上下文記憶、情緒辨識、困擾類型與摘要更新（僅寫入系統與教師分析用）',
    });
  }

  // Sort strictly by Skill priority (risk-alert = 1 always first)
  activations.sort((a, b) => a.priority - b.priority);

  const loadedDefinitions: SkillDefinition[] = activations
    .map((a) => skillsMap.get(a.id))
    .filter((d): d is SkillDefinition => Boolean(d));

  const skillIds = activations.map((a) => a.id);

  const collaborativeInstruction = buildCollaborativeSkillPrompt({
    mode: ctx.mode,
    riskPreScreen,
    activations,
    loadedDefinitions,
  });

  return {
    mode: ctx.mode,
    riskPreScreen,
    selectedSkills: activations,
    skillIds,
    loadedDefinitions,
    collaborativeInstruction,
  };
}

function buildCollaborativeSkillPrompt(params: {
  mode: 'student_chat' | 'teacher_care_report';
  riskPreScreen: RiskPreScreenResult;
  activations: SkillActivationEntry[];
  loadedDefinitions: SkillDefinition[];
}): string {
  const defById = new Map<SkillId, SkillDefinition>(
    params.loadedDefinitions.map((d) => [d.id, d])
  );

  const planLines = params.activations.map(
    (act, idx) =>
      `${idx + 1}. [${act.id}] ${act.title}（模式: ${act.mode}）— ${act.reason}`
  );

  const skillBlocks = params.activations
    .map((act) => defById.get(act.id)?.runtimePrompt || '')
    .filter(Boolean)
    .join('\n\n---\n\n');

  return [
    '【Skill 模組化協同執行引擎（Priority 1 風險辨識優先執行）】',
    `- 執行情境：${params.mode === 'teacher_care_report' ? '教師／管理員關懷報告生成' : '學生 AI 引導對話'}`,
    `- Priority 1 風險前置檢核結論：${params.riskPreScreen.status}（${params.riskPreScreen.reason}）`,
    '- 本輪載入並協同運作之 Skill（依優先級排序）：',
    ...planLines,
    '',
    '【已載入之 SKILL.md 核心執行規則與處理流程】',
    skillBlocks,
  ].join('\n');
}
