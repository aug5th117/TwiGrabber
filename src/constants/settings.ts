import { Settings } from '../interfaces/Settings';

export const DEFAULT_SETTINGS: Settings = {
  language: 'en',
  proxy: {
    enable: false,
    url: '',
    useSystem: false,
  },
  download: {
    saveDirBase: '',
    dirTemplate: '',
    fileNameTemplate:
      '%POST_TIME% %USER_SCREEN_NAME% %POST_ID%-%MEDIA_INDEX%%EXT%',
    sameFileSkip: true,
    convertAnimatedGif: true,
  },
};

export const CURRENT_SETTINGS_VERSION = 2;
