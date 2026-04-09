/** @ignoreswagger */

import { withSessionAuthenticationForWorkspace } from "@app/lib/api/auth_wrappers";
import {
  getWorkspaceActivation,
  type WorkspaceActivationTask,
  type WorkspaceActivationTaskId,
} from "@app/lib/api/onboarding/activation";
import type { Authenticator } from "@app/lib/auth";
import { apiError, withLogging } from "@app/logger/withlogging";
import type { WithAPIErrorResponse } from "@app/types/error";
import type { NextApiRequest, NextApiResponse } from "next";

export type OnboardingProgressStepId = WorkspaceActivationTaskId;
export type OnboardingProgressStep = WorkspaceActivationTask;

export interface GetOnboardingProgressResponseBody {
  title: string;
  percentage: number;
  completedSteps: number;
  totalSteps: number;
  steps: OnboardingProgressStep[];
  stage?: string;
  summary?: string;
}

async function handler(
  req: NextApiRequest,
  res: NextApiResponse<WithAPIErrorResponse<GetOnboardingProgressResponseBody>>,
  auth: Authenticator
): Promise<void> {
  if (req.method !== "GET") {
    return apiError(req, res, {
      status_code: 405,
      api_error: {
        type: "method_not_supported_error",
        message: "The method passed is not supported, GET is expected.",
      },
    });
  }

  const activation = await getWorkspaceActivation(auth);

  return res.status(200).json({
    title: activation.title,
    percentage: activation.percentage,
    completedSteps: activation.completedTasks,
    totalSteps: activation.totalTasks,
    steps: activation.tasks,
    stage: activation.stage,
    summary: activation.summary,
  });
}

export default withLogging(withSessionAuthenticationForWorkspace(handler));
