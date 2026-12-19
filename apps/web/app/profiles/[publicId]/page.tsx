import { visitorHeaders } from "../../../lib/visitor-headers";
import { PublicProfessionalProfileIdSchema } from "@devrank/contracts";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicProfileContent } from "../../../components/profile/PublicProfileContent";
import { ApiClientError, requestApi } from "../../../lib/api";
import { previewResponse } from "../../../lib/professional-profile";
import { PublicProfileHistory } from "./PublicProfileHistory";
import { ProfileUnavailable } from "./unavailable";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Shared professional profile",
  description: "A professional developer profile shared on DevRank.",
  robots: { index: false, follow: false, nocache: true, noarchive: true },
  referrer: "no-referrer",
};

export default async function PublicProfessionalProfile({
  params,
}: {
  params: Promise<{ publicId: string }>;
}) {
  const parsed = PublicProfessionalProfileIdSchema.safeParse(
    (await params).publicId,
  );
  if (!parsed.success) notFound();
  try {
    const profile = await requestApi(
      `/api/v1/public/profiles/${parsed.data}`,
      undefined,
      previewResponse,
      "GET",
      undefined,
      undefined,
      await visitorHeaders(),
    );
    return (
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto min-h-[55vh] max-w-5xl px-4 py-6 [overflow-wrap:anywhere] sm:px-6 sm:py-10"
      >
        <PublicProfileHistory>
          <PublicProfileContent profile={profile} />
        </PublicProfileHistory>
      </main>
    );
  } catch (error) {
    if (!(error instanceof ApiClientError)) throw error;
    if (error.status === 404) notFound();
    return <ProfileUnavailable temporary />;
  }
}
