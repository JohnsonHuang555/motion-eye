/** Small, valid fixtures for UI tests (shapes match the Phase 2A domain types). */
import type { QuestionView } from '@/features/game/application/game-controller';
import type { AnswerResult, GameResult, GameStatistics } from '@/features/game/domain/types';

export const stats = (o: Partial<GameStatistics> = {}): GameStatistics => ({
  score: 0,
  level: 1,
  lives: 3,
  combo: 0,
  maxCombo: 0,
  correctCount: 0,
  wrongCount: 0,
  timeoutCount: 0,
  totalAnswered: 0,
  highestPassedLevel: 0,
  fastestSuccessfulBaseDurationMs: null,
  fastestSuccessfulActualTravelMs: null,
  ...o,
});

export const choiceQuestion = (o: Partial<QuestionView> = {}): QuestionView => ({
  id: 's:q1',
  index: 0,
  level: 1,
  answerMode: 'choice',
  digits: 2,
  options: ['58', '85', '53', '88'],
  baseDurationMs: 2400,
  answerTimeMs: 5000,
  ...o,
});

export const inputQuestion = (digits = 8, o: Partial<QuestionView> = {}): QuestionView => ({
  id: 's:q30',
  index: 29,
  level: 21,
  answerMode: 'input',
  digits,
  options: null,
  baseDurationMs: 480,
  answerTimeMs: 8000,
  ...o,
});

export const answer = (o: Partial<AnswerResult> = {}): AnswerResult => ({
  questionId: 's:q1',
  questionIndex: 0,
  outcome: 'correct',
  submitted: '58',
  expected: '58',
  pointsAwarded: 100,
  levelBefore: 1,
  levelAfter: 1,
  leveledUp: false,
  comboAfter: 1,
  livesAfter: 3,
  baseDurationMs: 2400,
  actualTravelMs: 2700,
  responseMs: 1200,
  answerMode: 'choice',
  settledAt: 1000,
  final: false,
  ...o,
});

export const gameResult = (o: Partial<GameResult> = {}): GameResult => ({
  sessionId: 's',
  rulesetVersion: 'gbs-0.1',
  contentType: 'number',
  mode: 'classic',
  seed: 1,
  isDebug: false,
  finalScore: 1250,
  correctCount: 7,
  wrongCount: 3,
  timeoutCount: 1,
  totalAnswered: 10,
  accuracy: 0.7,
  highestPassedLevel: 4,
  reachedLevel: 4,
  maxCombo: 5,
  fastestSuccessfulBaseDurationMs: 1530,
  actualTravelDurationMs: 1790,
  gameDurationMs: 83000,
  startedAt: 1000,
  completedAt: 84000,
  ...o,
});
