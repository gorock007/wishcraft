"use client";

import Link from "next/link";
import {
  Archive,
  ArrowSquareOut,
  Binoculars,
  Check,
  CheckCircle,
  CursorClick,
  Eye,
  FileCode,
  Fingerprint,
  Flag,
  Funnel,
  GearSix,
  GitPullRequest,
  GridFour,
  ListBullets,
  MagnifyingGlass,
  PaperPlaneTilt,
  Pulse,
  ShieldCheck,
  Sparkle,
  Stack,
  Target,
  TerminalWindow,
  TrendUp,
  UserCircle,
  Users,
  Warning,
  Wrench,
  X,
} from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import type {
  DashboardSnapshot,
  Feature,
  OperatorRole,
  RequestDetails,
  RequestStatus,
  WishRequest,
} from "@feedbackbox/core";

type Section = "inbox" | "clusters" | "features" | "audit" | "policies";
type DetailTab = "contract" | "build" | "targeting" | "history";
type FeatureAction =
  "kill" | "restore" | "enable_target" | "disable_target" | "promote_core";

interface DashboardShellProps {
  initialSnapshot: DashboardSnapshot;
  operator: { userId: string; role: OperatorRole; demo: boolean };
}

function tone(status: RequestStatus | Feature["status"]): string {
  if (["enabled", "verified", "closed"].includes(status)) return "success";
  if (["team_review", "user_approved", "merged"].includes(status))
    return "review";
  if (["rejected", "failed", "spec_only", "killed"].includes(status))
    return "blocked";
  if (
    [
      "clarifying",
      "contract_ready",
      "building",
      "validating",
      "preview_ready",
    ].includes(status)
  )
    return "active";
  return "neutral";
}

function label(status: string): string {
  const labels: Record<string, string> = {
    preview_ready: "Preview ready",
    team_review: "Team review",
    user_approved: "User approved",
    contract_ready: "Contract ready",
    spec_only: "Spec only",
    revision_requested: "Revision requested",
  };
  return labels[status] ?? status.replaceAll("_", " ");
}

