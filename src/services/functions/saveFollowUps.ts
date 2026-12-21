export type SaveFollowUp = 'memberStats' | 'projectProgress' | 'notifications' | 'audit';

export function collectSaveWarnings(recordId: string) {
  const warnings: SaveFollowUp[] = [];
  return {
    warnings,
    async run(operation: SaveFollowUp, action: () => Promise<unknown>, targetId = recordId) {
      try {
        await action();
      } catch (error) {
        if (!warnings.includes(operation)) warnings.push(operation);
        console.warn(`[Save follow-up: ${operation}]`, { recordId, targetId }, error);
      }
    },
  };
}
