import Link from "next/link";
import {
  CheckCircle,
  FileCode,
  Flask,
  GitPullRequest,
  ShieldCheck,
  TerminalWindow,
} from "@phosphor-icons/react/dist/ssr";
import { NAATIACE_BOUNDARY } from "@/lib/auth/host";
import { repository } from "@/lib/store";

export default async function DemoPullRequestPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const snapshot = await repository.dashboard(NAATIACE_BOUNDARY);
  const build = snapshot.builds.find((candidate) => candidate.id === id);
  const details = build
    ? await repository.requestDetails(NAATIACE_BOUNDARY, build.requestId)
    : null;
  if (!build || !details) {
    return (
      <main className="preview-page">
        <div className="preview-chrome">
          <div className="preview-content">
            <h1>Draft PR evidence not found</h1>
            <Link href="/dashboard">Return to control plane</Link>
          </div>
        </div>
      </main>
    );
  }
  const commands = details.attempts.flatMap(
    (attempt) => attempt.output?.commands ?? [],
  );
  return (
    <main className="preview-page">
      <div className="preview-chrome">
        <div className="preview-bar">
          <span className="preview-dot" />
          <span className="preview-dot" />
          <span className="preview-dot" />
          <span className="preview-badge">
            <Flask size={11} weight="fill" /> Pilot simulation
          </span>
          <span className="preview-url">
            github.com/naatiace/naatiace/pull/demo
          </span>
        </div>
        <div className="preview-content">
          <div className="preview-head">
            <div>
              <div className="eyebrow">
                <GitPullRequest size={11} /> Draft pull request
              </div>
              <h1>{details.request.title}</h1>
              <p>
                Engineering evidence only. This simulated local PR cannot merge
                or modify NaatiAce.
              </p>
            </div>
            <span className="status-pill" data-tone="review">
              Draft
            </span>
          </div>
          <div className="policy-grid">
            <section className="policy-column">
              <h3>
                <ShieldCheck size={13} /> Safety boundary
              </h3>
              <ul>
                <li>
                  Confirmed contract {details.request.currentContractVersion}
                </li>
                <li>Base commit {build.baseCommit}</li>
                <li>Default-off stable flag</li>
                <li>Synthetic tenant only</li>
                <li>No provider or GitHub secrets</li>
              </ul>
            </section>
            <section className="policy-column">
              <h3>
                <FileCode size={13} /> Changed files
              </h3>
              <ul>
                {build.patchManifest?.changedFiles.map((file) => (
                  <li key={file.path}>
                    {file.path} (+{file.additions}/−{file.deletions})
                  </li>
                )) ?? <li>No manifest available</li>}
              </ul>
            </section>
            <section className="policy-column">
              <h3>
                <TerminalWindow size={13} /> Validation
              </h3>
              <ul>
                {commands.map((command) => (
                  <li key={command.command}>
                    <CheckCircle size={10} /> {command.command}: exit{" "}
                    {command.exitCode}
                  </li>
                ))}
              </ul>
            </section>
          </div>
          <div className="naati-pilot-banner">
            <GitPullRequest size={13} />
            <span>
              <strong>Merge authority stays in GitHub.</strong> The installed
              app does not request merge, workflow-editing, secrets, or
              administration permissions.
            </span>
            <Link href="/dashboard">Open control plane</Link>
          </div>
        </div>
      </div>
    </main>
  );
}
