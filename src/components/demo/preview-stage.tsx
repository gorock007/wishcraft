"use client";

import { Pause, Play, Repeat, SlidersHorizontal } from "@phosphor-icons/react";
import { useState } from "react";

export function PreviewStage({ desiredBehavior }: { desiredBehavior: string }) {
  const [featureOn, setFeatureOn] = useState(true);
  const lower = desiredBehavior.toLowerCase();
  const isTheme = /theme|dark|colour|color|layout/.test(lower);
  const isAudio = /audio|speed|repeat|study mode/.test(lower);
  const isFilter = /filter|vocabulary|result|topic/.test(lower);
  return (
    <div className="preview-stage">
      <div className="preview-controls">
        <div className="preview-toggle" aria-label="Compare preview">
          <button
            type="button"
            data-active={!featureOn}
            onClick={() => setFeatureOn(false)}
          >
            Standard
          </button>
          <button
            type="button"
            data-active={featureOn}
            onClick={() => setFeatureOn(true)}
          >
            Requested feature
          </button>
        </div>
        <span className="preview-target">synthetic-learner only</span>
      </div>
      <div className="feature-preview" data-feature={featureOn && isTheme}>
        <h2>
          {featureOn
            ? "Your requested NaatiAce experience"
            : "Standard NaatiAce experience"}
        </h2>
        <p>
          {featureOn
            ? desiredBehavior
            : "The current shared product behavior remains the default for everyone else."}
        </p>
        {isFilter && (
          <>
            <div className="filter-pills">
              <span data-active={featureOn}>Incorrect this week</span>
              <span data-active={featureOn}>Healthcare</span>
              <span>Legal</span>
              <span>Clear filters</span>
            </div>
            <div className="vocab-list">
              <div className="vocab-row">
                discharge summary <span>Needs review</span>
              </div>
              <div className="vocab-row">
                follow-up appointment <span>Needs review</span>
              </div>
              <div className="vocab-row">
                informed consent <span>Needs review</span>
              </div>
            </div>
          </>
        )}
        {isAudio && (
          <div className="audio-control">
            <span className="audio-play">
              {featureOn ? (
                <Pause size={14} weight="fill" />
              ) : (
                <Play size={14} weight="fill" />
              )}
            </span>
            <div className="audio-track">
              <span />
            </div>
            {featureOn && (
              <>
                <span className="audio-speed">0.8×</span>
                <span className="audio-speed">
                  <Repeat size={11} /> +1 repeat
                </span>
              </>
            )}
          </div>
        )}
        {!isAudio && !isFilter && !isTheme && (
          <div className="audio-control">
            <span className="audio-play">
              <SlidersHorizontal size={15} />
            </span>
            <div>
              <strong>
                {featureOn ? "Targeted behavior active" : "Default behavior"}
              </strong>
              <p>The preview fixture contains synthetic data only.</p>
            </div>
          </div>
        )}
        {isTheme && (
          <div className="filter-pills">
            <span data-active={featureOn}>Warm charcoal</span>
            <span>Readable contrast</span>
            <span>Account toggle</span>
            <span>Default off</span>
          </div>
        )}
      </div>
    </div>
  );
}
