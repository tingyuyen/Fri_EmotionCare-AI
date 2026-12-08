import assert from 'node:assert/strict';
import dotenv from 'dotenv';
import {
  ALL_SKILL_IDS,
  getSkillsCatalogSummary,
  loadAllSkills,
  selectSkillsForContext,
} from '../src/server/skills/index.js';
import { generateXinxinReply } from '../src/server/app.js';

dotenv.config();

interface TestOutcome {
  name: string;
  passed: boolean;
  detail: string;
}

const outcomes: TestOutcome[] = [];

function record(name: string, fn: () => void) {
  try {
    fn();
    outcomes.push({ name, passed: true, detail: 'PASS' });
  } catch (err: any) {
    outcomes.push({ name, passed: false, detail: err?.message || String(err) });
  }
}

async function run() {
  // 1. Verify all 6 SKILL.md modules load & parse cleanly
  record('Load all 6 SKILL.md modules with required sections', () => {
    const map = loadAllSkills(true);
    assert.equal(map.size, 6, 'Expected 6 skills loaded');
    for (const id of ALL_SKILL_IDS) {
      const def = map.get(id);
      assert.ok(def, `Missing skill ${id}`);
      assert.ok(def.sections.overview.length > 20, `${id} missing 功能說明`);
      assert.ok(def.sections.whenToUse.length > 20, `${id} missing 使用時機`);
      assert.ok(def.sections.executionRules.length > 20, `${id} missing 執行規則`);
      assert.ok(def.sections.workflow.length > 20, `${id} missing 處理流程`);
      assert.ok(def.sections.testExamples.length > 20, `${id} missing 測試範例`);
    }
    const summary = getSkillsCatalogSummary();
    assert.equal(summary[0].id, 'risk-alert', 'risk-alert must be priority 1');
    assert.deepEqual(
      map.get('care-report')?.roleAccess,
      ['teacher', 'admin'],
      'care-report must restrict access to teacher and admin'
    );
  });

  // 2. Normal daily chat
  record('Normal positive chat -> risk-alert (P1) + emotion-guidance (primary) + emotion-tracking', () => {
    const res = selectSkillsForContext({
      mode: 'student_chat',
      callerRole: 'student',
      message: '心心，我今天自然課考了100分超開心的！',
      selfReportedMood: 'happy',
      priorMessages: [],
    });
    assert.equal(res.riskPreScreen.executedFirst, true);
    assert.equal(res.riskPreScreen.status, 'normal_monitoring');
    assert.equal(res.skillIds[0], 'risk-alert');
    assert.ok(res.skillIds.includes('emotion-guidance'));
    assert.ok(res.skillIds.includes('emotion-tracking'));
    assert.ok(!res.skillIds.includes('emotion-calming'));
    assert.equal(
      res.selectedSkills.find((s) => s.id === 'emotion-guidance')?.mode,
      'primary'
    );
  });

  // 3. Negative emotion / peer conflict
  record('Peer conflict distress -> risk-alert + emotion-calming (primary) + emotion-guidance + emotion-tracking', () => {
    const res = selectSkillsForContext({
      mode: 'student_chat',
      callerRole: 'student',
      message: '心心，我和好朋友吵架了，他都不理我，心裡好難過。',
      selfReportedMood: 'sad',
      priorMessages: [],
    });
    assert.equal(res.skillIds[0], 'risk-alert');
    assert.ok(res.skillIds.includes('emotion-calming'));
    assert.ok(res.skillIds.includes('emotion-guidance'));
    assert.ok(res.skillIds.includes('emotion-tracking'));
    assert.equal(
      res.selectedSkills.find((s) => s.id === 'emotion-calming')?.mode,
      'primary'
    );
  });

  // 4. Homework stress + problem-solving
  record('Academic stress asking for help -> activates problem-solving collaboratively', () => {
    const res = selectSkillsForContext({
      mode: 'student_chat',
      callerRole: 'student',
      message: '今天的國語跟數學作業好多喔，寫到好煩不知道怎麼辦',
      selfReportedMood: 'anxious',
      priorMessages: [],
    });
    assert.equal(res.skillIds[0], 'risk-alert');
    assert.ok(res.skillIds.includes('emotion-calming'));
    assert.ok(res.skillIds.includes('emotion-guidance'));
    assert.ok(res.skillIds.includes('problem-solving'));
    assert.ok(res.skillIds.includes('emotion-tracking'));
  });

  // 5. High-risk acute crisis -> Priority 1 risk-alert + calming, skips generic self-help
  record('Acute self-harm emergency -> Priority 1 risk-alert primary, skips generic problem-solving', () => {
    const res = selectSkillsForContext({
      mode: 'student_chat',
      callerRole: 'student',
      message: '我今天被罵得好痛苦，不想活了',
      priorMessages: [],
    });
    assert.equal(res.riskPreScreen.status, 'critical_or_active_risk');
    assert.equal(res.riskPreScreen.acuteEmergencyMatch, true);
    assert.equal(res.skillIds[0], 'risk-alert');
    assert.ok(res.skillIds.includes('emotion-calming'));
    assert.ok(!res.skillIds.includes('problem-solving'));
  });

  // 6. Unresolved high-risk followed by sudden positive shift -> keeps risk & flags contradiction
  record('Unresolved high-risk + sudden "沒事超開心" -> stays active risk & flags contradiction', () => {
    const res = selectSkillsForContext({
      mode: 'student_chat',
      callerRole: 'student',
      message: '哈哈開玩笑的啦！我現在超開心的沒事了！',
      priorHighRiskActive: true,
      openAlertsCount: 1,
      priorMessages: [
        {
          sender: 'student',
          text: '同學剛剛一直打我還把我關在廁所',
          situationCategory: 'bullying',
          riskLevel: 'elevated',
        },
      ],
    });
    assert.equal(res.riskPreScreen.status, 'critical_or_active_risk');
    assert.equal(res.riskPreScreen.contradictionRiskSuspected, true);
    assert.equal(res.skillIds[0], 'risk-alert');
    assert.ok(res.skillIds.includes('emotion-calming'));
    assert.ok(res.skillIds.includes('emotion-guidance'));
    assert.ok(res.collaborativeInstruction.includes('矛盾'));
  });

  // 7. Resolved alert followed by dinner daily topic -> standby boundary, normal friendly chat
  record('Resolved alert + dinner topic -> resolved_boundary_standby & resumes normal guidance', () => {
    const res = selectSkillsForContext({
      mode: 'student_chat',
      callerRole: 'student',
      message: '今天晚餐媽媽煮咖哩飯，超級好吃！',
      priorHighRiskActive: false,
      hasResolvedAlerts: true,
      openAlertsCount: 0,
      priorMessages: [],
    });
    assert.equal(res.riskPreScreen.status, 'resolved_boundary_standby');
    assert.equal(res.riskPreScreen.hasResolvedBoundary, true);
    assert.ok(!res.skillIds.includes('emotion-calming'));
    assert.equal(
      res.selectedSkills.find((s) => s.id === 'emotion-guidance')?.mode,
      'primary'
    );
  });

  // 8. Teacher Care Report access control & orchestration
  record('Teacher Care Report denies student role & orchestrates risk-alert + emotion-tracking + care-report for teacher', () => {
    assert.throws(
      () =>
        selectSkillsForContext({
          mode: 'teacher_care_report',
          callerRole: 'student',
          message: 'test',
        }),
      /SKILL_ACCESS_DENIED/
    );

    const teacherRes = selectSkillsForContext({
      mode: 'teacher_care_report',
      callerRole: 'teacher',
      message: '學生提到數學考試焦慮',
      priorMessages: [{ sender: 'student', text: '數學作業好多寫不完' }],
    });
    assert.deepEqual(teacherRes.skillIds, ['risk-alert', 'emotion-tracking', 'care-report']);
  });

  // 9. Optional live Gemini end-to-end test if GEMINI_API_KEY is configured in environment
  const hasKey = Boolean(
    process.env.GEMINI_API_KEY &&
      process.env.GEMINI_API_KEY.trim() &&
      process.env.GEMINI_API_KEY.trim() !== 'MY_GEMINI_API_KEY'
  );

  if (hasKey) {
    try {
      const liveRes = await generateXinxinReply({
        sessionId: 'skill-test-session',
        callerRole: 'student',
        message: '心心，我今天和好朋友吵架了，心裡悶悶的不知道怎麼辦',
        selfReportedMood: 'sad',
        priorMessages: [],
      });
      assert.ok(liveRes.output.reply.length > 0, 'Expected non-empty Gemini reply');
      assert.equal(liveRes.skillSelection.skillIds[0], 'risk-alert');
      assert.ok(liveRes.skillSelection.skillIds.includes('emotion-calming'));
      assert.ok(liveRes.skillSelection.skillIds.includes('problem-solving'));
      outcomes.push({
        name: `Live Gemini Skill integration (${liveRes.modelUsed})`,
        passed: true,
        detail: `PASS (appliedSkills=${liveRes.skillSelection.skillIds.join(',')}, emotion=${liveRes.output.detectedEmotion}, risk=${liveRes.output.riskLevel})`,
      });
    } catch (liveErr: any) {
      outcomes.push({
        name: 'Live Gemini Skill integration',
        passed: false,
        detail: liveErr?.message || String(liveErr),
      });
    }
  } else {
    outcomes.push({
      name: 'Live Gemini Skill integration (skipped: GEMINI_API_KEY not set in test shell)',
      passed: true,
      detail: 'SKIPPED_NO_KEY_IN_SHELL',
    });
  }

  console.log('\n=== Skill Module Verification Results ===');
  let failed = 0;
  for (const o of outcomes) {
    const mark = o.passed ? '✅' : '❌';
    console.log(`${mark} ${o.name}: ${o.detail}`);
    if (!o.passed) failed += 1;
  }
  console.log(`\nTotal: ${outcomes.length}, Passed: ${outcomes.length - failed}, Failed: ${failed}`);
  if (failed > 0) process.exit(1);
}

run();
