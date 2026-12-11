export { launchTestActivity, TEST_ACTIVITY_IDS } from './domains/test-learner/activity-launcher';
export { createVersionedRepository } from './platform/storage';
export { CONTENT_DATA_FILES, OFFLINE_CORE_FILES } from './platform/content-manifest';
export { addRestorePoint, findRestorePoint, RESTORE_POINT_LIMIT } from './domains/progress/restore-points';
export { offlinePackStatus } from './domains/offline/offline-pack';
export { createEchoRun, reinforcedProductionStrength, retryWords } from './domains/kotoba-echo/run';
import { defineElement } from '@lordicon/element';
import { findLessonStoryScene, selectLessonStoryScene } from './domains/lesson-stories/story-scenes';
import { answerMatches, evidenceLabel, lessonEvidenceDue, outcomeForLesson, parseLessonOutcomeCatalog, recordLessonEvidence, validateLessonOutcomeCatalog } from './domains/curriculum/lesson-outcomes';
import {
  buildJourneyCurriculum,
  CONNECTOR_STEPS,
  connectorForLesson,
  isJourneyRouteCurrent,
  JOURNEY_CURRICULUM_REVISION,
  lessonForIndex,
  resolveJourneyVocabulary,
  validateJourneyCurriculum,
} from './domains/curriculum/journey-curriculum';
import { hasStartedProgress, mergeSyncPayloads } from './domains/cloud-sync/merge';
import { communicativeOutcomePlacement, prepareLesson, sessionPosition } from './domains/lessons/session';
import { decorateLesson, showAnswerFeedback } from './core/lesson-ui';
import './core/learning.css';
import './core/journey-shell';
import { installJapanReady } from './core/japan-ready';
import { createOfflineUI } from './core/offline-ui';
import { installSeasonalHero } from './core/seasonal-hero';
import { installKotobaCheckpoint } from './core/kotoba-checkpoint';
import { installGameHub } from './core/game-hub';
import { nextPracticeLessonIndex } from './domains/romaji-quiz/run';
import { installAdminConfigPanel } from './core/admin-config-panel';
import { getRuntimeConfig, installRuntimeConfig, refreshRuntimeConfig } from './platform/runtime-config';
import './core/runtime-config.css';

defineElement();

export {
  buildJourneyCurriculum,
  CONNECTOR_STEPS,
  connectorForLesson,
  isJourneyRouteCurrent,
  JOURNEY_CURRICULUM_REVISION,
  findLessonStoryScene,
  lessonForIndex,
  resolveJourneyVocabulary,
  selectLessonStoryScene,
  validateJourneyCurriculum,
  answerMatches,
  evidenceLabel,
  lessonEvidenceDue,
  outcomeForLesson,
  parseLessonOutcomeCatalog,
  recordLessonEvidence,
  validateLessonOutcomeCatalog,
};

export { hasStartedProgress as hasStartedCloudProgress, mergeSyncPayloads as mergeCloudPayloads };

declare global {
  interface Window {
    KaishiActivityPolicy?: Record<string, unknown>;
    renderAdminTestMode?: () => void;
    updateHome?: () => void;
  }
}

// The classic lesson runtime consumes this existing compatibility policy while
// Journey execution is migrated into TypeScript modules.
const offlineUI=createOfflineUI((window as Window & { APP_VERSION?: string }).APP_VERSION || 'unknown');
window.KaishiActivityPolicy = {
  ...window.KaishiActivityPolicy,
  buildJourneyCurriculum,
  nextRomajiPracticeLessonIndex: nextPracticeLessonIndex,
  connectorSteps: CONNECTOR_STEPS,
  connectorForLesson,
  curriculumRevision: JOURNEY_CURRICULUM_REVISION,
  isJourneyRouteCurrent,
  findLessonStoryScene,
  lessonForIndex,
  resolveJourneyVocabulary,
  selectLessonStoryScene,
    validateJourneyCurriculum,
  mergeCloudPayloads: mergeSyncPayloads,
  hasStartedCloudProgress: hasStartedProgress,
  prepareLesson,
  communicativeOutcomePlacement,
  sessionPosition,
  decorateLesson,
  showAnswerFeedback,
  answerMatches,
  evidenceLabel,
  lessonEvidenceDue,
  outcomeForLesson,
  parseLessonOutcomeCatalog,
  recordLessonEvidence,
  validateLessonOutcomeCatalog,
  offline: offlineUI,
  runtimeConfig: { get: getRuntimeConfig, refresh: refreshRuntimeConfig },
};

window.dispatchEvent(new Event('kaishi-cloud-sync-ready'));
installJapanReady();
installSeasonalHero();
installKotobaCheckpoint();
installGameHub();
installRuntimeConfig();
installAdminConfigPanel();
let learningStudioLoaded = false;
document.addEventListener('click', (event) => {
  const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-learning-studio]') : null;
  if (!target || learningStudioLoaded) return;
  learningStudioLoaded = true;
  void import('./core/learning-studio').then(({ installLearningStudio }) => {
    installLearningStudio();
    target.click();
  });
});
offlineUI.install();

// The WebGL repair bench is intentionally loaded only when the learner opens it.
document.addEventListener('click', (event) => {
  if (!(event.target instanceof Element) || !event.target.closest('[data-device-repair-launch]')) return;
  if (!getRuntimeConfig().features.deviceRepair) return;
  void import('./core/device-repair').then(({ launchDeviceRepair }) => launchDeviceRepair());
});

// app.js starts before this module. Refresh its derived Journey controls once
// the curriculum policy is available, rather than leaving a stale first render.
window.setTimeout(() => {
  window.renderAdminTestMode?.();
  window.updateHome?.();
}, 0);
