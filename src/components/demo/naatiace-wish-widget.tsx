"use client";

import { FeedbackBoxProvider, WishButton } from "@feedbackbox/react";

export default function NaatiAceWishWidget({ token }: { token: string }) {
  return (
    <FeedbackBoxProvider
      token={token}
      productName="NaatiAce"
      brandName="Wish"
      context={() => ({
        route: window.location.pathname,
        appVersion: "2.18.4-pilot",
        language: "English",
        plan: "paid",
        recentEvents: [
          {
            name: "route_changed",
            at: new Date().toISOString(),
            properties: { route: window.location.pathname } as Record<
              string,
              string | number | boolean
            >,
          },
          {
            name: "practice_completed",
            at: new Date(Date.now() - 32 * 60_000).toISOString(),
            properties: { mode: "study", language: "English" } as Record<
              string,
              string | number | boolean
            >,
          },
        ],
      })}
    >
      <WishButton />
    </FeedbackBoxProvider>
  );
}
