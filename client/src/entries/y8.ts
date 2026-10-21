import { startApp } from '../app';
import { Y8Platform } from '../platform/y8/Y8Platform';
import { setAudioBus } from '../audio/audioBus';
import { WebAudioBus } from '../platform/web/WebAudioBus';
import { setJudgeExecutor } from '../net/judgeExecutor';
import { createWorkerJudgeExecutor } from '../platform/web/workerJudge';

// Entry for the Y8 web-portal target (design/game/WEB_PORTALS.md §10). Same browser runtime as
// entries/portal.ts; only the platform differs (Y8 ads SDK, no outbound links, no chat).
setAudioBus(new WebAudioBus());

const workerJudge = createWorkerJudgeExecutor();
if (workerJudge) setJudgeExecutor(workerJudge);

startApp(new Y8Platform('game-canvas')).catch(console.error);
