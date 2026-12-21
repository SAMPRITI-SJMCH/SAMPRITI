import publicWorker from './publicWorker.js';
import { handleSubmissionRequest, STORAGE_HOST } from './workerApi';
import type { StorageEnvironment } from './environment';

export default {
  fetch(request: Request, environment: StorageEnvironment) {
    const url = new URL(request.url);
    if (url.origin === STORAGE_HOST && url.pathname.startsWith('/v1/submissions/')) {
      return handleSubmissionRequest(request, environment);
    }
    return publicWorker.fetch(request, environment);
  },
};
