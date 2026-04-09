import { useOnboardingProgress } from "@app/lib/swr/user";
import type { WorkspaceType } from "@app/types/user";
import { Button, Checkbox, Chip, Page, Spinner } from "@dust-tt/sparkle";
import { useEffect, useState } from "react";

interface OnboardingProgressProps {
  owner: WorkspaceType;
  defaultOpen?: boolean;
}

function getOnboardingDismissedStorageKey(workspaceId: string) {
  return `onboarding-progress-dismissed:${workspaceId}`;
}

function ProgressBar({
  completedSteps,
  totalSteps,
}: {
  completedSteps: number;
  totalSteps: number;
}) {
  const percentage =
    totalSteps > 0 ? Math.min((completedSteps / totalSteps) * 100, 100) : 0;

  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-muted-foreground/10 dark:bg-muted-foreground-night/10">
      <div
        className="h-full rounded-full bg-primary transition-all dark:bg-primary-night"
        style={{ width: `${percentage}%` }}
      />
    </div>
  );
}

function ChecklistItem({
  completed,
  ctaHref,
  ctaLabel,
  label,
}: {
  completed: boolean;
  ctaHref: string;
  ctaLabel: string;
  label: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 px-3 py-2 dark:border-border-night/70">
      <div className="flex min-w-0 items-center gap-3">
        <Checkbox checked={completed} disabled />
        <div className={completed ? "line-through opacity-70" : undefined}>
          <Page.P>{label}</Page.P>
        </div>
      </div>

      {!completed ? (
        <div className="shrink-0">
          <Button href={ctaHref} label={ctaLabel} size="sm" variant="outline" />
        </div>
      ) : null}
    </div>
  );
}

export function OnboardingProgress({
  owner,
  defaultOpen = true,
}: OnboardingProgressProps) {
  const storageKey = getOnboardingDismissedStorageKey(owner.sId);
  const { onboardingProgress, isOnboardingProgressLoading } =
    useOnboardingProgress(owner);
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [isDismissed, setIsDismissed] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    setIsDismissed(window.localStorage.getItem(storageKey) === "true");
  }, [storageKey]);

  const dismissOnboarding = () => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(storageKey, "true");
    }

    setIsDismissed(true);
  };

  if (isDismissed) {
    return null;
  }

  if (isOnboardingProgressLoading) {
    return (
      <div className="flex justify-center py-4">
        <Spinner />
      </div>
    );
  }

  if (!onboardingProgress) {
    return null;
  }

  const completedSteps =
    onboardingProgress.completedSteps ??
    onboardingProgress.steps.filter((step) => step.completed).length;

  const totalSteps =
    onboardingProgress.totalSteps ?? onboardingProgress.steps.length;

  const percentage =
    onboardingProgress.percentage ??
    (totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0);

  const remainingSteps = onboardingProgress.steps.filter(
    (step) => !step.completed
  );

  return (
    <div className="rounded-2xl border border-border bg-background p-4 dark:border-border-night dark:bg-background-night">
      <Page.Vertical gap="sm" align="stretch">
        <div className="flex items-start justify-between gap-3">
          <Page.Vertical gap="xs">
            <Page.H variant="h5">
              {onboardingProgress.title ?? "Workspace onboarding"}
            </Page.H>
            <Page.P variant="secondary">{percentage}% complete</Page.P>
          </Page.Vertical>
          <div className="flex items-center gap-2">
            <Chip color="primary" size="xs">
              {completedSteps}/{totalSteps}
            </Chip>
            <Button
              label="Dismiss"
              onClick={dismissOnboarding}
              size="sm"
              variant="ghost"
            />
            <Button
              label={isOpen ? "Hide checklist" : "Show checklist"}
              onClick={() => setIsOpen((open) => !open)}
              size="sm"
              variant="ghost"
            />
          </div>
        </div>

        <ProgressBar completedSteps={completedSteps} totalSteps={totalSteps} />

        {isOpen ? (
          <Page.Vertical gap="xs">
            {onboardingProgress.steps.map((step) => (
              <ChecklistItem
                key={step.id}
                completed={step.completed}
                ctaHref={step.ctaHref}
                ctaLabel={step.ctaLabel}
                label={step.label}
              />
            ))}
          </Page.Vertical>
        ) : null}

        {remainingSteps.length > 0 ? (
          <Page.P variant="secondary">
            {remainingSteps.length} step
            {remainingSteps.length > 1 ? "s" : ""} remaining.
          </Page.P>
        ) : (
          <Page.P variant="secondary">
            All key onboarding steps are complete.
          </Page.P>
        )}
      </Page.Vertical>
    </div>
  );
}