function relativeTime(value: string): string {
  const hours = Math.max(
    0,
    (Date.now() - new Date(value).getTime()) / 3_600_000,
  );
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}m`;
  if (hours < 24) return `${Math.round(hours)}h`;
  return `${Math.round(hours / 24)}d`;
}

function initials(userId: string): string {
  return userId
    .replace(/^learner_/, "")
    .slice(0, 2)
    .toUpperCase();
}

function Metric({
  icon,
  label: metricLabel,
  value,
  note,
  progress,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  note: string;
  progress: number;
}) {
  return (
    <div className="metric">
      <div className="metric__top">
        {icon}
        {metricLabel}
      </div>
      <div className="metric__value">
        <strong>{value}</strong>
        <span>{note}</span>
      </div>
      <div className="metric__progress">
        <span style={{ width: `${Math.min(100, progress)}%` }} />
      </div>
    </div>
  );
}

function RequestDetailPane({
  details,
  loading,
  tab,
  onTab,
  onDecision,
  deciding,
  canReview,
  canManageTargeting,
  onFeatureAction,
}: {
  details: RequestDetails | null;
  loading: boolean;
  tab: DetailTab;
  onTab(tab: DetailTab): void;
  onDecision(decision: "approve" | "reject" | "request_changes"): void;
  deciding: boolean;
  canReview: boolean;
  canManageTargeting: boolean;
  onFeatureAction(action: FeatureAction, targetId?: string): void;
}) {
  if (loading) {
    return (
      <aside className="detail-pane">
        <div className="detail-scroll">
          <div className="skeleton" style={{ height: 25, width: "68%" }} />
          <div className="skeleton" style={{ height: 110, marginTop: 20 }} />
          <div className="skeleton" style={{ height: 180, marginTop: 12 }} />
        </div>
      </aside>
    );
  }
  if (!details) {
    return (
      <aside className="detail-pane">
        <div className="detail-empty">
          <div>
            <Binoculars size={31} />
            <strong>Select a wish</strong>
            <p>
              Inspect its private contract, evidence, targeting, and approvals.
            </p>
          </div>
        </div>
      </aside>
    );
  }
  const request = details.request;
  const contract = details.contracts.find(
    (candidate) => candidate.id === request.currentContractId,
  );
  const latestBuild = details.builds[0];
  const engineeringApproved = details.approvals.some(
    (approval) =>
      approval.stage === "engineering" && approval.decision === "approved",
  );
  const needsDecision =
    request.status === "team_review" && !engineeringApproved;
  return (
    <aside className="detail-pane">
      <header className="detail-header">
        <div className="detail-header__top">
          <span className="risk-badge" data-risk={request.risk}>
            <ShieldCheck size={12} weight="fill" /> {request.risk} risk
          </span>
          <span className="status-pill" data-tone={tone(request.status)}>
            {request.status === "team_review" && engineeringApproved
              ? "Engineer approved"
              : label(request.status)}
          </span>
        </div>
        <h3>{request.title}</h3>
        <p>{request.summary}</p>
      </header>
      <nav className="detail-tabs">
        {(["contract", "build", "targeting", "history"] as DetailTab[]).map(
          (item) => (
            <button
              type="button"
              className="detail-tab"
              data-active={tab === item}
              key={item}
              onClick={() => onTab(item)}
            >
              {item}
            </button>
          ),
        )}
      </nav>
      <div className="detail-scroll">
        {tab === "contract" && (
          <>
            <section className="detail-section">
              <div className="detail-section__title">
                <Fingerprint size={13} /> Immutable request contract{" "}
                <span>v{contract?.version ?? "—"}</span>
              </div>
              <div className="detail-section__body">
                {contract ? (
                  <dl className="contract-grid">
                    <div>
                      <dt>Problem</dt>
                      <dd>{contract.problem}</dd>
                    </div>
                    <div>
                      <dt>Desired behavior</dt>
                      <dd>{contract.desiredBehavior}</dd>
                    </div>
                    <div>
                      <dt>Target</dt>
                      <dd>
                        <span className="scope-code">
                          {JSON.stringify(contract.targetScope)}
                        </span>
                      </dd>
                    </div>
                    <div>
                      <dt>Acceptance checks</dt>
                      <dd>
                        <ul className="check-list">
                          {contract.acceptanceChecks.map((check) => (
                            <li key={check}>
                              <CheckCircle size={12} weight="fill" />
                              {check}
                            </li>
                          ))}
                        </ul>
                      </dd>
                    </div>
                    <div>
                      <dt>Fingerprint</dt>
                      <dd>
                        <span className="scope-code">
                          {contract.fingerprint}
                        </span>
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <p>
                    No contract was created because the request was rejected at
                    intake.
                  </p>
                )}
              </div>
            </section>
            <section className="detail-section">
              <div className="detail-section__title">
                <ShieldCheck size={13} /> Policy decision
              </div>
              <div className="detail-section__body">
                <ul className="check-list">
                  {request.riskReasons.map((reason) => (
                    <li key={reason}>
                      <Warning size={12} weight="fill" />
                      {reason}
                    </li>
                  ))}
                  {contract?.constraints.map((constraint) => (
                    <li key={constraint}>
                      <Check size={12} weight="bold" />
                      {constraint}
                    </li>
                  ))}
                </ul>
              </div>
            </section>
            <section className="detail-section">
              <div className="detail-section__title">
                <UserCircle size={13} /> Request context{" "}
                <span>30-day raw retention</span>
              </div>
              <div className="detail-section__body">
                <dl className="contract-grid">
                  <div>
                    <dt>Route</dt>
                    <dd>
                      <span className="scope-code">
                        {details.context.route}
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt>Host profile</dt>
                    <dd>
                      {details.context.language} · {details.context.plan} plan ·
                      v{details.context.appVersion}
                    </dd>
                  </div>
                  <div>
                    <dt>Allowlisted events</dt>
                    <dd>
                      {details.context.recentEvents
                        .map((event) => event.name)
                        .join(", ") || "None supplied"}
                    </dd>
                  </div>
                </dl>
              </div>
            </section>
          </>
        )}
        {tab === "build" && (
          <>
            <section className="detail-section">
              <div className="detail-section__title">
                <GitPullRequest size={13} /> Build evidence{" "}
                <span>{latestBuild?.status ?? "No build"}</span>
              </div>
              <div className="detail-section__body">
                {details.attempts.length === 0 ? (
                  <p>
                    No code-agent attempt ran. Protected requests stay
                    specification-only.
                  </p>
                ) : (
                  [...details.attempts]
                    .sort((a, b) => a.ordinal - b.ordinal)
                    .map((attempt) => (
                      <div className="evidence-row" key={attempt.id}>
                        <span className="provider-mark">
                          {attempt.provider === "claude"
                            ? "CL"
                            : attempt.provider === "codex"
                              ? "CX"
                              : "SIM"}
                        </span>
                        <div>
                          <strong>
                            Attempt {attempt.ordinal} · {attempt.provider}
                          </strong>
                          <span>
                            {attempt.status}
                            {attempt.failureCode
                              ? ` · ${attempt.failureCode}`
                              : ""}{" "}
                            · persisted first
                          </span>
                        </div>
                        <span className="evidence-cost">
                          ${(attempt.costUsd ?? 0).toFixed(2)}
                        </span>
                      </div>
                    ))
                )}
              </div>
            </section>
            {latestBuild?.patchManifest && (
              <section className="detail-section">
                <div className="detail-section__title">
                  <FileCode size={13} /> Patch manifest{" "}
                  <span>
                    {latestBuild.patchManifest.totalChangedLines} lines
                  </span>
                </div>
                <div className="detail-section__body">
                  {latestBuild.patchManifest.changedFiles.map((file) => (
                    <div className="command-row" key={file.path}>
                      <FileCode size={12} />
                      <div>
                        <code>{file.path}</code>
                        <span>
                          +{file.additions} / −{file.deletions}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
            {details.attempts.flatMap(
              (attempt) => attempt.output?.commands ?? [],
            ).length > 0 && (
              <section className="detail-section">
                <div className="detail-section__title">
                  <TerminalWindow size={13} /> Validation commands
                </div>
                <div className="detail-section__body">
                  {details.attempts
                    .flatMap((attempt) => attempt.output?.commands ?? [])
                    .map((command, index) => (
                      <div
                        className="command-row"
                        key={`${command.command}-${index}`}
                      >
                        <CheckCircle size={12} weight="fill" />
                        <div>
                          <code>{command.command}</code>
                          <span>
                            Exit {command.exitCode} · {command.outputSummary}
                          </span>
                        </div>
                      </div>
                    ))}
                </div>
              </section>
            )}
            {(latestBuild?.previewUrl || latestBuild?.pullRequestUrl) && (
              <section className="detail-section">
                <div className="detail-section__title">
                  <ArrowSquareOut size={13} /> Review links
                </div>
                <div
                  className="detail-section__body"
                  style={{ display: "flex", gap: 7 }}
                >
                  {latestBuild.previewUrl && (
                    <a
                      className="secondary-action"
                      href={latestBuild.previewUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <Eye size={12} /> Preview
                    </a>
                  )}
                  {latestBuild.pullRequestUrl && (
                    <a
                      className="secondary-action"
                      href={latestBuild.pullRequestUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <GitPullRequest size={12} /> Draft PR
                    </a>
                  )}
                </div>
              </section>
            )}
          </>
        )}
        {tab === "targeting" && (
          <>
            <section className="detail-section">
              <div className="detail-section__title">
                <Flag size={13} /> Stable flag <span>default off</span>
              </div>
              <div className="detail-section__body">
                <dl className="contract-grid">
                  <div>
                    <dt>Flag key</dt>
                    <dd>
                      <span className="scope-code">
                        {details.feature?.key ?? "Created after a valid patch"}
                      </span>
                    </dd>
                  </div>
                  <div>
                    <dt>Provider</dt>
                    <dd>
                      Vercel Flags behind the Feedback Box provider adapter
                    </dd>
                  </div>
                  <div>
                    <dt>Kill switch</dt>
                    <dd>
                      {details.feature?.status === "killed"
                        ? "Active"
                        : "Ready"}
                    </dd>
                  </div>
                </dl>
              </div>
            </section>
            <section className="detail-section">
              <div className="detail-section__title">
                <Target size={13} /> Explicit targets{" "}
                <span>{details.targets.length}</span>
              </div>
              <div className="detail-section__body">
                {details.targets.length === 0 ? (
                  <p>No target exists before feature generation.</p>
                ) : (
                  details.targets.map((target) => (
                    <div className="evidence-row" key={target.id}>
                      <span className="provider-mark">
                        <Target size={11} />
                      </span>
                      <div>
                        <strong>{JSON.stringify(target.scope)}</strong>
                        <span>
                          {target.enabled
                            ? "Enabled"
                            : (target.disabledReason ?? "Default off")}
                        </span>
                      </div>
                      <span
                        className="status-pill"
                        data-tone={target.enabled ? "success" : "neutral"}
                      >
                        {target.enabled ? "on" : "off"}
                      </span>
                      {canManageTargeting && details.feature ? (
                        <button
                          type="button"
                          className="secondary-action"
                          onClick={() =>
                            onFeatureAction(
                              target.enabled
                                ? "disable_target"
                                : "enable_target",
                              target.id,
                            )
                          }
                        >
                          {target.enabled ? "Disable" : "Enable"}
                        </button>
                      ) : null}
                    </div>
                  ))
                )}
                {canManageTargeting &&
                details.feature &&
                !details.targets.some(
                  (target) => target.scope.kind === "core",
                ) ? (
                  <button
                    type="button"
                    className="secondary-action"
                    style={{ marginTop: 9 }}
                    onClick={() => onFeatureAction("promote_core")}
                  >
                    <Users size={12} /> Prepare core promotion
                  </button>
                ) : null}
              </div>
            </section>
          </>
        )}
        {tab === "history" && (
          <section className="detail-section">
            <div className="detail-section__title">
              <Pulse size={13} /> Auditable status history{" "}
              <span>{details.events.length} events</span>
            </div>
            <div className="detail-section__body">
              {[...details.events].reverse().map((event) => (
                <div className="audit-line" key={event.id}>
                  <span className="audit-dot" />
                  <div>
                    <strong>{event.label}</strong>
                    <span>
                      {new Date(event.createdAt).toLocaleString()} ·{" "}
                      {event.actorType}
                      {event.detail ? ` · ${event.detail}` : ""}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
      {needsDecision && canReview ? (
        <footer className="action-bar">
          <button
            type="button"
            className="secondary-action"
            disabled={deciding}
            onClick={() => onDecision("request_changes")}
          >
            <Wrench size={12} /> Changes
          </button>
          <button
            type="button"
            className="secondary-action"
            disabled={deciding}
            onClick={() => onDecision("reject")}
          >
            <X size={12} /> Reject
          </button>
          <button
            type="button"
            className="primary-action"
            disabled={deciding}
            onClick={() => onDecision("approve")}
          >
            <Check size={12} weight="bold" />{" "}
            {details.builds.length ? "Approve review" : "Authorize generation"}
          </button>
        </footer>
      ) : null}
    </aside>
  );
}

function FeaturesView({
  snapshot,
  onAction,
  canManage,
}: {
  snapshot: DashboardSnapshot;
  onAction(feature: Feature, action: FeatureAction, targetId?: string): void;
  canManage: boolean;
}) {
  return (
    <div className="feature-grid">
      {snapshot.features.map((feature) => {
        const targets = snapshot.targets.filter(
          (target) => target.featureId === feature.id,
        );
        return (
          <article className="feature-card" key={feature.id}>
            <div className="feature-card__top">
              <span className="provider-mark">
                <Flag size={12} />
              </span>
              <h3>{feature.name}</h3>
              <span className="status-pill" data-tone={tone(feature.status)}>
                {feature.status}
              </span>
            </div>
            <p>{feature.description}</p>
            <div className="feature-meta">
              <span>
                <Target size={11} />{" "}
                {targets.filter((target) => target.enabled).length}/
                {targets.length} targets
              </span>
              <span>
                <Users size={11} /> {feature.sevenDayActiveUsers} active / 7d
              </span>
              {canManage ? (
                <button
                  type="button"
                  className="secondary-action"
                  style={{ marginLeft: "auto", minHeight: 26 }}
                  onClick={() =>
                    onAction(
                      feature,
                      feature.status === "killed" ? "restore" : "kill",
                    )
                  }
                >
                  {feature.status === "killed"
                    ? "Restore safely"
                    : "Kill switch"}
                </button>
              ) : null}
            </div>
          </article>
        );
      })}
    </div>
  );
}

export function DashboardShell({
  initialSnapshot,
  operator,
}: DashboardShellProps) {
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [section, setSection] = useState<Section>("inbox");
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(
    initialSnapshot.requests.find((request) => request.unreadByTeam)?.id ??
      initialSnapshot.requests[0]?.id,
  );
  const [details, setDetails] = useState<RequestDetails | null>(null);
  const [loading, setLoading] = useState(Boolean(selectedId));
  const [detailTab, setDetailTab] = useState<DetailTab>("contract");
  const [deciding, setDeciding] = useState(false);
  const [toast, setToast] = useState<string>();
  const canReview = ["owner", "admin", "reviewer"].includes(operator.role);
  const canManageTargeting = ["owner", "admin"].includes(operator.role);

  const refreshSnapshot = async () => {
    const response = await fetch("/api/operator/dashboard", {
      cache: "no-store",
    });
    if (!response.ok) throw new Error("Could not refresh the control plane.");
    const result = (await response.json()) as { snapshot: DashboardSnapshot };
    setSnapshot(result.snapshot);
  };
  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    fetch(`/api/operator/requests/${selectedId}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load the request.");
        setDetails((await response.json()) as RequestDetails);
      })
      .catch((error: Error) => {
        if (error.name !== "AbortError") setToast(error.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [selectedId]);
  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(undefined), 4_000);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  const filteredRequests = useMemo(
    () =>
      snapshot.requests.filter((request) => {
        const matchesQuery =
          `${request.title} ${request.summary} ${request.hostUserId}`
            .toLowerCase()
            .includes(query.toLowerCase());
        if (!matchesQuery) return false;
        if (filter === "review")
          return (
            request.status === "team_review" ||
            request.status === "user_approved"
          );
        if (filter === "builds")
          return ["building", "validating", "preview_ready"].includes(
            request.status,
          );
        if (filter === "protected")
          return ["spec_only", "rejected"].includes(request.status);
        return true;
      }),
    [filter, query, snapshot.requests],
  );
  const clusterName = (request: WishRequest) =>
    snapshot.clusters.find((cluster) => cluster.id === request.clusterId)
      ?.label ?? (request.preference ? "Personal preference" : "Unclustered");

  const decision = async (value: "approve" | "reject" | "request_changes") => {
    if (!selectedId) return;
    setDeciding(true);
    try {
      const response = await fetch(
        `/api/operator/requests/${selectedId}/decision`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            decision: value,
            note:
              value === "approve"
                ? "Reviewed against the confirmed contract and policy evidence."
                : "Needs team follow-up.",
          }),
        },
      );
      const payload = (await response.json()) as { message?: string };
      if (!response.ok)
        throw new Error(payload.message ?? "The decision failed.");
      await Promise.all([
        refreshSnapshot(),
        fetch(`/api/operator/requests/${selectedId}`, { cache: "no-store" })
          .then((item) => item.json())
          .then((item) => setDetails(item as RequestDetails)),
      ]);
      setToast(
        value === "approve"
          ? "Approval recorded. The next gated step has started."
          : "Decision recorded in the audit history.",
      );
    } catch (error) {
      setToast(error instanceof Error ? error.message : "The decision failed.");
    } finally {
      setDeciding(false);
    }
  };
  const featureAction = async (
    feature: Feature,
    action: FeatureAction,
    targetId?: string,
  ) => {
    try {
      const response = await fetch(
        `/api/operator/features/${feature.id}/action`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, targetId }),
        },
      );
      const payload = (await response.json()) as { message?: string };
      if (!response.ok)
        throw new Error(payload.message ?? "Feature action failed.");
      const refreshDetails = selectedId
        ? fetch(`/api/operator/requests/${selectedId}`, { cache: "no-store" })
            .then((item) => item.json())
            .then((item) => setDetails(item as RequestDetails))
        : Promise.resolve();
      await Promise.all([refreshSnapshot(), refreshDetails]);
      const messages: Record<FeatureAction, string> = {
        kill: `${feature.name} is now off for every target.`,
        restore: `${feature.name} restored with targeting still off.`,
        enable_target: "Target enabled after deployment and conflict checks.",
        disable_target: "Target disabled immediately.",
        promote_core: "A default-off core target is ready for approval.",
      };
      setToast(messages[action]);
    } catch (error) {
      setToast(
        error instanceof Error ? error.message : "Feature action failed.",
      );
    }
  };

  const nav: Array<{
    id: Section;
    label: string;
    icon: React.ReactNode;
    count?: number;
  }> = [
    {
      id: "inbox",
      label: "Request inbox",
      icon: <ListBullets size={15} />,
      count: snapshot.requests.filter((request) => request.unreadByTeam).length,
    },
    {
      id: "clusters",
      label: "Wish clusters",
      icon: <Stack size={15} />,
      count: snapshot.clusters.length,
    },
    {
      id: "features",
      label: "Feature library",
      icon: <Flag size={15} />,
      count: snapshot.features.length,
    },
    { id: "audit", label: "Audit history", icon: <Pulse size={15} /> },
    { id: "policies", label: "Policies", icon: <ShieldCheck size={15} /> },
  ];
  const heading: Record<Section, [string, string]> = {
    inbox: [
      "Wish operations",
      "Private, confirmed requests move through policy, generation, preview, engineering review, merge, and explicit targeting.",
    ],
    clusters: [
      "Semantic wish clusters",
      "Similar private requests map to one reusable Feature instead of creating duplicate code or per-user forks.",
    ],
    features: [
      "Targeted feature library",
      "One shared codebase, stable default-off flags, explicit entities, usage, and immediate kill switches.",
    ],
    audit: [
      "Immutable audit history",
      "Every policy decision, attempt, approval, webhook, deployment, and targeting change remains attributable.",
    ],
    policies: [
      "NaatiAce pilot policy",
      "Safe personal controls can move quickly; protected exam, account, payment, and privacy surfaces cannot.",
    ],
  };
  return (
    <div className="app-shell">
      <aside className="side-nav">
        <div className="brand-lockup">
          <span className="brand-symbol">
            <Sparkle size={16} weight="fill" />
          </span>
          <div className="brand-copy">
            <strong>Feedback Box</strong>
            <span>Control plane</span>
          </div>
        </div>
        <div className="nav-section-label">Workspace</div>
        {nav.slice(0, 3).map((item) => (
          <button
            type="button"
            className="nav-item"
            data-active={section === item.id}
            key={item.id}
            onClick={() => setSection(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.count !== undefined && (
              <b className="nav-count">{item.count}</b>
            )}
          </button>
        ))}
        <div className="nav-section-label">Governance</div>
        {nav.slice(3).map((item) => (
          <button
            type="button"
            className="nav-item"
            data-active={section === item.id}
            key={item.id}
            onClick={() => setSection(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
        <a className="nav-item" href="/demo/naatiace">
          <GridFour size={15} />
          <span>NaatiAce demo</span>
        </a>
        <div className="pilot-meter">
          <div className="pilot-meter__top">
            Pilot exit{" "}
            <span>{snapshot.metrics.mergedTargetedFeatures}/3 merged</span>
          </div>
          <div className="pilot-meter__bar">
            <span />
          </div>
          <p>
            Seeded safety routes are loaded. Organic milestones remain measured
            separately.
          </p>
        </div>
        <div className="operator-card">
          <span className="operator-avatar">MY</span>
          <div>
            <strong>Maya Young</strong>
            <span>
              {operator.role}
              {operator.demo ? " · demo" : ""}
            </span>
          </div>
        </div>
      </aside>
      <main className="main-stage">
        <header className="topbar">
          <h1>NaatiAce</h1>
          <span className="topbar-subtitle">Invite-only pilot</span>
          <div className="topbar-actions">
            <label className="search-box">
              <MagnifyingGlass size={13} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search private wishes"
              />
            </label>
            <span className="env-chip">Pilot safe</span>
            <button
              className="filter-button"
              type="button"
              aria-label="Settings"
            >
              <GearSix size={14} />
            </button>
          </div>
        </header>
        <div className="dashboard-content">
          <div className="page-heading">
            <div className="page-heading__copy">
              <div className="eyebrow">
                <Sparkle size={11} weight="fill" /> Wish → working feature
              </div>
              <h2>{heading[section][0]}</h2>
              <p>{heading[section][1]}</p>
            </div>
            <Link className="primary-action" href="/demo/naatiace">
              <CursorClick size={13} /> Open NaatiAce pilot
            </Link>
          </div>
          {section === "inbox" && (
            <>
              <section className="metrics-strip">
                <Metric
                  icon={<PaperPlaneTilt size={12} />}
                  label="Organic wishes"
                  value={snapshot.metrics.organicWishes}
                  note="of 20 exit goal"
                  progress={(snapshot.metrics.organicWishes / 20) * 100}
                />
                <Metric
                  icon={<Fingerprint size={12} />}
                  label="Build-eligible contracts"
                  value={snapshot.metrics.confirmedBuildEligible}
                  note="of 10 exit goal"
                  progress={
                    (snapshot.metrics.confirmedBuildEligible / 10) * 100
                  }
                />
                <Metric
                  icon={<Eye size={12} />}
                  label="Interactive previews"
                  value={snapshot.metrics.interactivePreviews}
                  note="of 5 exit goal"
                  progress={(snapshot.metrics.interactivePreviews / 5) * 100}
                />
                <Metric
                  icon={<TrendUp size={12} />}
                  label="Median to preview"
                  value={`${snapshot.metrics.medianHoursToPreview}h`}
                  note="under 1 workday"
                  progress={Math.max(
                    0,
                    100 - (snapshot.metrics.medianHoursToPreview / 8) * 100,
                  )}
                />
              </section>
              <section className="workspace">
                <div className="queue">
                  <div className="queue-toolbar">
                    <strong>Private request queue</strong>
                    <div className="segmented">
                      {[
                        ["all", "All"],
                        ["review", "Needs review"],
                        ["builds", "Builds"],
                        ["protected", "Protected"],
                      ].map(([id, name]) => (
                        <button
                          type="button"
                          className="segment"
                          data-active={filter === id}
                          key={id}
                          onClick={() => setFilter(id)}
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                    <span className="toolbar-spacer" />
                    <button type="button" className="filter-button">
                      <Funnel size={12} />
                    </button>
                  </div>
                  {filteredRequests.length === 0 ? (
                    <div className="empty-queue">
                      <div>
                        <Archive size={28} />
                        <p>No wishes match this view.</p>
                      </div>
                    </div>
                  ) : (
                    <ul className="request-list">
                      {filteredRequests.map((request) => (
                        <li key={request.id}>
                          <button
                            type="button"
                            className="request-row"
                            data-selected={selectedId === request.id}
                            onClick={() => {
                              setLoading(true);
                              setSelectedId(request.id);
                              setDetailTab("contract");
                            }}
                          >
                            <span className="request-avatar">
                              {initials(request.hostUserId)}
                            </span>
                            <span className="request-main">
                              <strong>{request.title}</strong>
                              <span>{request.summary}</span>
                            </span>
                            <span className="request-cluster">
                              {clusterName(request)}
                            </span>
                            <span>
                              <span
                                className="status-pill"
                                data-tone={tone(request.status)}
                              >
                                {label(request.status)}
                              </span>
                              <span className="request-age">
                                {relativeTime(request.lastActivityAt)}
                              </span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <RequestDetailPane
                  details={details}
                  loading={loading}
                  tab={detailTab}
                  onTab={setDetailTab}
                  onDecision={(value) => void decision(value)}
                  deciding={deciding}
                  canReview={canReview}
                  canManageTargeting={canManageTargeting}
                  onFeatureAction={(action, targetId) => {
                    if (details?.feature) {
                      void featureAction(details.feature, action, targetId);
                    }
                  }}
                />
              </section>
            </>
          )}
          {section === "clusters" && (
            <div className="feature-grid">
              {snapshot.clusters.map((cluster) => (
                <article className="feature-card" key={cluster.id}>
                  <div className="feature-card__top">
                    <span className="provider-mark">
                      <Stack size={12} />
                    </span>
                    <h3>{cluster.label}</h3>
                    <span className="status-pill" data-tone="neutral">
                      {cluster.requestIds.length} wishes
                    </span>
                  </div>
                  <p>{cluster.summary}</p>
                  <div className="feature-meta">
                    <span>
                      <Fingerprint size={11} /> tenant-scoped pgvector
                    </span>
                    <span>
                      <Flag size={11} />{" "}
                      {cluster.reusableFeatureId
                        ? "Reusable feature"
                        : "Unmapped"}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          )}
          {section === "features" && (
            <FeaturesView
              snapshot={snapshot}
              canManage={canManageTargeting}
              onAction={(feature, action, targetId) =>
                void featureAction(feature, action, targetId)
              }
            />
          )}
          {section === "audit" && (
            <section
              className="workspace"
              style={{ display: "block", minHeight: 0 }}
            >
              <div className="queue-toolbar">
                <strong>Latest governance events</strong>
                <span className="toolbar-spacer" />
                <span className="env-chip">1-year lifecycle retention</span>
              </div>
              <div style={{ padding: 17 }}>
                {[...snapshot.audit].reverse().map((event) => (
                  <div className="audit-line" key={event.id}>
                    <span className="audit-dot" />
                    <div>
                      <strong>{event.action}</strong>
                      <span>
                        {event.entityType} · {event.entityId} ·{" "}
                        {event.actorType} ·{" "}
                        {new Date(event.createdAt).toLocaleString()}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
          {section === "policies" && (
            <div className="policy-grid">
              <section className="policy-column">
                <h3>Auto-build within budget</h3>
                <ul>
                  <li>Personal themes and layout</li>
                  <li>Study-mode controls</li>
                  <li>No new dependencies</li>
                  <li>≤12 files / ≤800 lines</li>
                  <li>30-minute sandbox cap</li>
                </ul>
              </section>
              <section className="policy-column" data-tone="review">
                <h3>Human authorization</h3>
                <ul>
                  <li>Reusable shared behavior</li>
                  <li>Bug fixes and recording UI</li>
                  <li>Dependency additions</li>
                  <li>User preview approval</li>
                  <li>Engineer GitHub merge</li>
                </ul>
              </section>
              <section className="policy-column" data-tone="blocked">
                <h3>Spec-only or rejected</h3>
                <ul>
                  <li>Scoring and rubrics</li>
                  <li>Auth, billing, entitlements</li>
                  <li>Privacy and recordings</li>
                  <li>Mock-exam constraints</li>
                  <li>Bypass or cross-user access</li>
                </ul>
              </section>
            </div>
          )}
        </div>
      </main>
      {toast && (
        <div className="toast">
          <CheckCircle size={15} weight="fill" />
          {toast}
        </div>
      )}
    </div>
  );
}
