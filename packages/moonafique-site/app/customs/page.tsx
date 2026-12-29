import { CommissionsPage } from "@/components/customs/commissions-page";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Commissions | Moonafique",
  description: "Explore Moonafique’s custom prints, original pet portraits, and hand-painted Grimms. See starting prices and submit a request for review.",
};

export default function CustomsPage() {
  return <CommissionsPage sandbox={process.env.GRIM_MODE === "sandbox"} />;
}
