import { currentOperator } from "@/lib/auth/operator";
import { repository } from "@/lib/store";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";

export const metadata = { title: "NaatiAce Control Plane" };
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const operator = await currentOperator({
    redirectToSignIn: true,
    redirectToOrganizationSelection: true,
  });
  const snapshot = await repository.dashboard(operator);
  return (
    <DashboardShell
      initialSnapshot={snapshot}
      operator={{
        userId: operator.userId,
        role: operator.role,
        demo: operator.demo,
      }}
    />
  );
}
