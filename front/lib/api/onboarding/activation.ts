import { getMembers } from "@app/lib/api/workspace";
import type { Authenticator } from "@app/lib/auth";
import { AgentConfigurationModel } from "@app/lib/models/agent/agent";
import { DataSourceViewResource } from "@app/lib/resources/data_source_view_resource";
import { MembershipInvitationResource } from "@app/lib/resources/membership_invitation_resource";
import { MembershipResource } from "@app/lib/resources/membership_resource";
import { SpaceResource } from "@app/lib/resources/space_resource";
import { TriggerResource } from "@app/lib/resources/trigger_resource";
import type { RoleType } from "@app/types/user";

export type WorkspaceActivationStage = "bootstrap" | "rollout" | "adoption";

export type WorkspaceActivationTaskId =
  | "profile_setup"
  | "use_dust"
  | "connect_source"
  | "create_agent"
  | "create_trigger"
  | "invite_team";

export interface WorkspaceActivationTask {
  id: WorkspaceActivationTaskId;
  label: string;
  completed: boolean;
  ctaLabel: string;
  ctaHref: string;
}

export interface WorkspaceActivation {
  stage: WorkspaceActivationStage;
  role: RoleType;
  title: string;
  summary: string;
  tasks: WorkspaceActivationTask[];
  completedTasks: number;
  totalTasks: number;
  percentage: number;
}

type SourceConnection = {
  systemSpace: Awaited<
    ReturnType<typeof SpaceResource.fetchWorkspaceSystemSpace>
  >;
  systemSpaceViews: Awaited<
    ReturnType<typeof DataSourceViewResource.listBySpace>
  >;
};

type ActivationSignals = {
  jobTypeMetadata: Awaited<
    ReturnType<ReturnType<Authenticator["getNonNullableUser"]>["getMetadata"]>
  > | null;
  sourceConnection: SourceConnection | null;
  triggers: Awaited<ReturnType<typeof TriggerResource.listByWorkspace>>;
  hasCreatedAgent: boolean;
  membersTotal: number;
  pendingInvitations: Awaited<
    ReturnType<typeof MembershipInvitationResource.getPendingInvitations>
  >;
  hasUsedDust: boolean;
  membershipStartedAt: Date | null;
};

type ActivationTaskDefinition = {
  id: WorkspaceActivationTaskId;
  label: string;
  ctaLabel: string;
  roles: readonly RoleType[];
  isVisible: (auth: Authenticator, signals: ActivationSignals) => boolean;
  isCompleted: (auth: Authenticator, signals: ActivationSignals) => boolean;
  getCtaHref: (auth: Authenticator, signals: ActivationSignals) => string;
};

const DATASOURCE_TASK_VISIBILITY_DAYS = 3;

function isWithinDays(date: Date | null, days: number): boolean {
  if (!date) {
    return false;
  }

  return Date.now() - date.getTime() <= days * 24 * 60 * 60 * 1000;
}

const TASK_DEFINITIONS: readonly ActivationTaskDefinition[] = [
  {
    id: "profile_setup",
    label: "Complete your profile",
    ctaLabel: "Update it here",
    roles: ["admin", "builder", "user"],
    isVisible: () => true,
    isCompleted: (auth, signals) => {
      const user = auth.getNonNullableUser();

      return Boolean(
        user.firstName.trim() &&
          user.lastName?.trim() &&
          signals.jobTypeMetadata?.value?.trim()
      );
    },
    getCtaHref: (auth) => `/w/${auth.getNonNullableWorkspace().sId}/me`,
  },
  {
    id: "use_dust",
    label: "Start a first conversation",
    ctaLabel: "Start here",
    roles: ["admin", "builder", "user"],
    isVisible: () => true,
    isCompleted: (_auth, signals) => signals.hasUsedDust,
    getCtaHref: (auth) =>
      `/w/${auth.getNonNullableWorkspace().sId}/conversation/new`,
  },
  {
    id: "connect_source",
    label: "Connect a source",
    ctaLabel: "Add one here",
    roles: ["admin"],
    isVisible: (_auth, signals) =>
      isWithinDays(
        signals.membershipStartedAt,
        DATASOURCE_TASK_VISIBILITY_DAYS
      ),
    isCompleted: (_auth, signals) =>
      Boolean(
        signals.sourceConnection?.systemSpaceViews.some(
          (view) => view.toJSON().category === "managed"
        )
      ),
    getCtaHref: (auth, signals) =>
      signals.sourceConnection?.systemSpace
        ? `/w/${auth.getNonNullableWorkspace().sId}/spaces/${signals.sourceConnection.systemSpace.sId}/categories/managed`
        : `/w/${auth.getNonNullableWorkspace().sId}/spaces`,
  },
  {
    id: "create_agent",
    label: "Create an agent",
    ctaLabel: "Create one here",
    roles: ["admin", "builder"],
    isVisible: () => true,
    isCompleted: (_auth, signals) => signals.hasCreatedAgent,
    getCtaHref: (auth) =>
      `/w/${auth.getNonNullableWorkspace().sId}/builder/agents/new`,
  },
  {
    id: "create_trigger",
    label: "Create a trigger",
    ctaLabel: "Add one here",
    roles: ["admin", "builder"],
    isVisible: () => true,
    isCompleted: (_auth, signals) => signals.triggers.length > 0,
    getCtaHref: (auth) =>
      `/w/${auth.getNonNullableWorkspace().sId}/builder/agents`,
  },
  {
    id: "invite_team",
    label: "Invite your team",
    ctaLabel: "Invite people",
    roles: ["admin"],
    isVisible: (_auth, signals) => signals.membersTotal <= 5,
    isCompleted: (_auth, signals) =>
      signals.membersTotal > 1 ||
      signals.pendingInvitations.some((invitation) => !invitation.isExpired()),
    getCtaHref: (auth) => `/w/${auth.getNonNullableWorkspace().sId}/members`,
  },
] as const;

