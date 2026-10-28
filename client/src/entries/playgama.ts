import { startApp } from '../app';
import { PlaygamaPlatform } from '../platform/playgama/PlaygamaPlatform';
import { setAudioBus } from '../audio/audioBus';
import { WebAudioBus } from '../platform/web/WebAudioBus';

// Entry for the offline-only Playgama target (design/game/WEB_PORTALS.md §11). Same browser runtime as
// entries/y8.ts minus the worker peer-judge (nothing to judge without a server); the platform is built
// asynchronously because the save has to come out of Bridge storage before the app starts.
setAudioBus(new WebAudioBus());

PlaygamaPlatform.create('game-canvas').then((platform) => startApp(platform)).catch(console.error);
