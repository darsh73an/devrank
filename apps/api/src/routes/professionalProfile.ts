import {
  Router,
  type ErrorRequestHandler,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import { z } from "zod";
import {
  ApiSuccessResponseSchema,
  IdSchema,
  PROFESSIONAL_PROFILE_LIMITS,
  ProfessionalCompletenessSchema,
  ProfessionalEducationInputSchema,
  ProfessionalEducationSchema,
  ProfessionalExperienceInputSchema,
  ProfessionalExperienceSchema,
  ProfessionalProfileSchema,
  ProfessionalProjectInputSchema,
  ProfessionalProjectSchema,
  ProfessionalSkillInputSchema,
  ProfessionalSkillSchema,
  ProfessionalVisibilitySchema,
  PublishProfessionalProfileSchema,
  PublicProfessionalProfileIdSchema,
  PublicProfessionalProfileSchema,
  UpdateProfessionalProfileSchema,
  normalizeSkillName,
} from "@devrank/contracts";
import {
  limitProfessionalProfileWrites,
  limitPublicProfessionalProfiles,
} from "../middleware/recruiterRateLimit";
import type { Prisma } from "../generated/prisma/client";
import { withCandidateProfile } from "../services/candidateProfiles";
import {
  findOwnerProfessionalProfile,
  getProfessionalVisibility,
  getPublicProfessionalProfile,
  previewProfessionalProfile,
  publicProfileNotFound,
  serializeOwnerProfessionalProfile,
  serializeProfessionalEducation,
  serializeProfessionalExperience,
  serializeProfessionalProject,
  serializeProfessionalSkill,
  setProfessionalVisibility,
} from "../services/professionalProfiles";
import { privateResponse } from "./assessmentReports";

const router = Router();
const route =
  (handler: (req: Request, res: Response) => Promise<void>): RequestHandler =>
  (req, res, next) => {
    handler(req, res).catch(next);
  };

function respond(
  req: Request,
  res: Response,
  schema: z.ZodType,
  data: unknown,
  status = 200,
) {
  res.status(status).json(
    ApiSuccessResponseSchema(schema).parse({
      success: true,
      data,
      requestId: req.requestId,
    }),
  );
}

router.get(
  "/",
  route(async (req, res) => {
    const user = req.authUser!;
    respond(
      req,
      res,
      ProfessionalProfileSchema,
      serializeOwnerProfessionalProfile(
        await findOwnerProfessionalProfile(user.id),
        user.imageUrl,
      ),
    );
  }),
);

router.put(
  "/",
  limitProfessionalProfileWrites,
  route(async (req, res) => {
    const input = UpdateProfessionalProfileSchema.parse(req.body);
    const user = req.authUser!;
    const profile = await withCandidateProfile(user.id, async (tx, id) => {
      await tx.candidateProfile.update({
        where: { id },
        data: input,
        select: { id: true },
      });
      return findOwnerProfessionalProfile(user.id, tx);
    });
    respond(
      req,
      res,
      ProfessionalProfileSchema,
      serializeOwnerProfessionalProfile(profile, user.imageUrl),
    );
  }),
);

router.get(
  "/completeness",
  route(async (req, res) => {
    const profile = await findOwnerProfessionalProfile(req.authUser!.id);
    respond(
      req,
      res,
      ProfessionalCompletenessSchema,
      serializeOwnerProfessionalProfile(profile).completeness,
    );
  }),
);

router.get(
  "/public-preview",
  route(async (req, res) => {
    respond(
      req,
      res,
      PublicProfessionalProfileSchema,
      await previewProfessionalProfile(req.authUser!.id),
    );
  }),
);

router.get(
  "/visibility",
  route(async (req, res) => {
    respond(
      req,
      res,
      ProfessionalVisibilitySchema,
      await getProfessionalVisibility(req.authUser!.id),
    );
  }),
);

router.put(
  "/visibility",
  limitProfessionalProfileWrites,
  route(async (req, res) => {
    PublishProfessionalProfileSchema.parse(req.body);
    respond(
      req,
      res,
      ProfessionalVisibilitySchema,
      await setProfessionalVisibility(req.authUser!.id, true),
    );
  }),
);

// Revocation must remain available even after the candidate hits the write limit.
router.delete(
  "/visibility",
  route(async (req, res) => {
    respond(
      req,
      res,
      ProfessionalVisibilitySchema,
      await setProfessionalVisibility(req.authUser!.id, false),
    );
  }),
);

type OwnedRecord = { candidateProfileId: string };
type RecordKey = OwnedRecord & { id: string };
type RecordStore<Fields, Row> = {
  count(args: { where: OwnedRecord }): Promise<number>;
  create(args: { data: Fields & OwnedRecord }): Promise<Row>;
  update(args: { where: RecordKey; data: Fields }): Promise<Row>;
  deleteMany(args: { where: RecordKey }): Promise<{ count: number }>;
};

function recordRoutes<Input, Fields, Row>(
  section: keyof typeof PROFESSIONAL_PROFILE_LIMITS,
  schema: z.ZodType<Input>,
  responseSchema: z.ZodType,
  toFields: (input: Input) => Fields,
  store: (tx: Prisma.TransactionClient) => RecordStore<Fields, Row>,
  serialize: (row: Row) => unknown,
) {
  const path = `/${section === "featuredProjects" ? "featured-projects" : section}`;
  const notFound = () =>
    Object.assign(new Error("Professional profile record not found"), {
      status: 404,
    });

  router.post(
    path,
    limitProfessionalProfileWrites,
    route(async (req, res) => {
      const fields = toFields(schema.parse(req.body));
      const record = await withCandidateProfile(
        req.authUser!.id,
        async (tx, candidateProfileId) => {
          const records = store(tx);
          const limit = PROFESSIONAL_PROFILE_LIMITS[section];
          if (
            (await records.count({ where: { candidateProfileId } })) >= limit
          ) {
            throw Object.assign(
              new Error(`This section allows up to ${limit} records`),
              { status: 409 },
            );
          }
          return records.create({ data: { ...fields, candidateProfileId } });
        },
      );
      respond(req, res, responseSchema, serialize(record), 201);
    }),
  );

  router.put(
    `${path}/:id`,
    limitProfessionalProfileWrites,
    route(async (req, res) => {
      const id = IdSchema.parse(req.params.id);
      const data = toFields(schema.parse(req.body));
      const record = await withCandidateProfile(
        req.authUser!.id,
        (tx, candidateProfileId) =>
          store(tx)
            .update({ where: { id, candidateProfileId }, data })
            .catch((error: { code?: string }) => {
              if (error.code === "P2025") throw notFound();
              throw error;
            }),
      );
      respond(req, res, responseSchema, serialize(record));
    }),
  );

  router.delete(
    `${path}/:id`,
    limitProfessionalProfileWrites,
    route(async (req, res) => {
      const id = IdSchema.parse(req.params.id);
      await withCandidateProfile(
        req.authUser!.id,
        async (tx, candidateProfileId) => {
          const { count } = await store(tx).deleteMany({
            where: { id, candidateProfileId },
          });
          if (!count) throw notFound();
        },
      );
      res.status(204).end();
    }),
  );
}

recordRoutes(
  "skills",
  ProfessionalSkillInputSchema,
  ProfessionalSkillSchema,
  ({ name }) => ({ name, normalizedName: normalizeSkillName(name) }),
  (tx) => tx.candidateSkill,
  serializeProfessionalSkill,
);

const optionalDate = (value: string | null) => (value ? new Date(value) : null);

recordRoutes(
  "education",
  ProfessionalEducationInputSchema,
  ProfessionalEducationSchema,
  ({ startDate, endDate, ...fields }) => ({
    ...fields,
    startDate: new Date(startDate),
    endDate: optionalDate(endDate),
  }),
  (tx) => tx.candidateEducation,
  serializeProfessionalEducation,
);

recordRoutes(
  "experience",
  ProfessionalExperienceInputSchema,
  ProfessionalExperienceSchema,
  ({ startDate, endDate, ...fields }) => ({
    ...fields,
    startDate: new Date(startDate),
    endDate: optionalDate(endDate),
  }),
  (tx) => tx.candidateExperience,
  serializeProfessionalExperience,
);

recordRoutes(
  "featuredProjects",
  ProfessionalProjectInputSchema,
  ProfessionalProjectSchema,
  ({ startDate, endDate, ...fields }) => ({
    ...fields,
    startDate: optionalDate(startDate),
    endDate: optionalDate(endDate),
  }),
  (tx) => tx.candidateFeaturedProject,
  serializeProfessionalProject,
);

export const professionalProfileRouter = router;
export const publicProfessionalProfileRouter = Router();
publicProfessionalProfileRouter.use(privateResponse, (_req, res, next) => {
  res.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  next();
});
publicProfessionalProfileRouter.get(
  ["/", "/:publicId"],
  limitPublicProfessionalProfiles,
  route(async (req, res) => {
    const publicId = PublicProfessionalProfileIdSchema.safeParse(
      req.params.publicId,
    );
    if (!publicId.success) throw publicProfileNotFound();
    respond(
      req,
      res,
      PublicProfessionalProfileSchema,
      await getPublicProfessionalProfile(publicId.data),
    );
  }),
);
publicProfessionalProfileRouter.use(((error, _req, _res, next) => {
  next(error instanceof URIError ? publicProfileNotFound() : error);
}) satisfies ErrorRequestHandler);
