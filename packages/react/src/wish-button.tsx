"use client";

import {
  ArrowLeft,
  Camera,
  Check,
  CheckCircle,
  ClockCounterClockwise,
  Code,
  CursorClick,
  Eye,
  Lightbulb,
  LockKey,
  MagicWand,
  PaperPlaneTilt,
  ShieldCheck,
  Sparkle,
  X,
} from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  RequestContract,
  RequestDetails,
  SelectedElementMetadata,
  WishRequest,
} from "@feedbackbox/core";
import { captureSingleFrame, selectPageElement } from "./capture";
import { MaskEditor } from "./mask-editor";
import { useFeedbackBox } from "./provider";
import { widgetStyles } from "./styles";

type View = "compose" | "history" | "detail";

const activeStatuses = new Set([
  "clarifying",
  "contract_ready",
  "user_confirmed",
  "building",
  "validating",
  "preview_ready",
  "user_approved",
  "team_review",
  "merged",
]);

function statusTone(
  status: WishRequest["status"],
): "active" | "success" | "blocked" | "neutral" {
  if (["enabled", "verified", "closed"].includes(status)) return "success";
  if (["failed", "rejected", "spec_only"].includes(status)) return "blocked";
  if (activeStatuses.has(status)) return "active";
  return "neutral";
}

function statusLabel(status: WishRequest["status"]): string {
  const labels: Partial<Record<WishRequest["status"], string>> = {
    contract_ready: "Contract ready",
    user_confirmed: "Confirmed",
    preview_ready: "Preview ready",
    user_approved: "You approved",
    team_review: "Team review",
    revision_requested: "Revision requested",
    spec_only: "Specification only",
  };
  return labels[status] ?? status.replaceAll("_", " ");
}

function scopeLabel(contract: RequestContract): string {
  if (contract.targetScope.kind === "user") return "Only my account";
  if (contract.targetScope.kind === "workspace") return "My workspace";
  if (contract.targetScope.kind === "cohort")
    return contract.targetScope.cohort;
  return "Core product";
}

function Loading({
  label = "Loading your private wishes…",
}: {
  label?: string;
}) {
  return (
    <div className="fb-loading" role="status">
      <div>
        <div className="fb-spinner" aria-hidden="true" />
        <span>{label}</span>
      </div>
    </div>
  );
}

