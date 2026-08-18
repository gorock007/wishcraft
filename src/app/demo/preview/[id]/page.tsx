import Link from "next/link";
import { ArrowLeft, Flask, Sparkle } from "@phosphor-icons/react/dist/ssr";
import { NAATIACE_BOUNDARY } from "@/lib/auth/host";
import { repository } from "@/lib/store";
import { PreviewStage } from "@/components/demo/preview-stage";

export default async function DemoPreviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const details = await repository.requestDetails(NAATIACE_BOUNDARY, id);
  const contract = details?.contracts.find(
    (candidate) => candidate.id === details.request.currentContractId,
  );
  if (!details || !contract) {
    return (
      <main className="preview-page">
        <div className="preview-chrome">
          <div className="preview-content">
            <h1>Preview not found</h1>
            <Link href="/demo/naatiace">Return to NaatiAce</Link>
          </div>
        </div>
      </main>
    );
  }
  return (
    <main className="preview-page">
      <div className="preview-chrome">
        <div className="preview-bar">
          <span className="preview-dot" />
          <span className="preview-dot" />
          <span className="preview-dot" />
          <span className="preview-badge">
            <Flask size={11} weight="fill" /> Synthetic preview
          </span>
          <span className="preview-url">preview.feedbackbox.local/{id}</span>
        </div>
        <div className="preview-content">
          <div className="preview-head">
            <div>
              <div className="eyebrow">
                <Sparkle size={10} weight="fill" /> NaatiAce · private intent
                review
              </div>
              <h1>{details.request.title}</h1>
              <p>
                This pilot preview changes no customer repository or production
                data. Compare the confirmed behavior before approval.
              </p>
            </div>
            <span className="preview-target">
              {JSON.stringify(contract.targetScope)}
            </span>
          </div>
          <PreviewStage desiredBehavior={contract.desiredBehavior} />
          <div className="naati-pilot-banner">
            <ArrowLeft size={12} />
            <span>
              Return to the Wish panel to approve this intent or request a
              revision.
            </span>
            <Link href="/demo/naatiace">Back to NaatiAce</Link>
          </div>
        </div>
      </div>
    </main>
  );
}
