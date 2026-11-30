import { MessageListener } from '@/utils/message';
import { ensureWorkflowOriginsAuthorized } from '@hermes/permissions/domains';
import { toRaw } from 'vue';

class RendererWorkflowService {
  static async executeWorkflow(workflowData, options) {
    const permissionCheck = await ensureWorkflowOriginsAuthorized(
      workflowData,
      { requestIfMissing: true }
    );
    if (!permissionCheck.granted) {
      console.warn(
        '[HERMES] Workflow execution cancelled: missing host permissions',
        permissionCheck.missing
      );
      return null;
    }

    /**
     * Convert Vue-created proxy into plain object.
     * It will throw error if there a proxy inside the object.
     */
    const clonedWorkflowData = {};
    Object.keys(workflowData).forEach((key) => {
      clonedWorkflowData[key] = toRaw(workflowData[key]);
    });

    return MessageListener.sendMessage(
      'workflow:execute',
      { ...workflowData, options },
      'background'
    );
  }

  static stopWorkflowExecution(executionId) {
    return MessageListener.sendMessage(
      'workflow:stop',
      executionId,
      'background'
    );
  }
}

export default RendererWorkflowService;
