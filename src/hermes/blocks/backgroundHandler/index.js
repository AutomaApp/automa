import { downloadContext, saveAssets } from '../downloadHandlers';

export default function getHermesBackgroundHandlers() {
  return { hermesDownloadContext: downloadContext, saveAssets };
}
