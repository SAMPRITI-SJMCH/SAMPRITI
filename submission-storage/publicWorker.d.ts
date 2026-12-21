declare const worker: { fetch(request: Request, environment: unknown): Promise<Response> };
export default worker;
