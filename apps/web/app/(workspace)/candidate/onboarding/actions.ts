"use server";

import {
  PlatformSchema,
  type LinkPlatformAccount,
  type ManualPlatformStats,
  type Platform,
  type UpdateCandidateConsent,
  type UpdateCandidateProfile,
} from "@devrank/contracts";
import { apiFetch, ApiClientError, requestApi } from "../../../../lib/api";
import { getSessionToken } from "../../../../lib/session";
import {
  accountResponse,
  accountsResponse,
  candidatePath,
  challengeResponse,
  collectResponse,
  consentResponse,
  profileResponse,
  statusResponse,
  unlinkResponse,
  uploadResponse,
} from "./data";
import { validateResume } from "./forms";

export type ActionResult<T> =
  | { data: T }
  | {
      error: string;
      status: number;
      retryAt?: string;
    };

async function run<T>(
  operation: (token: string) => Promise<T>,
): Promise<ActionResult<T>> {
  const token = await getSessionToken();
  try {
    return { data: await operation(token) };
  } catch (error) {
    if (!(error instanceof ApiClientError)) throw error;
    return {
      error: error.message,
      status: error.status,
      retryAt: error.retryAt,
    };
  }
}

function platformPath(platform: Platform) {
  const parsed = PlatformSchema.safeParse(platform);
  if (!parsed.success)
    throw new ApiClientError(400, "Choose a valid platform.");
  return `${candidatePath}/platforms/${parsed.data}`;
}

export async function updateProfile(input: UpdateCandidateProfile) {
  return run((token) =>
    requestApi(
      `${candidatePath}/profile`,
      token,
      profileResponse,
      "PUT",
      input,
    ),
  );
}

export async function linkAccount(input: LinkPlatformAccount) {
  return run((token) =>
    requestApi(
      `${candidatePath}/platforms`,
      token,
      accountResponse,
      "PUT",
      input,
    ),
  );
}

export async function unlinkAccount(platform: Platform) {
  return run((token) =>
    requestApi(platformPath(platform), token, unlinkResponse, "DELETE"),
  );
}

export async function issueChallenge(platform: Platform) {
  return run((token) =>
    requestApi(
      `${platformPath(platform)}/challenge`,
      token,
      challengeResponse,
      "POST",
    ),
  );
}

export async function verifyAccount(
  platform: Platform,
  verificationToken: string,
) {
  return run((token) =>
    requestApi(
      `${platformPath(platform)}/verify`,
      token,
      accountResponse,
      "POST",
      { verificationToken },
    ),
  );
}

export async function verifyCrossLinks() {
  return run((token) =>
    requestApi(
      `${candidatePath}/platforms/github/cross-links`,
      token,
      accountsResponse,
      "POST",
    ),
  );
}

export async function updateManualStats(
  platform: Platform,
  input: ManualPlatformStats,
) {
  return run((token) =>
    requestApi(
      `${platformPath(platform)}/manual`,
      token,
      accountResponse,
      "POST",
      input,
    ),
  );
}

export async function saveConsents(input: UpdateCandidateConsent) {
  return run((token) =>
    requestApi(
      `${candidatePath}/consents`,
      token,
      consentResponse,
      "PUT",
      input,
    ),
  );
}

export async function uploadResume(form: FormData) {
  return run((token) => {
    const file = form.get("resume");
    const error = validateResume(file, 10 * 1024 * 1024);
    if (error || !(file instanceof File))
      throw new ApiClientError(400, error ?? "Choose a PDF file.");
    return requestApi(
      `${candidatePath}/resume`,
      token,
      uploadResponse,
      "POST",
      file,
    );
  });
}

export async function removeResume() {
  return run(async (token) => {
    const response = await apiFetch(`${candidatePath}/resume`, token, {
      method: "DELETE",
    });
    if (response.status !== 204)
      throw new ApiClientError(
        response.status,
        "DevRank could not delete your resume. Try again.",
      );
    return true;
  });
}

export async function startEvaluation() {
  return run((token) =>
    requestApi(`${candidatePath}/collect`, token, collectResponse, "POST", {}),
  );
}

export async function readEvaluation() {
  return run((token) =>
    requestApi(`${candidatePath}/status`, token, statusResponse),
  );
}
