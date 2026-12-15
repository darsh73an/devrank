"use server";

import {
  ApiErrorResponseSchema,
  IdSchema,
  PublishProfessionalProfileSchema,
  UpdateProfessionalProfileSchema,
} from "@devrank/contracts";
import { revalidatePath } from "next/cache";
import { ApiClientError, apiFetch, requestApi } from "../../../../lib/api";
import { runAuthenticatedAction } from "../../../../lib/authenticated-action";
import {
  candidateProfilePage,
  previewResponse,
  professionalProfilePath,
  profileResponse,
  recordInputs,
  recordResponses,
  visibilityResponse,
  type RecordSection,
} from "../../../../lib/professional-profile";

const invalid = {
  error: "Check the profile fields and try again.",
  status: 400,
};

export async function updateProfessionalDetails(input: unknown) {
  const parsed = UpdateProfessionalProfileSchema.safeParse(input);
  if (!parsed.success) return invalid;
  return runAuthenticatedAction(async (token) => {
    await requestApi(
      professionalProfilePath,
      token,
      profileResponse,
      "PUT",
      parsed.data,
    );
    revalidatePath(candidateProfilePage);
    return true;
  });
}

export async function saveProfessionalRecord(
  section: RecordSection,
  input: unknown,
  id?: string,
) {
  if (
    !Object.hasOwn(recordInputs, section) ||
    (id !== undefined && !IdSchema.safeParse(id).success)
  )
    return invalid;
  const parsed = recordInputs[section].safeParse(input);
  if (!parsed.success) return invalid;
  return runAuthenticatedAction(async (token) => {
    await requestApi<unknown>(
      `${professionalProfilePath}/${section}${id ? `/${encodeURIComponent(id)}` : ""}`,
      token,
      recordResponses[section],
      id ? "PUT" : "POST",
      parsed.data,
    );
    revalidatePath(candidateProfilePage);
    return true;
  });
}

export async function removeProfessionalRecord(
  section: RecordSection,
  id: string,
) {
  if (!Object.hasOwn(recordInputs, section) || !IdSchema.safeParse(id).success)
    return invalid;
  return runAuthenticatedAction(async (token) => {
    const response = await apiFetch(
      `${professionalProfilePath}/${section}/${encodeURIComponent(id)}`,
      token,
      { method: "DELETE" },
    );
    if (response.status !== 204) {
      const error = ApiErrorResponseSchema.safeParse(
        await response.json().catch(() => undefined),
      );
      throw new ApiClientError(
        response.status,
        response.status < 500 && error.success
          ? error.data.error.message
          : "The record could not be removed. Try again.",
      );
    }
    revalidatePath(candidateProfilePage);
    return true;
  });
}

export async function loadProfessionalPreview() {
  return runAuthenticatedAction((token) =>
    requestApi(
      `${professionalProfilePath}/public-preview`,
      token,
      previewResponse,
    ),
  );
}

export async function publishProfessionalProfile(input: unknown) {
  const parsed = PublishProfessionalProfileSchema.safeParse(input);
  if (!parsed.success)
    return {
      error: "Consent is required to publish your profile.",
      status: 400,
    };
  return runAuthenticatedAction(async (token) => {
    await requestApi(
      `${professionalProfilePath}/visibility`,
      token,
      visibilityResponse,
      "PUT",
      parsed.data,
    );
    revalidatePath(candidateProfilePage);
    revalidatePath("/settings/privacy");
    return true;
  });
}

export async function revokeProfessionalProfile() {
  return runAuthenticatedAction(async (token) => {
    await requestApi(
      `${professionalProfilePath}/visibility`,
      token,
      visibilityResponse,
      "DELETE",
    );
    revalidatePath(candidateProfilePage);
    revalidatePath("/settings/privacy");
    return true;
  });
}
