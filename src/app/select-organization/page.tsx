import { OrganizationList } from "@clerk/nextjs";
import { redirect } from "next/navigation";

export const metadata = { title: "Select organization · Wishcraft" };
export const dynamic = "force-dynamic";

export default function SelectOrganizationPage() {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) {
    redirect("/dashboard");
  }

  return (
    <main
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: "2rem",
        background: "#f4f0e8",
      }}
    >
      <OrganizationList
        afterCreateOrganizationUrl="/dashboard"
        afterSelectOrganizationUrl="/dashboard"
        hidePersonal
        skipInvitationScreen
      />
    </main>
  );
}
