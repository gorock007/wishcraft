"use client";

import type { SelectedElementMetadata } from "@feedbackbox/core";

export async function captureSingleFrame(): Promise<string> {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    throw new Error("Screen capture is not supported by this browser.");
  }
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: true,
    audio: false,
    preferCurrentTab: true,
  } as DisplayMediaStreamOptions);
  try {
    const video = document.createElement("video");
    video.srcObject = stream;
    video.muted = true;
    await video.play();
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("The capture could not be prepared.");
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  } finally {
    stream.getTracks().forEach((track) => track.stop());
  }
}

function selectorFor(element: Element): string {
  if (element.id) return `#${CSS.escape(element.id)}`;
  const parts: string[] = [];
  let current: Element | null = element;
  while (current && current !== document.body && parts.length < 4) {
    let part = current.tagName.toLowerCase();
    const parent: Element | null = current.parentElement;
    if (parent) {
      const siblings = [...parent.children].filter(
        (item) => item.tagName === current!.tagName,
      );
      if (siblings.length > 1)
        part += `:nth-of-type(${siblings.indexOf(current) + 1})`;
    }
    parts.unshift(part);
    current = parent;
  }
  return parts.join(" > ");
}

export function selectPageElement(): Promise<SelectedElementMetadata> {
  return new Promise((resolve, reject) => {
    const highlight = document.createElement("div");
    Object.assign(highlight.style, {
      position: "fixed",
      zIndex: "2147483645",
      pointerEvents: "none",
      border: "2px solid #ff5b45",
      background: "rgba(255, 91, 69, .10)",
      borderRadius: "6px",
      boxShadow: "0 0 0 9999px rgba(16, 15, 13, .12)",
      transition: "all 80ms ease-out",
    });
    const hint = document.createElement("div");
    hint.textContent =
      "Select the part of NaatiAce your wish is about · Esc to cancel";
    Object.assign(hint.style, {
      position: "fixed",
      zIndex: "2147483646",
      top: "16px",
      left: "50%",
      transform: "translateX(-50%)",
      padding: "10px 14px",
      borderRadius: "999px",
      background: "#171512",
      color: "#fffaf2",
      font: "600 13px/1.2 system-ui, sans-serif",
      boxShadow: "0 8px 30px rgba(0,0,0,.22)",
    });
    document.body.append(highlight, hint);
    const cleanup = () => {
      highlight.remove();
      hint.remove();
      document.removeEventListener("pointermove", onMove, true);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKey, true);
    };
    const onMove = (event: PointerEvent) => {
      const target = (event.target as Element | null)?.closest(
        ":not([data-feedbackbox-ignore])",
      );
      if (!target || target.closest("[data-feedbackbox-ignore]")) return;
      const rect = target.getBoundingClientRect();
      Object.assign(highlight.style, {
        left: `${rect.left}px`,
        top: `${rect.top}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
      });
    };
    const onClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target || target.closest("[data-feedbackbox-ignore]")) return;
      event.preventDefault();
      event.stopPropagation();
      const rect = target.getBoundingClientRect();
      cleanup();
      resolve({
        tag: target.tagName.toLowerCase(),
        id: target.id || undefined,
        role: target.getAttribute("role") ?? undefined,
        ariaLabel: target.getAttribute("aria-label")?.slice(0, 240),
        text: target.textContent?.replace(/\s+/g, " ").trim().slice(0, 500),
        selector: selectorFor(target),
        rect: {
          x: Math.round(rect.x),
          y: Math.round(rect.y),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        },
      });
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      cleanup();
      reject(new Error("Element selection cancelled."));
    };
    document.addEventListener("pointermove", onMove, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKey, true);
  });
}