function ContractCard({ contract }: { contract: RequestContract }) {
  return (
    <section className="fb-section fb-contract">
      <div className="fb-section__head">
        <Code size={15} weight="bold" /> Confirmed contract
        <span>v{contract.version}</span>
      </div>
      <div className="fb-section__body">
        <dl>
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
              <span className="fb-scope">{scopeLabel(contract)}</span>
            </dd>
          </div>
          <div>
            <dt>Acceptance checks</dt>
            <dd>
              <ul className="fb-checks">
                {contract.acceptanceChecks.map((check) => (
                  <li key={check}>
                    <CheckCircle size={14} weight="fill" /> <span>{check}</span>
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}

interface DetailProps {
  details: RequestDetails;
  busy: boolean;
  onBack(): void;
  onMessage(message: string): Promise<void>;
  onConfirm(contractId: string): Promise<void>;
  onPreviewDecision(
    decision: "approve" | "revise" | "reject",
    note?: string,
  ): Promise<void>;
}

function WishDetail({
  details,
  busy,
  onBack,
  onMessage,
  onConfirm,
  onPreviewDecision,
}: DetailProps) {
  const [answer, setAnswer] = useState("");
  const [revision, setRevision] = useState("");
  const [showRevision, setShowRevision] = useState(false);
  const request = details.request;
  const contract = details.contracts.find(
    (item) => item.id === request.currentContractId,
  );
  const latestAssistant = [...details.messages]
    .reverse()
    .find((item) => item.role === "assistant");
  const preview = details.builds.find((build) => build.previewUrl)?.previewUrl;
  return (
    <div>
      <button type="button" className="fb-back" onClick={onBack}>
        <ArrowLeft size={13} weight="bold" /> Back to my wishes
      </button>
      <div className="fb-history__top">
        <h2 className="fb-detail-title">{request.title}</h2>
        <span className="fb-status" data-tone={statusTone(request.status)}>
          {statusLabel(request.status)}
        </span>
      </div>
      <p className="fb-detail-summary">{request.summary}</p>

      {request.status === "clarifying" && (
        <section className="fb-section">
          <div className="fb-section__head">
            <Sparkle size={15} weight="fill" /> A few focused questions
          </div>
          <div className="fb-section__body">
            <div className="fb-followups" style={{ whiteSpace: "pre-line" }}>
              {latestAssistant?.body}
            </div>
            <label className="fb-label" htmlFor="fb-followup">
              Your answers
            </label>
            <textarea
              id="fb-followup"
              className="fb-textarea fb-textarea--short"
              value={answer}
              onChange={(event) => setAnswer(event.target.value)}
              placeholder="Answer in your own words…"
            />
            <button
              type="button"
              className="fb-button fb-button--primary fb-button--full"
              style={{ marginTop: 9 }}
              disabled={busy || answer.trim().length < 3}
              onClick={() => void onMessage(answer).then(() => setAnswer(""))}
            >
              <PaperPlaneTilt size={16} weight="bold" /> Create my contract
            </button>
          </div>
        </section>
      )}

      {contract && <ContractCard contract={contract} />}

      {request.status === "contract_ready" && contract && (
        <div style={{ marginTop: 10 }}>
          <button
            type="button"
            className="fb-button fb-button--accent fb-button--full"
            disabled={busy}
            onClick={() => void onConfirm(contract.id)}
          >
            <Check size={16} weight="bold" /> Confirm scope and checks
          </button>
          <p className="fb-note">
            Confirmation freezes this version. Revisions create a new one.
          </p>
        </div>
      )}

      {preview &&
        ["preview_ready", "user_approved", "team_review"].includes(
          request.status,
        ) && (
          <section className="fb-section fb-preview">
            <div className="fb-section__body">
              <div className="fb-preview__frame">
                <div className="fb-preview__icon">
                  <Eye size={19} weight="bold" />
                </div>
                <div className="fb-preview__copy">
                  <strong>Private interactive preview</strong>
                  <span>Synthetic data · no production secrets</span>
                </div>
                <button
                  type="button"
                  className="fb-button"
                  onClick={() =>
                    window.open(preview, "_blank", "noopener,noreferrer")
                  }
                >
                  Open
                </button>
              </div>
              {request.status === "preview_ready" && !showRevision && (
                <div className="fb-button-row" style={{ marginTop: 11 }}>
                  <button
                    type="button"
                    className="fb-button"
                    onClick={() => setShowRevision(true)}
                  >
                    Request revision
                  </button>
                  <button
                    type="button"
                    className="fb-button fb-button--accent"
                    disabled={busy}
                    onClick={() => void onPreviewDecision("approve")}
                  >
                    Approve preview
                  </button>
                </div>
              )}
              {showRevision && (
                <div style={{ marginTop: 10 }}>
                  <label className="fb-label" htmlFor="fb-revision">
                    What should change?
                  </label>
                  <textarea
                    id="fb-revision"
                    className="fb-textarea fb-textarea--short"
                    value={revision}
                    onChange={(event) => setRevision(event.target.value)}
                  />
                  <div className="fb-button-row" style={{ marginTop: 8 }}>
                    <button
                      type="button"
                      className="fb-button"
                      onClick={() => setShowRevision(false)}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="fb-button fb-button--primary"
                      disabled={revision.trim().length < 3 || busy}
                      onClick={() => void onPreviewDecision("revise", revision)}
                    >
                      Send revision
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

      {request.status === "rejected" && (
        <div className="fb-error" style={{ marginTop: 12 }}>
          <ShieldCheck size={17} weight="fill" />
          <span>
            {latestAssistant?.body ??
              "This wish conflicts with the product safety policy. No build ran."}
          </span>
        </div>
      )}

      {request.status === "spec_only" && (
        <section className="fb-section">
          <div className="fb-section__head">
            <ShieldCheck size={15} weight="fill" /> Protected product area
          </div>
          <div className="fb-section__body" style={{ fontSize: 12 }}>
            This is preserved as an engineering-ready specification. Feedback
            Box will not generate code for scoring, authentication, billing,
            privacy, or destructive data changes.
          </div>
        </section>
      )}

      <section className="fb-section">
        <div className="fb-section__head">
          <ClockCounterClockwise size={15} weight="bold" /> Status history
          <span>{details.events.length} milestones</span>
        </div>
        <div className="fb-section__body">
          <ol className="fb-timeline">
            {[...details.events].reverse().map((event) => (
              <li key={event.id}>
                <span className="fb-timeline__dot" />
                <div>
                  <strong>{event.label}</strong>
                  <span>
                    {new Date(event.createdAt).toLocaleString(undefined, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </span>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  );
}

export interface WishButtonProps {
  defaultOpen?: boolean;
}

export function WishButton({ defaultOpen = false }: WishButtonProps) {
  const client = useFeedbackBox();
  const [open, setOpen] = useState(defaultOpen);
  const [view, setView] = useState<View>("compose");
  const [prompt, setPrompt] = useState("");
  const [history, setHistory] = useState<WishRequest[]>([]);
  const [details, setDetails] = useState<RequestDetails | null>(null);
  const [selectedElement, setSelectedElement] =
    useState<SelectedElementMetadata>();
  const [captureSource, setCaptureSource] = useState<string>();
  const [capturePreview, setCapturePreview] = useState<string>();
  const [captureBlob, setCaptureBlob] = useState<Blob>();
  const [masking, setMasking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [error, setError] = useState<string>();

  const refresh = useCallback(
    async (requestId: string) => {
      const next = await client.get(requestId);
      setDetails(next);
      return next;
    },
    [client],
  );

  useEffect(() => {
    if (
      !open ||
      view !== "detail" ||
      !details ||
      !activeStatuses.has(details.request.status)
    )
      return;
    const interval = window.setInterval(
      () => void refresh(details.request.id).catch(() => undefined),
      3_500,
    );
    return () => window.clearInterval(interval);
  }, [details, open, refresh, view]);

  const loadHistory = async () => {
    setView("history");
    setLoadingHistory(true);
    setError(undefined);
    try {
      setHistory(await client.list());
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not load your wishes.",
      );
    } finally {
      setLoadingHistory(false);
    }
  };
  const openDetail = async (id: string) => {
    setView("detail");
    setBusy(true);
    setError(undefined);
    try {
      await refresh(id);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not load this wish.",
      );
    } finally {
      setBusy(false);
    }
  };
  const chooseElement = async () => {
    setError(undefined);
    try {
      setSelectedElement(await selectPageElement());
    } catch (caught) {
      if (caught instanceof Error && !caught.message.includes("cancelled"))
        setError(caught.message);
    }
  };
  const capture = async () => {
    setError(undefined);
    try {
      const source = await captureSingleFrame();
      setCaptureSource(source);
      setMasking(true);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Screen capture failed.",
      );
    }
  };
  const submit = async () => {
    if (prompt.trim().length < 8) return;
    setBusy(true);
    setError(undefined);
    try {
      const attachmentIds = captureBlob
        ? [await client.uploadCapture(captureBlob)]
        : [];
      const context = client.context();
      const result = await client.create({
        ...context,
        recentEvents: context.recentEvents ?? [],
        prompt: prompt.trim(),
        selectedElement,
        attachmentIds,
      });
      await openDetail(result.request.id);
      setPrompt("");
      setSelectedElement(undefined);
      setCaptureBlob(undefined);
      setCapturePreview(undefined);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Your wish could not be sent.",
      );
    } finally {
      setBusy(false);
    }
  };
  const message = async (value: string) => {
    if (!details) return;
    setBusy(true);
    setError(undefined);
    try {
      setDetails(await client.message(details.request.id, value));
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Your answer could not be saved.",
      );
    } finally {
      setBusy(false);
    }
  };
  const confirm = async (contractId: string) => {
    if (!details) return;
    setBusy(true);
    setError(undefined);
    try {
      setDetails(await client.confirm(details.request.id, contractId));
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "The contract could not be confirmed.",
      );
    } finally {
      setBusy(false);
    }
  };
  const decidePreview = async (
    decision: "approve" | "revise" | "reject",
    note?: string,
  ) => {
    if (!details) return;
    setBusy(true);
    setError(undefined);
    try {
      await client.previewDecision(details.request.id, decision, note);
      await refresh(details.request.id);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "The preview decision could not be saved.",
      );
    } finally {
      setBusy(false);
    }
  };
  const canSubmit = prompt.trim().length >= 8 && !busy;
  const elementLabel = useMemo(
    () =>
      selectedElement?.ariaLabel ||
      selectedElement?.text ||
      selectedElement?.tag,
    [selectedElement],
  );

  return (
    <div className="fb-root" data-feedbackbox-ignore>
      <style>{widgetStyles}</style>
      {open && (
        <aside
          className="fb-panel"
          role="dialog"
          aria-modal="false"
          aria-label={`${client.brandName} feedback`}
        >
          <header className="fb-header">
            <div className="fb-mark">
              <MagicWand size={18} weight="fill" />
            </div>
            <div className="fb-header__copy">
              <strong>{client.brandName}</strong>
              <span>Private to you and the {client.productName} team</span>
            </div>
            <button
              type="button"
              className="fb-icon-button"
              aria-label="Close feedback"
              onClick={() => setOpen(false)}
            >
              <X size={18} />
            </button>
          </header>
          <nav className="fb-tabs" aria-label="Wish views">
            <button
              type="button"
              className="fb-tab"
              data-active={view === "compose"}
              onClick={() => setView("compose")}
            >
              New wish
            </button>
            <button
              type="button"
              className="fb-tab"
              data-active={view === "history" || view === "detail"}
              onClick={() => void loadHistory()}
            >
              My features
            </button>
          </nav>
          <div
            className={`fb-body${view === "history" ? "fb-body--flush" : ""}`}
          >
            {error && (
              <div className="fb-error" role="alert">
                <ShieldCheck size={17} weight="fill" />
                <span>{error}</span>
              </div>
            )}
            {view === "compose" && (
              <div>
                <div className="fb-kicker">
                  <Sparkle size={13} weight="fill" /> Wish to working feature
                </div>
                <h2 className="fb-title">
                  What do you wish {client.productName} could do?
                </h2>
                <p className="fb-intro">
                  Describe the outcome. We’ll clarify the scope, protect the
                  rules, and show you a safe preview when it’s buildable.
                </p>
                <label className="fb-label" htmlFor="fb-wish-prompt">
                  Your wish
                </label>
                <textarea
                  id="fb-wish-prompt"
                  className="fb-textarea"
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                  placeholder="I wish I could filter vocabulary by the topics I got wrong this week…"
                  maxLength={5000}
                />
                <div className="fb-context-actions">
                  <button
                    type="button"
                    className="fb-chip"
                    data-attached={Boolean(selectedElement)}
                    onClick={() => void chooseElement()}
                  >
                    <CursorClick size={14} weight="bold" />{" "}
                    {selectedElement
                      ? `Selected: ${elementLabel?.slice(0, 26)}`
                      : "Select element"}
                  </button>
                  <button
                    type="button"
                    className="fb-chip"
                    data-attached={Boolean(captureBlob)}
                    onClick={() => void capture()}
                  >
                    <Camera size={14} weight="bold" />{" "}
                    {captureBlob ? "Masked capture attached" : "Add screenshot"}
                  </button>
                </div>
                {capturePreview && (
                  <div className="fb-capture-preview">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={capturePreview}
                      alt="Masked screenshot attachment"
                    />
                    <button
                      type="button"
                      className="fb-icon-button"
                      aria-label="Remove capture"
                      onClick={() => {
                        setCaptureBlob(undefined);
                        setCapturePreview(undefined);
                      }}
                    >
                      <X size={15} />
                    </button>
                  </div>
                )}
                <div className="fb-privacy">
                  <LockKey size={15} weight="fill" />
                  <span>
                    Only this one-time context is sent. No session replay, voice
                    recording, production secrets, or NaatiAce cookies.
                  </span>
                </div>
                <button
                  type="button"
                  className="fb-button fb-button--accent fb-button--full"
                  disabled={!canSubmit}
                  onClick={() => void submit()}
                >
                  {busy ? (
                    <>
                      <span
                        className="fb-spinner"
                        style={{ width: 14, height: 14, margin: 0 }}
                      />{" "}
                      Preparing privately…
                    </>
                  ) : (
                    <>
                      <MagicWand size={16} weight="fill" /> Turn this into a
                      contract
                    </>
                  )}
                </button>
              </div>
            )}
            {view === "history" &&
              (loadingHistory ? (
                <Loading />
              ) : history.length === 0 ? (
                <div className="fb-empty">
                  <div>
                    <div className="fb-empty__icon">
                      <Lightbulb size={22} />
                    </div>
                    <strong>No wishes yet</strong>
                    <p>
                      Your confirmed contracts and personal features will live
                      here.
                    </p>
                    <button
                      type="button"
                      className="fb-button"
                      onClick={() => setView("compose")}
                    >
                      Make a wish
                    </button>
                  </div>
                </div>
              ) : (
                <ul className="fb-history">
                  {history.map((wish) => (
                    <li key={wish.id}>
                      <button
                        type="button"
                        className="fb-history__item"
                        onClick={() => void openDetail(wish.id)}
                      >
                        <span className="fb-history__top">
                          <strong>{wish.title}</strong>
                          <span
                            className="fb-status"
                            data-tone={statusTone(wish.status)}
                          >
                            {statusLabel(wish.status)}
                          </span>
                        </span>
                        <p>
                          {wish.featureId
                            ? "Personal feature · "
                            : "Private wish · "}
                          {new Date(wish.createdAt).toLocaleDateString()}
                        </p>
                      </button>
                    </li>
                  ))}
                </ul>
              ))}
            {view === "detail" &&
              (busy && !details ? (
                <Loading label="Opening your wish…" />
              ) : details ? (
                <WishDetail
                  details={details}
                  busy={busy}
                  onBack={() => void loadHistory()}
                  onMessage={message}
                  onConfirm={confirm}
                  onPreviewDecision={decidePreview}
                />
              ) : null)}
          </div>
          <footer className="fb-footer">
            <Sparkle size={10} weight="fill" /> Powered by{" "}
            <strong>Feedback Box</strong>
          </footer>
          {masking && captureSource && (
            <MaskEditor
              source={captureSource}
              onCancel={() => {
                setMasking(false);
                setCaptureSource(undefined);
              }}
              onSave={(blob, preview) => {
                setCaptureBlob(blob);
                setCapturePreview(preview);
                setMasking(false);
                setCaptureSource(undefined);
              }}
            />
          )}
        </aside>
      )}
      <button
        type="button"
        className="fb-launcher"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? (
          <X size={17} weight="bold" />
        ) : (
          <Sparkle size={17} weight="fill" />
        )}
        {open ? "Close" : client.brandName}
      </button>
    </div>
  );
}
