import { Language } from '../constants/languages';

export interface Settings {
  language: Language;
  proxy: {
    enable: boolean;
    url: string;
    useSystem: boolean;
  };
  download: {
    saveDirBase: string;
    dirTemplate: string;
    fileNameTemplate: string;
    sameFileSkip: boolean;
    convertAnimatedGif: boolean;
  };
}
