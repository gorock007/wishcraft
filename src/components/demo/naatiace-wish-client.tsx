"use client";

import dynamic from "next/dynamic";

const NaatiAceWishWidget = dynamic(() => import("./naatiace-wish-widget"), {
  ssr: false,
});

export function NaatiAceWishClient({ token }: { token: string }) {
  return <NaatiAceWishWidget token={token} />;
}
