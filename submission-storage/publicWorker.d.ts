import type { StorageEnvironment } from './environment';
import type { SubmissionProfile } from '../shared/submissionProfile';

declare const worker: {
  fetch(request: Request, environment: Partial<StorageEnvironment>, profile: SubmissionProfile): Promise<Response>;
};
export default worker;