function getSettledValue<T>(result: PromiseSettledResult<T>, fallback: T): T {
  return result.status === "fulfilled" ? result.value : fallback;
}

async function fetchSourceConnection(
  auth: Authenticator
): Promise<SourceConnection> {
  const systemSpace = await SpaceResource.fetchWorkspaceSystemSpace(auth);
  const systemSpaceViews = await DataSourceViewResource.listBySpace(
    auth,
    systemSpace
  );

  return { systemSpace, systemSpaceViews };
}

async function fetchActivationSignals(
  auth: Authenticator
): Promise<ActivationSignals> {
  const owner = auth.getNonNullableWorkspace();
  const user = auth.getNonNullableUser();
  const isAdmin = auth.isAdmin();

  const [
    jobTypeMetadataResult,
    sourceConnectionResult,
    triggersResult,
    hasCreatedAgentResult,
    membersResult,
    pendingInvitationsResult,
    latestMembershipResult,
  ] = await Promise.allSettled([
    user.getMetadata("job_type"),
    fetchSourceConnection(auth),
    TriggerResource.listByWorkspace(auth),
    AgentConfigurationModel.count({
      where: {
        workspaceId: owner.id,
        authorId: user.id,
        status: "active",
      },
    }),
    getMembers(auth, { activeOnly: true }),
    isAdmin
      ? MembershipInvitationResource.getPendingInvitations(auth)
      : Promise.resolve([]),
    MembershipResource.getLatestMembershipOfUserInWorkspace({
      user,
      workspace: owner,
    }),
  ]);

  const latestMembership = getSettledValue(latestMembershipResult, null);

  return {
    jobTypeMetadata: getSettledValue(jobTypeMetadataResult, null),
    sourceConnection: getSettledValue(sourceConnectionResult, null),
    triggers: getSettledValue(triggersResult, []),
    hasCreatedAgent: getSettledValue(hasCreatedAgentResult, 0) > 0,
    membersTotal:
      membersResult.status === "fulfilled" ? membersResult.value.total : 0,
    pendingInvitations: getSettledValue(pendingInvitationsResult, []),
    hasUsedDust: latestMembership?.firstUsedAt !== null,
    membershipStartedAt: latestMembership?.startAt ?? null,
  };
}

function getActivationStage(
  signals: ActivationSignals
): WorkspaceActivationStage {
  if (!signals.hasUsedDust) {
    return signals.membersTotal > 1 ? "rollout" : "bootstrap";
  }

  return signals.membersTotal > 5 ? "adoption" : "rollout";
}

function buildActivationTasks(
  auth: Authenticator,
  signals: ActivationSignals
): WorkspaceActivationTask[] {
  const { role } = auth.getNonNullableWorkspace();

  return TASK_DEFINITIONS.filter(
    (task) => task.roles.includes(role) && task.isVisible(auth, signals)
  ).map((task) => ({
    id: task.id,
    label: task.label,
    completed: task.isCompleted(auth, signals),
    ctaLabel: task.ctaLabel,
    ctaHref: task.getCtaHref(auth, signals),
  }));
}

function getActivationTitle(percentage: number): string {
  return percentage >= 100
    ? "You're all set"
    : percentage >= 80
      ? "Just a few final steps"
      : percentage > 0
        ? "You're making good progress"
        : "Let's get your workspace set up";
}

function buildActivationSummary(
  role: RoleType,
  stage: WorkspaceActivationStage,
  tasks: WorkspaceActivationTask[]
): string {
  const nextSteps = tasks.filter((task) => !task.completed).slice(0, 2);

  const lines = [
    `Workspace activation stage: ${stage}.`,
    `Viewer role: ${role}.`,
  ];

  if (nextSteps.length === 0) {
    lines.push("No urgent activation task is currently missing.");
  } else {
    lines.push("Top next steps:");
    lines.push(...nextSteps.map((task) => `- ${task.label}`));
  }

  return lines.join("\n");
}

export async function getWorkspaceActivation(
  auth: Authenticator
): Promise<WorkspaceActivation> {
  const { role } = auth.getNonNullableWorkspace();
  const signals = await fetchActivationSignals(auth);
  const stage = getActivationStage(signals);
  const tasks = buildActivationTasks(auth, signals);
  const completedTasks = tasks.filter((task) => task.completed).length;
  const totalTasks = tasks.length;
  const percentage =
    totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 100;

  return {
    stage,
    role,
    title: getActivationTitle(percentage),
    summary: buildActivationSummary(role, stage, tasks),
    tasks,
    completedTasks,
    totalTasks,
    percentage,
  };
}
