import MediaType from '../enums/MediaType';

export interface DownloadFilter {
  months: string[];
  mediaTypes: MediaType[];
}
