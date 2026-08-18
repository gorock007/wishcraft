"use client";

export default function GlobalError({ reset }: { reset: () => void }) {
  return (
    <html lang="en">
      <body>
        <main
          style={{
            display: "grid",
            minHeight: "100vh",
            placeItems: "center",
            padding: 24,
            background: "#f5f3ee",
            color: "#1b1b18",
            fontFamily: "system-ui, sans-serif",
          }}
        >
          <section style={{ maxWidth: 480 }}>
            <p style={{ fontSize: 13, fontWeight: 700 }}>Feedback Box</p>
            <h1>Something went wrong safely.</h1>
            <p>
              The host product is unaffected. Retry the control plane, or ask
              the team to check the correlated runtime logs.
            </p>
            <button type="button" onClick={reset}>
              Try again
            </button>
          </section>
        </main>
      </body>
    </html>
  );
}
